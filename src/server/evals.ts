import { and, desc, eq, getTableColumns, isNotNull, lt, ne, sql } from "drizzle-orm";
import type { User } from "@/lib/domain";
import { DATASETS, EVALS, judge, type EvalCase, type Hit } from "@/lib/evals";
import { inScope, scan, type Policy, type RawFinding } from "@/lib/rules";
import { AiError, aiEnabled, aiScan } from "./ai";
import type { Db } from "./db";
import { evalResults, evalRuns, user as users } from "./schema";
import { models, screeningModel } from "./settings";
import { AppError, library } from "./service";

/** The host ends a request's background work after 300 seconds (maxDuration), so an older run can't still be going. */
const LIFETIME = 310_000;
/** Take no new ads after this, so the ones in progress can finish and the run can close itself. */
const STOP_TAKING = 230_000;
const WORKERS = 4;

type Run = typeof evalRuns.$inferSelect;
const cutOff = () => new Date(Date.now() - LIFETIME);
const statusOf = (r: Run) => (r.status === "running" && r.activeSince < cutOff() ? "stopped" : r.status);
const isTaken = (e: unknown): boolean =>
  e instanceof Error && ((e as { code?: string }).code === "23505" || isTaken(e.cause));

/** The model submissions use comes first, listed or not. */
export const evalModels = async (db: Db) => [...new Set([await screeningModel(db), ...models()])];

const count = (where: ReturnType<typeof sql>) => sql<number>`(count(*) filter (where ${where}))::int`;

async function summaries(db: Db, id?: number) {
  const rows = await db
    .select({
      ...getTableColumns(evalRuns),
      starter: users.name,
      checked: count(sql`${evalResults.verdict} is not null`),
      failed: count(sql`${evalResults.error} is not null`),
      violations: count(sql`${evalResults.verdict} in ('caught', 'other', 'missed')`),
      caught: count(sql`${evalResults.verdict} = 'caught'`),
      compliant: count(sql`${evalResults.verdict} in ('passed', 'false_alarm')`),
      passed: count(sql`${evalResults.verdict} = 'passed'`),
    })
    .from(evalRuns)
    .innerJoin(users, eq(users.id, evalRuns.startedBy))
    .leftJoin(evalResults, eq(evalResults.runId, evalRuns.id))
    .where(id === undefined ? undefined : eq(evalRuns.id, id))
    .groupBy(evalRuns.id, users.name)
    .orderBy(desc(evalRuns.id));
  return rows.map((r) => ({ ...r, status: statusOf(r), total: r.caseIds.length }));
}

export const listRuns = async (db: Db) => (await summaries(db)).map((r) => ({ ...r, caseIds: undefined }));

export async function runDetail(db: Db, id: number) {
  const [[run], results, { revision }] = await Promise.all([
    summaries(db, id),
    db.select().from(evalResults).where(eq(evalResults.runId, id)),
    library(db),
  ]);
  if (!run) throw new AppError(404, "Eval run not found.");
  return { ...run, libraryChanged: run.libraryRevision !== revision, results };
}

const toHit = ({ ruleId, title, quote }: RawFinding): Hit => ({ ruleId, title, quote });

async function check(c: EvalCase, policies: Policy[], model: string | null) {
  const scoped = policies.filter((p) => inScope(p, c));
  const wording = scan(c, scoped);
  const hits = [...wording, ...(model ? await aiScan(c, scoped, wording, model) : [])].map(toHit);
  return { hits, verdict: judge(c, hits), error: null };
}

/**
 * Starts a run. Wording checks finish here. A run with AI hands back the slow part, for the
 * caller to do after replying. Every result is saved as it arrives, so nothing depends on a page staying open.
 */
export async function startRun(db: Db, user: User, datasetId: string, model: string | null): Promise<{ id: number; work?: () => Promise<void> }> {
  const dataset = DATASETS.find((d) => d.id === datasetId);
  if (!dataset) throw new AppError(404, "Dataset not found.");
  if (model && !aiEnabled()) throw new AppError(409, "AI screening is off.");
  if (model && !models().includes(model)) throw new AppError(400, "Choose a model from the list.");
  const { policies, revision } = await library(db);
  const now = new Date();
  const values = { dataset: dataset.id, caseIds: dataset.cases.map((c) => c.id), libraryRevision: revision, startedBy: user.id, startedAt: now, activeSince: now };

  if (!model) {
    const results = await Promise.all(dataset.cases.map(async (c) => ({ caseId: c.id, ...(await check(c, policies, null)) })));
    return db.transaction(async (tx) => {
      const [run] = await tx.insert(evalRuns).values({ ...values, status: "finished", finishedAt: new Date() }).returning();
      await tx.insert(evalResults).values(results.map((r) => ({ runId: run.id, ...r })));
      return { id: run.id };
    });
  }
  const run = await claim(db, async (tx) => (await tx.insert(evalRuns).values({ ...values, model, status: "running" }).returning())[0]);
  return { id: run.id, work: () => work(db, run, policies) };
}

/** Checks the ads a stopped run never reached, and the ones that failed. Keeps every answer it already has. */
export async function resumeRun(db: Db, id: number): Promise<() => Promise<void>> {
  const run = await db.query.evalRuns.findFirst({ where: eq(evalRuns.id, id) });
  if (!run) throw new AppError(404, "Eval run not found.");
  if (!aiEnabled()) throw new AppError(409, "AI screening is off.");
  const { policies, revision } = await library(db);
  // One score has to come from one library. The model is the run's own, so that can't change.
  if (run.libraryRevision !== revision) throw new AppError(409, "Your policies have changed since this run. Start a new one instead.");
  const next = await claim(db, async (tx) => {
    const [row] = await tx
      .update(evalRuns)
      .set({ status: "running", activeSince: new Date(), finishedAt: null })
      .where(and(eq(evalRuns.id, id), ne(evalRuns.status, "running")))
      .returning();
    if (!row) throw new AppError(409, "This run is already going.");
    await tx.delete(evalResults).where(and(eq(evalResults.runId, id), isNotNull(evalResults.error)));
    return row;
  });
  return () => work(db, next, policies);
}

/** Only one AI run at a time, enforced by a unique index, so two clicks can't both spend money. */
async function claim(db: Db, take: (tx: Db) => Promise<Run>): Promise<Run> {
  try {
    return await db.transaction(async (tx) => {
      await tx.update(evalRuns).set({ status: "stopped" }).where(and(eq(evalRuns.status, "running"), lt(evalRuns.activeSince, cutOff())));
      return take(tx);
    });
  } catch (e) {
    if (isTaken(e)) throw new AppError(409, "Another AI run is still going. Wait for it to finish.");
    throw e;
  }
}

async function work(db: Db, run: Run, policies: Policy[]) {
  const finished = new Set((await db.select({ id: evalResults.caseId }).from(evalResults).where(eq(evalResults.runId, run.id))).map((r) => r.id));
  const queue = EVALS.filter((c) => run.caseIds.includes(c.id) && !finished.has(c.id));
  const stopAt = run.activeSince.getTime() + STOP_TAKING;
  const worker = async () => {
    while (Date.now() < stopAt) {
      const c = queue.shift();
      if (!c) return;
      const result = await check(c, policies, run.model).catch((e) => {
        console.error(`Eval ${run.id}, ${c.id} failed`, e);
        return { hits: [], verdict: null, error: e instanceof AiError ? e.message : "The AI check didn't finish." };
      });
      await db.insert(evalResults).values({ runId: run.id, caseId: c.id, ...result }).onConflictDoNothing();
    }
  };
  const outcomes = await Promise.allSettled(Array.from({ length: WORKERS }, worker));
  const lost = outcomes.find((o) => o.status === "rejected");
  if (lost) console.error(`Eval ${run.id} couldn't save a result`, lost.reason);
  const done = !lost && !queue.length;
  // If someone resumed this run meanwhile, it's theirs to close.
  await db
    .update(evalRuns)
    .set(done ? { status: "finished", finishedAt: new Date() } : { status: "stopped" })
    .where(and(eq(evalRuns.id, run.id), eq(evalRuns.activeSince, run.activeSince)));
}
