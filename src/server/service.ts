import { and, desc, eq, getTableColumns, inArray, isNull, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { INDEPENDENT, type AiStatus, type Channel, type Product, type User } from "@/lib/domain";
import { approvalBlocker, assess, dueDate } from "@/lib/risk";
import { LOCKED, inScope, scan, type Basis, type Policy, type RawFinding } from "@/lib/rules";
import { quoteFound, sourceOf } from "@/lib/sources";
import { RETIRED } from "@/lib/starter";
import { aiEnabled, aiScan } from "./ai";
import type { Db } from "./db";
import { events, findings, lawReviews, laws, policies, policyVersions, posters, submissions, user as users, versions } from "./schema";
import { screeningModel } from "./settings";

export class AppError extends Error {
  constructor(public status: 400 | 403 | 404 | 409 | 429 | 502, message: string) {
    super(message);
  }
}
const stale = () => new AppError(409, "This submission changed since you opened it. Refresh to see the latest.");

type Submission = typeof submissions.$inferSelect;
type Version = typeof versions.$inferSelect;

const AI_TIMEOUT = 3 * 60_000;
/** A background scan can be killed with its server; don't leave it "pending" forever. */
const effectiveAi = (v: Version): AiStatus =>
  v.aiStatus === "pending" && Date.now() - (v.aiStartedAt ?? v.createdAt).getTime() > AI_TIMEOUT ? "failed" : v.aiStatus;

const canSee = (u: User, s: Submission) =>
  u.role === "reviewer" || s.submittedBy === u.id || (u.type === "corporate_affiliate" && !!u.partnerId && s.partnerId === u.partnerId);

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

/** Screening holds this shared while it reads the library; publishing a policy holds it alone. So nothing is screened against a library that is mid-change. */
const LIBRARY_LOCK = 727402;
export const lockLibrary = (tx: Db) => tx.execute(sql`select pg_advisory_xact_lock(${LIBRARY_LOCK})`);

export async function library(db: Db) {
  const [all, [{ revision }]] = await Promise.all([
    db.select().from(policies).where(eq(policies.status, "active")).orderBy(policies.id),
    db.select({ revision: sql<number>`coalesce(max(${policyVersions.id}), 0)::int` }).from(policyVersions),
  ]);
  return { policies: all, revision };
}
async function lockedLibrary(tx: Db) {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(${LIBRARY_LOCK})`);
  return library(tx);
}
const screening = (revision: number) => ({
  aiStatus: aiEnabled() ? ("pending" as const) : ("skipped" as const),
  aiStartedAt: new Date(),
  libraryRevision: revision,
});

const sameIssue = (a: RawFinding, b: RawFinding) => a.ruleId === b.ruleId && a.quote === b.quote;
/** A dismissal stands only while the policy still says what it said when it was dismissed. */
const samePolicy = (a: RawFinding, b: RawFinding) => (a.policyVersion ?? 1) === (b.policyVersion ?? 1);

/** Bring a version's stored findings in line with a new screening, keeping the reviewer's judgements. */
async function syncFindings(tx: Db, versionId: number, source: "rules" | "ai", raw: RawFinding[]) {
  const old = await tx.select().from(findings).where(and(eq(findings.versionId, versionId), eq(findings.source, source)));
  let changed = false;
  for (const f of raw) {
    const o = old.find((o) => sameIssue(o, f));
    if (!o) {
      await tx.insert(findings).values({ ...f, versionId, source });
      changed = true;
      continue;
    }
    const reopen = o.status === "dismissed" && !samePolicy(o, f);
    if (reopen || o.severity !== f.severity) changed = true;
    await tx.update(findings).set({ ...f, ...(reopen && { status: "open", resolution: null }) }).where(eq(findings.id, o.id));
  }
  // The AI can word things differently each run, so what a person already judged is kept.
  const gone = old.filter((o) => !raw.some((f) => sameIssue(o, f)) && (source === "rules" || o.status === "open"));
  if (gone.length) await tx.delete(findings).where(inArray(findings.id, gone.map((o) => o.id)));
  return changed || gone.length > 0;
}

export interface NewSubmission {
  title: string;
  product: Product;
  channel: Channel;
  partnerId: string | null;
  assetUrl: string | null;
  goLiveAt: Date | null;
  body: string;
  posterId?: number | null;
}

/** A poster can be used once, by whoever uploaded it. */
async function attachPoster(tx: Db, user: User, posterId: number | null | undefined, versionId: number) {
  if (!posterId) return;
  const rows = await tx.update(posters).set({ versionId })
    .where(and(eq(posters.id, posterId), eq(posters.uploadedBy, user.id), isNull(posters.versionId))).returning({ id: posters.id });
  if (!rows.length) throw new AppError(400, "That poster is no longer available. Add it again.");
}

export async function createSubmission(db: Db, user: User, input: NewSubmission) {
  // Only our own marketers may say whose copy it is. For affiliates it comes from their account.
  const partnerId = user.type === "internal" ? input.partnerId : user.type === "corporate_affiliate" ? user.partnerId ?? null : INDEPENDENT;
  if (input.channel === "affiliate" && !partnerId) throw new AppError(400, "Choose the affiliate partner.");
  const { body, posterId, ...rest } = input;
  return db.transaction(async (tx) => {
    const lib = await lockedLibrary(tx);
    const [s] = await tx
      .insert(submissions)
      .values({ ...rest, partnerId, submittedBy: user.id, dueAt: new Date() })
      .returning();
    const [v] = await tx
      .insert(versions)
      .values({ submissionId: s.id, number: 1, body, ...screening(lib.revision) })
      .returning();
    await attachPoster(tx, user, posterId, v.id);
    await syncFindings(tx, v.id, "rules", scan({ body, ...rest, partnerId }, lib.policies));
    await reassess(tx, s.id);
    await log(tx, s, user.id, "submitted");
    return { id: s.id, versionId: v.id };
  });
}

export async function addVersion(db: Db, user: User, s: Submission, body: string, expected: number, posterId?: number | null) {
  const prev = await currentVersion(db, s);
  if (prev.body.trim() === body.trim()) throw new AppError(400, "Edit the copy before resubmitting.");
  return db.transaction(async (tx) => {
    const lib = await lockedLibrary(tx);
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
      .values({ submissionId: s.id, number, body, ...screening(lib.revision) })
      .returning();
    await attachPoster(tx, user, posterId, v.id);
    // A finding the reviewer already dismissed stays dismissed, so nobody judges it twice.
    const dismissed = await tx
      .select()
      .from(findings)
      .where(and(eq(findings.versionId, prev.id), eq(findings.status, "dismissed"), eq(findings.source, "rules")));
    const raw = scan({ body, product: s.product, channel: s.channel, partnerId: s.partnerId }, lib.policies);
    if (raw.length) {
      await tx.insert(findings).values(
        raw.map((f) => {
          const before = dismissed.find((d) => sameIssue(d, f) && samePolicy(d, f));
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
  let model: string | null = null;
  try {
    model = await screeningModel(db);
    const lib = await library(db);
    const scoped = lib.policies.filter((p) => inScope(p, input));
    raw = await aiScan(input, scoped, scan(input, scoped), model);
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
    // The library changed while this ran, so a newer run has taken over.
    const [now] = await tx.select().from(versions).where(eq(versions.id, v.id));
    if (now.libraryRevision !== v.libraryRevision) return;
    // If a reviewer already decided, or a newer version exists, don't change what they decided on.
    if (cur.status !== "in_review" || cur.currentVersion !== v.number) {
      await tx.update(versions).set({ aiStatus, aiModel: aiStatus === "done" ? model : null }).where(eq(versions.id, v.id));
      return;
    }
    if (aiStatus === "done") await syncFindings(tx, v.id, "ai", raw);
    await tx.update(versions).set({ aiStatus, aiModel: aiStatus === "done" ? model : null }).where(eq(versions.id, v.id));
    await reassess(tx, s.id);
  });
}

/**
 * Claims screenings that nothing is working on: ones cut off part-way, and ones an upgrade queued, since it can't call the AI itself.
 * Claiming resets the clock, so two requests can't pick up the same one. A run that fails is marked as failed, so it isn't retried here.
 */
export async function claimStalledAi(db: Db) {
  if (!aiEnabled()) return [];
  const cutoff = new Date(Date.now() - AI_TIMEOUT);
  const claimed = await db.update(versions).set({ aiStartedAt: new Date() }).where(and(
    eq(versions.aiStatus, "pending"),
    lt(sql`coalesce(${versions.aiStartedAt}, ${versions.createdAt})`, cutoff),
    sql`exists (select 1 from ${submissions} where ${submissions.id} = ${versions.submissionId} and ${submissions.status} = 'in_review' and ${submissions.currentVersion} = ${versions.number})`,
  )).returning({ id: versions.id });
  return claimed.map((v) => v.id);
}

export async function restartAi(db: Db, s: Submission) {
  if (!aiEnabled()) throw new AppError(400, "AI screening is off. Set OPENROUTER_API_KEY to turn it on.");
  const v = await currentVersion(db, s);
  if (s.status !== "in_review" || !["failed", "skipped"].includes(effectiveAi(v)))
    throw new AppError(409, "AI screening has already run on this version.");
  await db.update(versions).set({ aiStatus: "pending", aiStartedAt: new Date() }).where(eq(versions.id, v.id));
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
      if (fastOnly && s.lane !== "fast") throw new AppError(409, "No longer low priority.");
    } else if (!note.trim() && !fs.some((f) => f.status === "accepted")) {
      throw new AppError(400, "Confirm a finding or write a note so the submitter knows what to fix.");
    }
    await tx
      .update(submissions)
      .set({ status: decision, decidedAt: new Date(), assignee: s.assignee ?? user.id })
      .where(eq(submissions.id, id));
    await log(tx, s, user.id, decision, note.trim() || (fastOnly ? "Low priority batch" : ""));
  });
}

export async function assign(db: Db, user: User, s: Submission, assignee: string | null) {
  await db.transaction(async (tx) => {
    // Holds their role still, so work can't land on someone who is losing it.
    const [to] = assignee ? await tx.select({ role: users.role }).from(users).where(eq(users.id, assignee)).for("share") : [];
    if (assignee && to?.role !== "reviewer") throw new AppError(400, "Choose a compliance reviewer.");
    await tx.update(submissions).set({ assignee }).where(eq(submissions.id, s.id));
    await log(tx, s, user.id, "assigned", assignee ?? "unassigned");
  });
}

/** Takes undecided work out of the queue for good. The record of it stays in the audit log, which can't be edited. */
export async function remove(db: Db, user: User, id: number) {
  if (!user.owner) throw new AppError(403, "Only the workspace owner can remove a submission.");
  await db.transaction(async (tx) => {
    const [s] = await tx.update(submissions).set({ status: "removed" })
      .where(and(eq(submissions.id, id), inArray(submissions.status, ["in_review", "changes_requested"]))).returning();
    if (!s) throw new AppError(409, "Only submissions that haven't been approved or rejected can be removed.");
    await log(tx, s, user.id, "removed");
  });
}

export const comment = (db: Db, user: User, s: Submission, text: string) => log(db, s, user.id, "comment", text);

// ---- Compliance library ----

export type PolicyInput = Omit<Policy, "id" | "version">;

/** Re-run screening on queued work a policy change touches, so nobody approves against old rules. */
export async function rescreen(tx: Db, actor: string, scopes: Policy[], detail: string) {
  const lib = await library(tx);
  const queue = await tx.select().from(submissions).where(eq(submissions.status, "in_review")).orderBy(submissions.id).for("update");
  const touched: number[] = [];
  for (const s of queue.filter((s) => scopes.some((p) => inScope(p, s)))) {
    const v = await currentVersion(tx, s);
    const changed = await syncFindings(tx, v.id, "rules", scan({ ...s, body: v.body }, lib.policies));
    await tx.update(versions).set(screening(lib.revision)).where(eq(versions.id, v.id));
    await reassess(tx, s.id);
    if (changed) await log(tx, s, actor, "rescreened", detail);
    touched.push(v.id);
  }
  return touched;
}

/** A quote has to be in the official text. Ones already on the policy may stay after the law moves on: the sync flags those. */
async function checkBasis(tx: Db, next: Basis[], before: Basis[]) {
  const added = next.filter((b) => !before.some((o) => o.sourceId === b.sourceId && o.quote === b.quote));
  if (!added.length) return;
  const texts = new Map((await tx.select().from(laws).where(inArray(laws.id, added.map((b) => b.sourceId)))).map((l) => [l.id, l.text]));
  for (const b of added) {
    const law = sourceOf(b.sourceId);
    if (!law || !texts.has(b.sourceId)) throw new AppError(400, "Choose a law from the list.");
    if (!quoteFound(texts.get(b.sourceId)!, b.quote)) throw new AppError(400, `That passage isn't in the official text of ${law.citation}. Copy it word for word.`);
  }
}

export async function savePolicy(db: Db, user: User, id: string | null, input: PolicyInput, expected: number, note: string) {
  return db.transaction(async (tx) => {
    await lockLibrary(tx);
    let before: Policy | undefined;
    let next: Policy;
    if (id) {
      before = await tx.query.policies.findFirst({ where: eq(policies.id, id) });
      if (!before) throw new AppError(404, "Policy not found.");
      if (LOCKED.includes(id)) throw new AppError(403, "This policy protects the screening itself, so it can't be changed.");
      if (RETIRED.includes(id)) throw new AppError(403, "This policy rests on state law, which the library no longer covers.");
      if (before.version !== expected) throw new AppError(409, "Someone else changed this policy. Refresh to see the latest.");
      if ((before.check === "built_in") !== (input.check === "built_in")) throw new AppError(400, "A built-in check can't be swapped. Turn this policy off and add a new one.");
      next = { ...input, id, version: expected + 1 };
      await tx.update(policies).set({ ...next, updatedAt: new Date() }).where(eq(policies.id, id));
    } else {
      if (input.check === "built_in") throw new AppError(400, "Choose how this policy is checked.");
      next = { ...input, id: crypto.randomUUID(), version: 1 };
      await tx.insert(policies).values(next);
    }
    await checkBasis(tx, next.basis, before?.basis ?? []);
    await tx.insert(policyVersions).values({ policyId: next.id, version: next.version, snapshot: next, note, actor: user.id });
    const scopes = [before, next].filter((p) => p?.status === "active") as Policy[];
    const versionIds = scopes.length ? await rescreen(tx, user.id, scopes, `Policy changed: ${next.title}`) : [];
    return { id: next.id, version: next.version, versionIds };
  });
}

/** Submitters read what's in force. Drafts, flags and notes are the compliance team's own work. */
export async function listPolicies(db: Db, user: User) {
  const rows = await db.select().from(policies).where(and(notInArray(policies.id, RETIRED), user.role === "reviewer" ? undefined : eq(policies.status, "active"))).orderBy(policies.title);
  return { policies: user.role === "reviewer" ? rows : rows.map((p) => ({ ...p, lawChanged: [] })), aiEnabled: aiEnabled() };
}

export async function policyDetail(db: Db, user: User, id: string) {
  const reviewer = user.role === "reviewer";
  const policy = await db.query.policies.findFirst({ where: eq(policies.id, id) });
  if (!policy || (!reviewer && policy.status !== "active")) throw new AppError(404, "Policy not found.");
  const history = await db
    .select({ ...getTableColumns(policyVersions), actorName: users.name })
    .from(policyVersions)
    .leftJoin(users, eq(users.id, policyVersions.actor))
    .where(eq(policyVersions.policyId, id))
    .orderBy(desc(policyVersions.version));
  const ids = policy.basis.map((b) => b.sourceId);
  const [texts, reviews] = await Promise.all([
    ids.length ? db.select().from(laws).where(inArray(laws.id, ids)) : [],
    db.select({ ...getTableColumns(lawReviews), actorName: users.name }).from(lawReviews).leftJoin(users, eq(users.id, lawReviews.actor)).where(eq(lawReviews.policyId, id)).orderBy(desc(lawReviews.id)),
  ]);
  const basis = policy.basis.map((b) => {
    const law = texts.find((l) => l.id === b.sourceId);
    return { ...b, checkedAt: law?.checkedAt ?? null, found: !!law && quoteFound(law.text, b.quote) };
  });
  if (!reviewer) return { policy: { ...policy, lawChanged: [] }, basis, reviews: [], history: [], locked: true, aiEnabled: aiEnabled() };
  return { policy, basis, reviews, history, locked: LOCKED.includes(id), aiEnabled: aiEnabled() };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { lawChanged, updatedAt, ...publicPolicy } = getTableColumns(policies);
/** What the browser needs to check copy as it's typed. Drafts never leave the compliance team. */
export async function activePolicies(db: Db) {
  const [checks, [{ judgement }]] = await Promise.all([
    db.select(publicPolicy).from(policies).where(and(eq(policies.status, "active"), ne(policies.check, "judgement"))).orderBy(policies.id),
    db.select({ judgement: sql<number>`count(*)::int` }).from(policies).where(and(eq(policies.status, "active"), eq(policies.check, "judgement"))),
  ]);
  return { policies: checks, judgement, aiEnabled: aiEnabled() };
}

// ---- Reads ----

/** An assignment stores who it went to by id. */
const eventDetail = sql<string>`case when ${events.type} = 'assigned' then coalesce((select u.name from users u where u.id = ${events.detail}), ${events.detail}) else ${events.detail} end`;

/** The same rule as canSee, as a query. */
const visible = (u: User) =>
  u.role === "reviewer" ? undefined
    : or(eq(submissions.submittedBy, u.id), u.type === "corporate_affiliate" && u.partnerId ? eq(submissions.partnerId, u.partnerId) : undefined);

export async function list(db: Db, user: User) {
  const rows = await db
    .select({
      s: submissions,
      aiStatus: versions.aiStatus,
      body: versions.body,
      open: sql<number>`(select count(*)::int from findings f where f.version_id = ${versions.id} and f.status <> 'dismissed')`,
      assigneeName: sql<string | null>`(select u.name from users u where u.id = ${submissions.assignee})`,
      /** The last thing anyone did to it, comments included. */
      updatedAt: sql<string>`(select max(e.created_at) from events e where e.submission_id = ${submissions.id})`.mapWith(submissions.createdAt),
    })
    .from(submissions)
    .innerJoin(versions, and(eq(versions.submissionId, submissions.id), eq(versions.number, submissions.currentVersion)))
    .where(and(ne(submissions.status, "removed"), visible(user)))
    .orderBy(submissions.dueAt);
  return rows.map(({ s, ...r }) => ({ ...s, ...r }));
}

export async function detail(db: Db, user: User, id: number) {
  const s = await load(db, id, user);
  const submitter = await db.query.user.findFirst({ columns: { name: true }, where: eq(users.id, s.submittedBy) });
  const [vs, history] = await Promise.all([
    db.select().from(versions).where(eq(versions.submissionId, id)).orderBy(versions.number),
    db
      .select({ ...getTableColumns(events), detail: eventDetail, actorName: users.name })
      .from(events)
      .leftJoin(users, eq(users.id, events.actor))
      .where(eq(events.submissionId, id))
      .orderBy(events.id),
  ]);
  const fs = await db
    .select()
    .from(findings)
    .where(inArray(findings.versionId, vs.map((v) => v.id)))
    .orderBy(findings.id);
  const images = await db.select({ id: posters.id, versionId: posters.versionId, text: posters.text }).from(posters).where(inArray(posters.versionId, vs.map((v) => v.id)));
  const judgement = user.role === "reviewer" ? (await library(db)).policies.filter((p) => p.check === "judgement" && inScope(p, s)) : [];
  return {
    ...s,
    submitterName: submitter?.name ?? s.submittedBy,
    versions: vs.map((v) => ({ ...v, aiStatus: effectiveAi(v), findings: fs.filter((f) => f.versionId === v.id), poster: images.find((p) => p.versionId === v.id) ?? null })),
    events: history,
    aiEnabled: aiEnabled(),
    /** For the reviewer to apply by hand when the AI hasn't. */
    judgement: judgement.map(({ id, title, requirement, citation }) => ({ id, title, requirement, citation })),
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
      detail: eventDetail,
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

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/** Everything here is derived from the audit log, so the numbers can be traced to events. */
export async function insights(db: Db, now = new Date()) {
  const [subs, evs, fs, people] = await Promise.all([
    db.select().from(submissions).where(ne(submissions.status, "removed")),
    db.select().from(events).orderBy(events.id),
    db.select({ title: findings.title }).from(findings).innerJoin(versions, eq(versions.id, findings.versionId)).innerJoin(submissions, eq(submissions.id, versions.submissionId))
      .where(and(inArray(findings.status, ["accepted", "open"]), ne(submissions.status, "removed"))),
    db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, db.select({ id: events.actor }).from(events))),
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
    byReviewer: count(recent.map((d) => d.actor)).map((r) => ({ ...r, name: people.find((p) => p.id === r.key)?.name ?? r.key })),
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
