import { and, desc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type { AiStatus, Channel, Product, User } from "@/lib/domain";
import { approvalBlocker, assess, dueDate } from "@/lib/risk";
import { compareLive } from "@/lib/live-check";
import { scan, type RawFinding } from "@/lib/rules";
import { aiEnabled, aiScan } from "./ai";
import type { Db } from "./db";
import { events, findings, liveChecks, submissions, user as users, versions } from "./schema";

export class AppError extends Error {
  constructor(public status: 400 | 403 | 404 | 409, message: string) {
    super(message);
  }
}
const stale = () => new AppError(409, "This submission changed since you opened it. Refresh to see the latest.");

type Submission = typeof submissions.$inferSelect;
type Version = typeof versions.$inferSelect;

const AI_TIMEOUT = 3 * 60_000;
/** A background scan can be killed with its server; don't leave it "pending" forever. */
const effectiveAi = (v: Version): AiStatus =>
  v.aiStatus === "pending" && Date.now() - v.createdAt.getTime() > AI_TIMEOUT ? "failed" : v.aiStatus;

const canSee = (u: User, s: Submission) =>
  u.role === "reviewer" || (u.partnerId ? s.partnerId === u.partnerId : s.submittedBy === u.id);

export async function load(db: Db, id: number, user: User) {
  const s = await db.query.submissions.findFirst({ where: eq(submissions.id, id) });
  // Same answer for "missing" and "not yours", so affiliates can't probe for others' work.
  if (!s || !canSee(user, s)) throw new AppError(404, "Submission not found.");
  return s;
}

async function currentVersion(db: Db, s: Submission) {
  const v = await db.query.versions.findFirst({
    where: and(eq(versions.submissionId, s.id), eq(versions.number, s.currentVersion)),
  });
  if (!v) throw new AppError(404, "Version not found.");
  return v;
}

const log = (db: Db, s: { id: number; currentVersion: number }, actor: string, type: string, detail = "") =>
  db.insert(events).values({ submissionId: s.id, version: s.currentVersion, actor, type, detail });

/** Recompute score, lane and due date from what is stored now. */
async function reassess(db: Db, submissionId: number) {
  const s = (await db.query.submissions.findFirst({ where: eq(submissions.id, submissionId) }))!;
  const v = await currentVersion(db, s);
  const fs = await db.select().from(findings).where(eq(findings.versionId, v.id));
  const { score, lane } = assess({ channel: s.channel, partnerId: s.partnerId, aiStatus: effectiveAi(v), findings: fs });
  await db
    .update(submissions)
    .set({ riskScore: score, lane, dueAt: dueDate(s.submittedAt, lane, s.goLiveAt) })
    .where(eq(submissions.id, submissionId));
}

const insertFindings = (db: Db, versionId: number, source: "rules" | "ai", raw: RawFinding[]) =>
  raw.length ? db.insert(findings).values(raw.map((f) => ({ ...f, versionId, source }))) : null;

export interface NewSubmission {
  title: string;
  product: Product;
  channel: Channel;
  partnerId: string | null;
  assetUrl: string | null;
  goLiveAt: Date | null;
  body: string;
}

export async function createSubmission(db: Db, user: User, input: NewSubmission) {
  const partnerId = user.partnerId ?? input.partnerId;
  if (input.channel === "affiliate" && !partnerId) throw new AppError(400, "Choose the affiliate partner.");
  const { body, ...rest } = input;
  return db.transaction(async (tx) => {
    const [s] = await tx
      .insert(submissions)
      .values({ ...rest, partnerId, submittedBy: user.id, dueAt: new Date() })
      .returning();
    const [v] = await tx
      .insert(versions)
      .values({ submissionId: s.id, number: 1, body, aiStatus: aiEnabled() ? "pending" : "skipped" })
      .returning();
    await insertFindings(tx, v.id, "rules", scan({ body, ...rest, partnerId }));
    await reassess(tx, s.id);
    await log(tx, s, user.id, "submitted");
    return { id: s.id, versionId: v.id };
  });
}

export async function addVersion(db: Db, user: User, s: Submission, body: string, expected: number) {
  const prev = await currentVersion(db, s);
  if (prev.body.trim() === body.trim()) throw new AppError(400, "Edit the copy before resubmitting.");
  return db.transaction(async (tx) => {
    const number = expected + 1;
    const now = new Date();
    const [row] = await tx
      .update(submissions)
      .set({ status: "in_review", currentVersion: number, submittedAt: now, decidedAt: null })
      .where(and(eq(submissions.id, s.id), eq(submissions.status, "changes_requested"), eq(submissions.currentVersion, expected)))
      .returning();
    if (!row) throw stale();
    const [v] = await tx
      .insert(versions)
      .values({ submissionId: s.id, number, body, aiStatus: aiEnabled() ? "pending" : "skipped" })
      .returning();
    // A finding the reviewer already dismissed stays dismissed, so nobody judges it twice.
    const dismissed = await tx
      .select()
      .from(findings)
      .where(and(eq(findings.versionId, prev.id), eq(findings.status, "dismissed"), eq(findings.source, "rules")));
    const raw = scan({ body, product: s.product, channel: s.channel, partnerId: s.partnerId });
    if (raw.length) {
      await tx.insert(findings).values(
        raw.map((f) => {
          const before = dismissed.find((d) => d.ruleId === f.ruleId && d.quote === f.quote);
          return {
            ...f,
            versionId: v.id,
            source: "rules" as const,
            status: before ? ("dismissed" as const) : ("open" as const),
            resolution: before ? before.resolution : null,
          };
        }),
      );
    }
    await reassess(tx, s.id);
    await log(tx, row, user.id, "resubmitted");
    return { id: s.id, versionId: v.id };
  });
}

/** Runs after the response is sent. Rules findings are already saved by this point. */
export async function runAi(db: Db, versionId: number) {
  const v = await db.query.versions.findFirst({ where: eq(versions.id, versionId) });
  if (!v) return;
  const s = (await db.query.submissions.findFirst({ where: eq(submissions.id, v.submissionId) }))!;
  const input = { body: v.body, product: s.product, channel: s.channel, partnerId: s.partnerId };
  let raw: RawFinding[] = [];
  let aiStatus: AiStatus = "done";
  try {
    raw = await aiScan(input, scan(input));
  } catch (e) {
    console.error("AI screening failed", e);
    aiStatus = "failed";
  }
  await db.transaction(async (tx) => {
    const [cur] = await tx
      .select()
      .from(submissions)
      .where(eq(submissions.id, s.id))
      .for("update");
    // If a reviewer already decided, or a newer version exists, don't change what they decided on.
    if (cur.status !== "in_review" || cur.currentVersion !== v.number) {
      await tx.update(versions).set({ aiStatus }).where(eq(versions.id, v.id));
      return;
    }
    await tx.delete(findings).where(and(eq(findings.versionId, v.id), eq(findings.source, "ai")));
    await insertFindings(tx, v.id, "ai", raw);
    await tx.update(versions).set({ aiStatus }).where(eq(versions.id, v.id));
    await reassess(tx, s.id);
  });
}

export async function restartAi(db: Db, s: Submission) {
  if (!aiEnabled()) throw new AppError(400, "AI screening is off. Set ANTHROPIC_API_KEY to turn it on.");
  const v = await currentVersion(db, s);
  if (s.status !== "in_review" || !["failed", "skipped"].includes(effectiveAi(v)))
    throw new AppError(409, "AI screening has already run on this version.");
  await db.update(versions).set({ aiStatus: "pending", createdAt: new Date() }).where(eq(versions.id, v.id));
  await reassess(db, s.id);
  return v.id;
}

export async function resolveFinding(db: Db, user: User, id: number, status: "open" | "accepted" | "dismissed", reason: string) {
  const f = await db.query.findings.findFirst({ where: eq(findings.id, id) });
  if (!f) throw new AppError(404, "Finding not found.");
  if (status === "dismissed" && f.severity === "high" && !reason.trim())
    throw new AppError(400, "Give a reason for dismissing a high severity finding.");
  await db.transaction(async (tx) => {
    const v = (await tx.query.versions.findFirst({ where: eq(versions.id, f.versionId) }))!;
    const [s] = await tx.select().from(submissions).where(eq(submissions.id, v.submissionId)).for("update");
    if (s.status !== "in_review" || s.currentVersion !== v.number) throw stale();
    await tx.update(findings).set({ status, resolution: reason.trim() || null }).where(eq(findings.id, id));
    await reassess(tx, s.id);
    const verb = { accepted: "confirmed_finding", dismissed: "dismissed_finding", open: "reopened_finding" }[status];
    await log(tx, s, user.id, verb, reason.trim() ? `${f.title}: ${reason.trim()}` : f.title);
  });
}

export type Decision = "approved" | "changes_requested" | "rejected";

export async function decide(db: Db, user: User, id: number, version: number, decision: Decision, note: string, fastOnly = false) {
  await db.transaction(async (tx) => {
    // Lock the row so findings can't change between the check and the decision.
    const [s] = await tx.select().from(submissions).where(eq(submissions.id, id)).for("update");
    if (!s) throw new AppError(404, "Submission not found.");
    if (s.status !== "in_review" || s.currentVersion !== version) throw stale();
    if (s.submittedBy === user.id) throw new AppError(403, "You can't decide on your own submission.");
    const v = await currentVersion(tx, s);
    const fs = await tx.select().from(findings).where(eq(findings.versionId, v.id));
    if (decision === "approved") {
      if (effectiveAi(v) === "pending") throw new AppError(409, "AI screening is still running.");
      const blocker = approvalBlocker(fs);
      if (blocker) throw new AppError(409, blocker);
      if (fastOnly && s.lane !== "fast") throw new AppError(409, "No longer in the fast lane.");
    } else if (!note.trim() && !fs.some((f) => f.status === "accepted")) {
      throw new AppError(400, "Confirm a finding or write a note so the submitter knows what to fix.");
    }
    await tx
      .update(submissions)
      .set({ status: decision, decidedAt: new Date(), assignee: s.assignee ?? user.id })
      .where(eq(submissions.id, id));
    await log(tx, s, user.id, decision, note.trim() || (fastOnly ? "Fast lane batch" : ""));
  });
}

export async function assign(db: Db, user: User, s: Submission, assignee: string | null) {
  await db.update(submissions).set({ assignee }).where(eq(submissions.id, s.id));
  await log(db, s, user.id, "assigned", assignee ?? "unassigned");
}

export const comment = (db: Db, user: User, s: Submission, text: string) => log(db, s, user.id, "comment", text);

export async function checkLive(db: Db, user: User, s: Submission, liveBody: string) {
  if (s.status !== "approved") throw new AppError(409, "Only approved copy can be checked against live copy.");
  const v = await currentVersion(db, s);
  const r = compareLive({ body: v.body, product: s.product, channel: s.channel, partnerId: s.partnerId }, liveBody);
  await db.insert(liveChecks).values({ submissionId: s.id, version: v.number, liveBody, checkedBy: user.id, ...r });
  await log(db, s, user.id, "live_check", r.result);
  return r;
}

export async function revoke(db: Db, user: User, s: Submission, reason: string) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(submissions)
      .set({ status: "changes_requested" })
      .where(and(eq(submissions.id, s.id), eq(submissions.status, "approved")))
      .returning();
    if (!row) throw stale();
    await log(tx, row, user.id, "approval_revoked", reason);
  });
}

// ---- Reads ----

/** The same rule as canSee, as a query. */
const visible = (u: User) =>
  u.role === "reviewer" ? undefined : u.partnerId ? eq(submissions.partnerId, u.partnerId) : eq(submissions.submittedBy, u.id);

export async function list(db: Db, user: User) {
  const rows = await db
    .select({
      s: submissions,
      aiStatus: versions.aiStatus,
      body: versions.body,
      open: sql<number>`(select count(*)::int from findings f where f.version_id = ${versions.id} and f.status <> 'dismissed')`,
    })
    .from(submissions)
    .innerJoin(versions, and(eq(versions.submissionId, submissions.id), eq(versions.number, submissions.currentVersion)))
    .where(visible(user))
    .orderBy(submissions.dueAt);
  return rows.map(({ s, ...r }) => ({ ...s, ...r }));
}

export async function detail(db: Db, user: User, id: number) {
  const s = await load(db, id, user);
  const submitter = await db.query.user.findFirst({ columns: { name: true }, where: eq(users.id, s.submittedBy) });
  const [vs, history, checks] = await Promise.all([
    db.select().from(versions).where(eq(versions.submissionId, id)).orderBy(versions.number),
    db
      .select({ ...getTableColumns(events), actorName: users.name })
      .from(events)
      .leftJoin(users, eq(users.id, events.actor))
      .where(eq(events.submissionId, id))
      .orderBy(events.id),
    db.select().from(liveChecks).where(eq(liveChecks.submissionId, id)).orderBy(desc(liveChecks.id)),
  ]);
  const fs = await db
    .select()
    .from(findings)
    .where(inArray(findings.versionId, vs.map((v) => v.id)))
    .orderBy(findings.id);
  return {
    ...s,
    submitterName: submitter?.name ?? s.submittedBy,
    versions: vs.map((v) => ({ ...v, aiStatus: effectiveAi(v), findings: fs.filter((f) => f.versionId === v.id) })),
    events: history,
    liveChecks: checks,
    aiEnabled: aiEnabled(),
  };
}

export async function auditLog(db: Db) {
  return db
    .select({
      id: events.id,
      at: events.createdAt,
      actor: sql<string>`coalesce(${users.name}, ${events.actor})`,
      // Masked: enough to tell two people with the same name apart, without exposing addresses.
      actorEmail: sql<string | null>`regexp_replace(${users.email}, '^(.).*@', '\\1***@')`,
      type: events.type,
      detail: events.detail,
      version: events.version,
      submissionId: submissions.id,
      title: submissions.title,
      partnerId: submissions.partnerId,
    })
    .from(events)
    .innerJoin(submissions, eq(submissions.id, events.submissionId))
    .leftJoin(users, eq(users.id, events.actor))
    .orderBy(desc(events.id));
}

export async function monitoring(db: Db) {
  const live = await db
    .select()
    .from(submissions)
    .where(eq(submissions.status, "approved"))
    .orderBy(desc(submissions.decidedAt));
  const checks = await db.select().from(liveChecks).orderBy(desc(liveChecks.id));
  return live.map((s) => ({
    ...s,
    lastCheck: checks.find((c) => c.submissionId === s.id && c.version === s.currentVersion) ?? null,
  }));
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/** Everything here is derived from the audit log, so the numbers can be traced to events. */
export async function insights(db: Db, now = new Date()) {
  const [subs, evs, fs] = await Promise.all([
    db.select().from(submissions),
    db.select().from(events).orderBy(events.id),
    db.select({ title: findings.title }).from(findings).where(inArray(findings.status, ["accepted", "open"])),
  ]);
  const DAY = 86_400_000;
  const DECISIONS = ["approved", "changes_requested", "rejected"];
  const decisions = evs
    .filter((e) => DECISIONS.includes(e.type))
    .map((d) => {
      const start = evs.findLast(
        (e) => e.id < d.id && e.submissionId === d.submissionId && (e.type === "submitted" || e.type === "resubmitted"),
      );
      return { ...d, hours: start ? (d.createdAt.getTime() - start.createdAt.getTime()) / 3_600_000 : 0 };
    });
  const recent = decisions.filter((d) => now.getTime() - d.createdAt.getTime() < 30 * DAY);
  const first = recent.filter((d) => d.version === 1);
  const queue = subs.filter((s) => s.status === "in_review");
  const count = (xs: string[]) =>
    [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())]
      .map(([key, value]) => ({ key, value }))
      .sort((a, b) => b.value - a.value);
  const weeks = [3, 2, 1, 0].map((w) => ({
    start: new Date(now.getTime() - (w + 1) * 7 * DAY),
    value: decisions.filter((d) => {
      const age = now.getTime() - d.createdAt.getTime();
      return age >= w * 7 * DAY && age < (w + 1) * 7 * DAY;
    }).length,
  }));
  return {
    inQueue: queue.length,
    overdue: queue.filter((s) => s.dueAt < now).length,
    medianHours: median(recent.map((d) => d.hours)),
    firstPassRate: first.length ? first.filter((d) => d.type === "approved").length / first.length : null,
    fastLaneShare: queue.length ? queue.filter((s) => s.lane === "fast").length / queue.length : null,
    weeks,
    byReviewer: count(recent.map((d) => d.actor)),
    topIssues: count(fs.map((f) => f.title)).slice(0, 6),
    partners: count(subs.flatMap((s) => (s.partnerId ? [s.partnerId] : []))).map(({ key, value }) => {
      const mine = first.filter((d) => subs.find((s) => s.id === d.submissionId)?.partnerId === key);
      return {
        id: key,
        submissions: value,
        firstPassRate: mine.length ? mine.filter((d) => d.type === "approved").length / mine.length : null,
      };
    }),
  };
}
