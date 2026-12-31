import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { after } from "next/server";
import { z } from "zod";
import { CHANNELS, COMPANIES, MEMBER_TYPES, PARTNERS, PRODUCTS, partnerName, type User } from "@/lib/domain";
import { timingSafeEqual } from "node:crypto";
import { DATASETS } from "@/lib/evals";
import { CHECKS } from "@/lib/rules";
import { aiEnabled } from "./ai";
import { ask } from "./ask";
import { getAuth, sessionUser } from "./auth";
import { getDb, isEphemeral } from "./db";
import * as evals from "./evals";
import { cancelInvite, createInvite } from "./invites";
import * as lessons from "./learn";
import { MAX_IMAGE, addPoster, openPoster } from "./posters";
import * as suggest from "./regulations/suggest";
import * as sync from "./regulations/sync";
import * as svc from "./service";
import * as settings from "./settings";
import { reviewers, setMember, team } from "./team";

type Env = { Variables: { user: User } };

const json = <T extends z.ZodType>(schema: T) =>
  zValidator("json", schema, (r, c) => {
    if (!r.success) return c.json({ error: r.error.issues[0]?.message ?? "Invalid request." }, 400);
  });

const body = z.string().trim().min(1, "Paste the marketing copy.").max(20_000, "Copy is limited to 20,000 characters.");
const posterId = z.int().positive().nullish();
const submissionInput = z.object({
  posterId,
  title: z.string().trim().min(1, "Add a title.").max(140),
  product: z.enum(PRODUCTS),
  channel: z.enum(CHANNELS),
  partnerId: z.enum(PARTNERS.map((p) => p.id)).nullable(),
  // Rendered as a link for reviewers, so only web URLs are allowed.
  assetUrl: z.url({ protocol: /^https?$/, error: "Enter a full http(s) link." }).nullable(),
  goLiveAt: z.coerce.date().nullable(),
  body,
});

const text = (what: string, max: number) => z.string().trim().min(1, `Add ${what}.`).max(max, `Keep ${what} under ${max} characters.`);
const severity = z.enum(["high", "medium", "low"]);
const wording = z.object({
  severity,
  title: text("a title", 120),
  requirement: text("what the policy requires", 2000),
  suggestion: text("suggested wording", 1000),
});
const policyInput = z
  .object({
    ...wording.shape,
    status: z.enum(["active", "draft", "off"]),
    source: z.enum(["regulation", "company"]),
    citation: text("a citation or internal reference", 200),
    products: z.array(z.enum(PRODUCTS)).max(PRODUCTS.length),
    channels: z.array(z.enum(CHANNELS)).max(CHANNELS.length),
    check: z.enum(CHECKS),
    phrases: z.array(z.string().trim().min(2, "Each phrase needs at least 2 characters.").max(150, "Keep each phrase under 150 characters.")).max(50, "Use up to 50 phrases."),
    basis: z.array(z.object({ sourceId: z.string().max(60), quote: z.string().trim().min(20, "Quote at least 20 characters of the law.").max(2000, "Keep each quote under 2,000 characters.") })).max(8, "Link up to 8 passages."),
  })
  .refine((p) => p.phrases.length || (p.check !== "flag" && p.check !== "require"), "Add at least one phrase.")
  .transform((p) => (p.check === "flag" || p.check === "require" ? p : { ...p, phrases: [] }));

export const app = new Hono<Env>().basePath("/api");

app.onError((e, c) => {
  if (e instanceof svc.AppError) return c.json({ error: e.message }, e.status);
  console.error(e);
  return c.json({ error: "Something went wrong. Try again." }, 500);
});

app.get("/health", async (c) => {
  await getDb();
  return c.json({ ok: true, ephemeral: isEphemeral() });
});

app.on(["GET", "POST"], "/auth/*", async (c) => (await getAuth()).handler(c.req.raw));

/** Vercel calls this weekly (see vercel.json) and sends CRON_SECRET with it. */
app.get("/cron/laws", async (c) => {
  const [sent, secret] = [Buffer.from(c.req.header("authorization") ?? ""), Buffer.from(`Bearer ${process.env.CRON_SECRET}`)];
  if (!process.env.CRON_SECRET || sent.length !== secret.length || !timingSafeEqual(sent, secret)) return c.json({ error: "Not allowed." }, 401);
  const db = await getDb();
  const { checked, changed, failed, error } = await sync.runSync(db, await sync.startSync(db, "weekly", "system"));
  // A failing status shows up in Vercel's cron log.
  return c.json({ checked, changed, failed, error }, error ? 500 : 200);
});

app.use("*", async (c, next) => {
  const user = await sessionUser(c.req.raw.headers);
  if (!user) return c.json({ error: "Sign in to continue." }, 401);
  c.set("user", user);
  await next();
});

const only = (role: User["role"], u: User) => {
  if (u.role !== role) throw new svc.AppError(403, role === "reviewer" ? "Only compliance reviewers can do this." : "Only submitters can do this.");
};
const idOf = (raw: string) => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 2_147_483_647) throw new svc.AppError(404, "Not found.");
  return n;
};
const startAi = async (...versionIds: number[]) => {
  const db = await getDb();
  after(async () => {
    const queue = [...versionIds];
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) await svc.runAi(db, id);
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker()]);
  });
};

/** After an approval: if the ad had to be sent back first, see whether a policy was missing. The approval stands either way. */
const learnFrom = async (...ids: number[]) => {
  const db = await getDb();
  const queue: number[] = [];
  for (const id of ids) {
    if (await lessons.startLesson(db, id).catch((e) => { console.error(e); return false; })) queue.push(id);
  }
  if (!queue.length) return;
  after(async () => {
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) await lessons.learn(db, id);
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  });
};

const turn = z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1, "Ask a question.").max(12_000) });
app.get("/ask/models", (c) => c.json({ models: settings.models() }));
app.post("/ask", json(z.object({ turns: z.array(turn).min(1).max(12), model: z.string().max(100).optional() }).refine(({ turns }) => turns.at(-1)!.role === "user" && turns.at(-1)!.text.length <= 2000, "Keep the question under 2,000 characters.")), async (c) =>
  c.json(await ask(await getDb(), c.var.user, c.req.valid("json").turns, c.req.valid("json").model)));

app.get("/team", async (c) => c.json(await team(await getDb(), c.var.user)));
app.get("/policies/active", async (c) => c.json(await svc.activePolicies(await getDb())));
// Everyone can read the library. Changing it comes after the reviewer check below.
app.get("/policies", async (c) => c.json(await svc.listPolicies(await getDb(), c.var.user)));
app.get("/policies/:id", async (c) => c.json(await svc.policyDetail(await getDb(), c.var.user, c.req.param("id"))));
app.get("/laws", async (c) => c.json(await sync.listLaws(await getDb(), c.var.user)));
app.get("/laws/:id", async (c) => c.json(await sync.lawDetail(await getDb(), c.var.user, c.req.param("id"))));

/** Opening the queue or a submission picks up any screening that was left stranded. */
const resumeAi = async () => {
  const ids = await svc.claimStalledAi(await getDb());
  if (ids.length) await startAi(...ids);
};
app.get("/submissions", async (c) => {
  await resumeAi();
  return c.json(await svc.list(await getDb(), c.var.user));
});

app.post("/submissions", json(submissionInput), async (c) => {
  only("submitter", c.var.user);
  const r = await svc.createSubmission(await getDb(), c.var.user, c.req.valid("json"));
  if (aiEnabled()) await startAi(r.versionId);
  return c.json({ id: r.id }, 201);
});

app.post("/posters", json(z.object({ data: z.base64("That image couldn’t be read.").min(1).max(MAX_IMAGE, "That image is too large.") })), async (c) => {
  only("submitter", c.var.user);
  return c.json(await addPoster(await getDb(), c.var.user, c.req.valid("json").data), 201);
});
app.get("/posters/:id", async (c) => {
  const { type, bytes } = await openPoster(await getDb(), c.var.user, idOf(c.req.param("id")));
  return c.body(bytes, 200, {
    "content-type": type, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox",
  });
});

app.get("/submissions/:id", async (c) => {
  await resumeAi();
  return c.json(await svc.detail(await getDb(), c.var.user, idOf(c.req.param("id"))));
});

app.post("/submissions/:id/versions", json(z.object({ body, expectedVersion: z.int(), posterId })), async (c) => {
  only("submitter", c.var.user);
  const db = await getDb();
  const s = await svc.load(db, idOf(c.req.param("id")), c.var.user);
  const { body, expectedVersion, posterId } = c.req.valid("json");
  const r = await svc.addVersion(db, c.var.user, s, body, expectedVersion, posterId);
  if (aiEnabled()) await startAi(r.versionId);
  return c.json({ id: r.id }, 201);
});

app.post("/submissions/:id/comments", json(z.object({ text: z.string().trim().min(1).max(2000) })), async (c) => {
  const db = await getDb();
  await svc.comment(db, c.var.user, await svc.load(db, idOf(c.req.param("id")), c.var.user), c.req.valid("json").text);
  return c.json({ ok: true });
});

// ---- Reviewer only from here ----
app.use("*", async (c, next) => {
  only("reviewer", c.var.user);
  await next();
});

app.post("/submissions/:id/ai", async (c) => {
  const db = await getDb();
  await startAi(await svc.restartAi(db, await svc.load(db, idOf(c.req.param("id")), c.var.user)));
  return c.json({ ok: true });
});

app.get("/submissions/:id/lesson", async (c) => c.json(await lessons.lesson(await getDb(), idOf(c.req.param("id")))));
app.post("/submissions/:id/lesson", async (c) => {
  const db = await getDb();
  const id = idOf(c.req.param("id"));
  await lessons.retryLesson(db, id);
  after(() => lessons.learn(db, id));
  return c.json({ ok: true }, 202);
});

app.get("/settings", async (c) => c.json(await settings.settings(await getDb())));
app.post("/settings", json(z.object({ model: z.string().max(100) })), async (c) => {
  await settings.setScreeningModel(await getDb(), c.var.user, c.req.valid("json").model);
  return c.json({ ok: true });
});

app.get("/reviewers", async (c) => c.json(await reviewers(await getDb())));
const memberInput = z.object({ kind: z.enum(["reviewer", ...MEMBER_TYPES]), partnerId: z.enum(COMPANIES.map((p) => p.id), "Choose a company from the list.").nullable() });
app.post("/invites", json(memberInput.extend({ email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address.")) })), async (c) =>
  c.json(await createInvite(await getDb(), c.var.user, c.req.valid("json")), 201));
app.post("/invites/:id/cancel", async (c) => {
  await cancelInvite(await getDb(), c.var.user, idOf(c.req.param("id")));
  return c.json({ ok: true });
});
app.post("/submissions/:id/remove", async (c) => {
  await svc.remove(await getDb(), c.var.user, idOf(c.req.param("id")));
  return c.json({ ok: true });
});
app.post("/team/:id", json(memberInput), async (c) => {
  await setMember(await getDb(), c.var.user, c.req.param("id"), c.req.valid("json"));
  return c.json({ ok: true });
});

app.post("/submissions/:id/assign", json(z.object({ assignee: z.string().max(100).nullable() })), async (c) => {
  const db = await getDb();
  await svc.assign(db, c.var.user, await svc.load(db, idOf(c.req.param("id")), c.var.user), c.req.valid("json").assignee);
  return c.json({ ok: true });
});

app.post(
  "/submissions/:id/decision",
  json(z.object({ version: z.int(), decision: z.enum(["approved", "changes_requested", "rejected"]), note: z.string().max(4000) })),
  async (c) => {
    const { version, decision, note } = c.req.valid("json");
    await svc.decide(await getDb(), c.var.user, idOf(c.req.param("id")), version, decision, note);
    if (decision === "approved") await learnFrom(idOf(c.req.param("id")));
    return c.json({ ok: true });
  },
);

app.post(
  "/findings/:id",
  json(z.object({ status: z.enum(["open", "accepted", "dismissed"]), reason: z.string().max(500).default("") })),
  async (c) => {
    const { status, reason } = c.req.valid("json");
    await svc.resolveFinding(await getDb(), c.var.user, idOf(c.req.param("id")), status, reason);
    return c.json({ ok: true });
  },
);

app.post(
  "/bulk-approve",
  json(z.object({ items: z.array(z.object({ id: z.int(), version: z.int() })).min(1).max(50) })),
  async (c) => {
    const db = await getDb();
    const approved: number[] = [];
    const failed: { id: number; error: string }[] = [];
    // One at a time, each re-checked, so one stale row can't sink or sneak through the batch.
    for (const { id, version } of c.req.valid("json").items) {
      try {
        await svc.decide(db, c.var.user, id, version, "approved", "", true);
        approved.push(id);
      } catch (e) {
        if (!(e instanceof svc.AppError)) throw e;
        failed.push({ id, error: e.message });
      }
    }
    await learnFrom(...approved);
    return c.json({ approved, failed });
  },
);


const save = async (user: User, id: string | null, policy: svc.PolicyInput, expected: number, note: string) => {
  const { versionIds, ...r } = await svc.savePolicy(await getDb(), user, id, policy, expected, note);
  if (aiEnabled() && versionIds.length) await startAi(...versionIds);
  return { ...r, rescreened: versionIds.length };
};
app.post("/policies", json(z.object({ policy: policyInput })), async (c) =>
  c.json(await save(c.var.user, null, c.req.valid("json").policy, 0, "Created"), 201));
app.post("/policies/:id", json(z.object({ policy: policyInput, expectedVersion: z.int(), note: text("the reason for this change", 500) })), async (c) => {
  const { policy, expectedVersion, note } = c.req.valid("json");
  return c.json(await save(c.var.user, c.req.param("id"), policy, expectedVersion, note));
});

app.post("/policies/:id/confirm", json(z.object({ version: z.int(), lawIds: z.array(z.string()).max(20), note: text("what you checked", 500) })), async (c) => {
  const { version, lawIds, note } = c.req.valid("json");
  await sync.confirmPolicy(await getDb(), c.var.user, c.req.param("id"), version, lawIds, note);
  return c.json({ ok: true });
});

app.post("/laws/sync", async (c) => {
  const db = await getDb();
  const id = await sync.startSync(db, "manual", c.var.user.id);
  after(() => sync.runSync(db, id));
  return c.json({ id }, 202);
});

app.post("/laws/:id/suggest", async (c) => {
  const db = await getDb();
  const id = c.req.param("id");
  await suggest.startDraft(db, id);
  after(() => suggest.draft(db, id));
  return c.json({ ok: true }, 202);
});

app.get("/suggestions", async (c) => c.json(await suggest.listSuggestions(await getDb())));
app.post("/suggestions/:id/approve", json(z.object({ wording: wording.nullable() })), async (c) => {
  const { versionIds, policyId } = await suggest.approveSuggestion(await getDb(), c.var.user, idOf(c.req.param("id")), c.req.valid("json").wording);
  if (aiEnabled() && versionIds.length) await startAi(...versionIds);
  return c.json({ policyId, rescreened: versionIds.length });
});
app.post("/suggestions/:id/dismiss", json(z.object({ note: text("why you’re dismissing it", 500) })), async (c) => {
  await suggest.dismissSuggestion(await getDb(), c.var.user, idOf(c.req.param("id")), c.req.valid("json").note);
  return c.json({ ok: true });
});

app.get("/evals/runs", async (c) => c.json({ aiEnabled: aiEnabled(), models: await evals.evalModels(await getDb()), runs: await evals.listRuns(await getDb()) }));
app.get("/evals/runs/:id", async (c) => c.json(await evals.runDetail(await getDb(), idOf(c.req.param("id")))));
app.post("/evals/runs", json(z.object({ dataset: z.enum(DATASETS.map((d) => d.id), "Choose a dataset."), model: z.string().max(100).nullable() })), async (c) => {
  const db = await getDb();
  const { dataset, model } = c.req.valid("json");
  const { id, work } = await evals.startRun(db, c.var.user, dataset, model);
  if (work) after(work);
  return c.json({ id }, 201);
});
app.post("/evals/runs/:id/resume", async (c) => {
  after(await evals.resumeRun(await getDb(), idOf(c.req.param("id"))));
  return c.json({ ok: true });
});

app.get("/insights", async (c) => c.json(await svc.insights(await getDb())));
app.get("/audit", async (c) => c.json(await svc.auditLog(await getDb())));

const cell = (v: unknown) => {
  let s = String(v ?? "");
  // Submitted text ends up in Excel: neutralise anything it would run as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
};
app.get("/audit.csv", async (c) => {
  const rows = await svc.auditLog(await getDb());
  const lines = [
    ["time_utc", "submission_id", "title", "partner", "version", "actor", "actor_email", "action", "detail"],
    ...rows.map((r) => [r.at.toISOString(), r.submissionId, r.title, partnerName(r.partnerId), r.version, r.actor, r.actorEmail, r.type, r.detail]),
  ];
  return c.body(lines.map((l) => l.map(cell).join(",")).join("\r\n"), 200, {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": 'attachment; filename="clearpath-audit.csv"',
  });
});
