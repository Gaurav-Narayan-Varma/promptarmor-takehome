import { expect, it, vi } from "vitest";
import { PRODUCTS } from "@/lib/domain";
import { EVALS, judge, type EvalCase } from "@/lib/evals";
import { inScope } from "@/lib/rules";
import { STARTER } from "@/lib/starter";

const aiScan = vi.hoisted(() => vi.fn());
const on = vi.hoisted(() => ({ ai: true }));
vi.mock("@/server/ai", async (original) => ({ ...(await original<typeof import("@/server/ai")>()), aiEnabled: () => on.ai, aiScan }));
vi.stubEnv("DATABASE_URL", "");
const { getDb } = await import("@/server/db");
const svc = await import("@/server/service");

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

it("runs the AI on one case with only the policies in scope", async () => {
  const db = await getDb();
  aiScan.mockResolvedValueOnce([]);
  await svc.evalAi(db, "loan-hidden-fees");
  const [input, policies] = aiScan.mock.calls[0];
  expect(input.body).toBe("No hidden fees");
  expect(policies.map((p: { id: string }) => p.id)).toContain("clear-disclosures");
  expect(policies.map((p: { id: string }) => p.id)).not.toContain("fixed-rate");
  await expect(svc.evalAi(db, "nope")).rejects.toThrow("not found");
  on.ai = false;
  await expect(svc.evalAi(db, "loan-hidden-fees")).rejects.toThrow("off");
});
