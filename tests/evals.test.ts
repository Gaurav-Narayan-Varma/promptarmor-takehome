import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { PRODUCTS, USERS } from "@/lib/domain";
import { DATASETS, EVALS, judge, type EvalCase } from "@/lib/evals";
import { inScope } from "@/lib/rules";
import { STARTER } from "@/lib/starter";

const aiScan = vi.hoisted(() => vi.fn());
const on = vi.hoisted(() => ({ ai: true }));
vi.mock("@/server/ai", async (original) => ({ ...(await original<typeof import("@/server/ai")>()), aiEnabled: () => on.ai, aiScan }));
vi.stubEnv("DATABASE_URL", "");
const { getDb } = await import("@/server/db");
const { listRuns, resumeRun, runDetail, startRun } = await import("@/server/evals");
const { evalRuns, policyVersions } = await import("@/server/schema");
const OPUS = "anthropic/claude-opus-5.6";
const priya = USERS.find((u) => u.id === "priya")!;

it("has 10 violations and 10 compliant ads per product", () => {
  expect(new Set(EVALS.map((c) => c.id)).size).toBe(EVALS.length);
  for (const p of PRODUCTS) {
    const cases = EVALS.filter((c) => c.product === p);
    expect([cases.filter((c) => c.breaks.length).length, cases.filter((c) => !c.breaks.length).length]).toEqual([10, 10]);
  }
});

it("only expects policies that exist and apply to the ad", () => {
  for (const c of EVALS) for (const id of c.breaks) {
    const p = STARTER.find((p) => p.id === id);
    expect(p && inScope(p, c), `${c.id}: ${id}`).toBe(true);
  }
});

it("links every real violation to where it came from", () => {
  for (const c of EVALS) if (c.origin !== "written") expect(c.source?.url, c.id).toMatch(/^https:/);
});

it("counts a violation as caught only for the right reason", () => {
  const bad = { breaks: ["a"] } as EvalCase;
  const good = { breaks: [] as string[] } as EvalCase;
  const hit = (ruleId: string, quote: string | null) => ({ ruleId, quote, title: "" });
  expect(judge(bad, [hit("b", "x"), hit("a", null)])).toBe("caught");
  expect(judge(bad, [hit("b", "x")])).toBe("other");
  expect(judge(bad, [hit("b", null)])).toBe("missed");
  expect(judge(good, [])).toBe("passed");
  expect(judge(good, [hit("b", null)])).toBe("false_alarm");
});

it("fills every dataset with cases from the answer key", () => {
  expect(DATASETS.map((d) => [d.id, d.cases.length])).toEqual([["all", 60], ["real", 25], ["compliant", 30], ["personal_loan", 20], ["credit_card", 20], ["mortgage_prequal", 20]]);
});

describe("runs", () => {
  beforeEach(() => { on.ai = true; aiScan.mockReset().mockResolvedValue([]); });

  it("finishes wording checks straight away, without the AI", async () => {
    const db = await getDb();
    on.ai = false;
    const { id, work } = await startRun(db, priya, "all", null);
    expect(work).toBeUndefined();
    expect(await runDetail(db, id)).toMatchObject({ status: "finished", model: null, checked: 60, failed: 0, violations: 30, compliant: 30, starter: "Priya Shah", libraryChanged: false });
    expect(aiScan).not.toHaveBeenCalled();
    await expect(startRun(db, priya, "all", OPUS)).rejects.toThrow("off");
    await expect(startRun(db, priya, "nope", null)).rejects.toThrow("not found");
  });

  it("saves AI results as they arrive, and allows one AI run at a time", async () => {
    const db = await getDb();
    aiScan.mockImplementation(async (input) => (input.body === "No hidden fees" ? [{ ruleId: "clear-disclosures", title: "t", quote: "No hidden fees" }] : []));
    const { id, work } = await startRun(db, priya, "real", OPUS);
    expect((await listRuns(db))[0]).toMatchObject({ id, status: "running", checked: 0, total: 25 });
    await expect(startRun(db, priya, "all", OPUS)).rejects.toThrow("still going");
    await expect(resumeRun(db, id)).rejects.toThrow("already going");
    await work!();
    const run = await runDetail(db, id);
    expect(run).toMatchObject({ status: "finished", checked: 25 });
    expect(run.results.find((r) => r.caseId === "loan-hidden-fees")!.verdict).toBe("caught");
    const [input, policies] = aiScan.mock.calls.find(([i]) => i.body === "No hidden fees")!;
    expect(input.product).toBe("personal_loan");
    expect(policies.map((p: { id: string }) => p.id)).not.toContain("fixed-rate");
  });

  it("runs and resumes on the model that was picked", async () => {
    const db = await getDb();
    const haiku = "anthropic/claude-haiku-5.5";
    await expect(startRun(db, priya, "credit_card", "openai/gpt-6.2-astra-pro")).rejects.toThrow("from the list");
    aiScan.mockRejectedValueOnce(new Error("x"));
    const { id, work } = await startRun(db, priya, "credit_card", haiku);
    await work!();
    await (await resumeRun(db, id))();
    expect(await runDetail(db, id)).toMatchObject({ model: haiku, checked: 20 });
    expect(new Set(aiScan.mock.calls.map((c) => c[3]))).toEqual(new Set([haiku]));
  });

  it("keeps good answers and checks only the failed ads again", async () => {
    const db = await getDb();
    aiScan.mockRejectedValueOnce(new Error("secret detail")).mockRejectedValueOnce(new Error("x"));
    const { id, work } = await startRun(db, priya, "credit_card", OPUS);
    await work!();
    const first = await runDetail(db, id);
    expect(first).toMatchObject({ status: "finished", checked: 18, failed: 2 });
    expect(JSON.stringify(first)).not.toContain("secret detail");
    aiScan.mockClear();
    await (await resumeRun(db, id))();
    expect(aiScan).toHaveBeenCalledTimes(2);
    expect(await runDetail(db, id)).toMatchObject({ status: "finished", checked: 20, failed: 0 });
  });

  it("shows a run that was cut off as stopped, and lets it or another start", async () => {
    const db = await getDb();
    const { id } = await startRun(db, priya, "credit_card", OPUS); // its work never runs
    await db.update(evalRuns).set({ activeSince: new Date(Date.now() - 400_000) }).where(eq(evalRuns.id, id));
    expect((await runDetail(db, id)).status).toBe("stopped");
    await (await resumeRun(db, id))();
    expect(await runDetail(db, id)).toMatchObject({ status: "finished", checked: 20 });
  });

  it("won't mix two versions of the library in one score", async () => {
    const db = await getDb();
    aiScan.mockRejectedValueOnce(new Error("x"));
    const { id, work } = await startRun(db, priya, "credit_card", OPUS);
    await work!();
    const [v] = await db.select().from(policyVersions).limit(1);
    await db.insert(policyVersions).values({ policyId: v.policyId, version: 99, snapshot: v.snapshot, note: "test", actor: "priya" });
    expect((await runDetail(db, id)).libraryChanged).toBe(true);
    await expect(resumeRun(db, id)).rejects.toThrow("policies have changed");
  });
});
