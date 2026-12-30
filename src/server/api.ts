import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { after } from "next/server";
import { z } from "zod";
import { CHANNELS, PARTNERS, PRODUCTS, USERS, partnerName, type User } from "@/lib/domain";
import { getAuth, sessionUser } from "./auth";
import { getDb, isEphemeral } from "./db";
import * as svc from "./service";

type Env = { Variables: { user: User } };

const json = <T extends z.ZodType>(schema: T) =>
  zValidator("json", schema, (r, c) => {
    if (!r.success) return c.json({ error: r.error.issues[0]?.message ?? "Invalid request." }, 400);
  });

const body = z.string().trim().min(1, "Paste the marketing copy.").max(20_000, "Copy is limited to 20,000 characters.");
const submissionInput = z.object({
  title: z.string().trim().min(1, "Add a title.").max(140),
  product: z.enum(PRODUCTS),
  channel: z.enum(CHANNELS),
  partnerId: z.enum(PARTNERS.map((p) => p.id)).nullable(),
  // Rendered as a link for reviewers, so only web URLs are allowed.
  assetUrl: z.url({ protocol: /^https?$/, error: "Enter a full http(s) link." }).nullable(),
  goLiveAt: z.coerce.date().nullable(),
  body,
});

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
const startAi = async (versionId: number) => {
  const db = await getDb();
  after(() => svc.runAi(db, versionId));
};

app.get("/submissions", async (c) => c.json(await svc.list(await getDb(), c.var.user)));

app.post("/submissions", json(submissionInput), async (c) => {
  only("submitter", c.var.user);
  const r = await svc.createSubmission(await getDb(), c.var.user, c.req.valid("json"));
  if (process.env.ANTHROPIC_API_KEY) await startAi(r.versionId);
  return c.json({ id: r.id }, 201);
});

app.get("/submissions/:id", async (c) => c.json(await svc.detail(await getDb(), c.var.user, idOf(c.req.param("id")))));

app.post("/submissions/:id/versions", json(z.object({ body, expectedVersion: z.int() })), async (c) => {
  only("submitter", c.var.user);
  const db = await getDb();
  const s = await svc.load(db, idOf(c.req.param("id")), c.var.user);
  const { body, expectedVersion } = c.req.valid("json");
  const r = await svc.addVersion(db, c.var.user, s, body, expectedVersion);
  if (process.env.ANTHROPIC_API_KEY) await startAi(r.versionId);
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

const reviewerIds = USERS.filter((u) => u.role === "reviewer").map((u) => u.id);
app.post("/submissions/:id/assign", json(z.object({ assignee: z.enum(reviewerIds).nullable() })), async (c) => {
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
    return c.json({ approved, failed });
  },
);

app.post("/submissions/:id/live-check", json(z.object({ body })), async (c) => {
  const db = await getDb();
  const s = await svc.load(db, idOf(c.req.param("id")), c.var.user);
  return c.json(await svc.checkLive(db, c.var.user, s, c.req.valid("json").body));
});

app.post("/submissions/:id/revoke", json(z.object({ reason: z.string().trim().min(1, "Give a reason.").max(2000) })), async (c) => {
  const db = await getDb();
  await svc.revoke(db, c.var.user, await svc.load(db, idOf(c.req.param("id")), c.var.user), c.req.valid("json").reason);
  return c.json({ ok: true });
});

app.get("/monitoring", async (c) => c.json(await svc.monitoring(await getDb())));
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
