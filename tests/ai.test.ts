import { expect, it, vi } from "vitest";
import type { NewSubmission } from "@/server/service";

const aiScan = vi.hoisted(() => vi.fn());
vi.mock("@/server/ai", async (original) => ({ ...(await original<typeof import("@/server/ai")>()), aiEnabled: () => true, aiScan }));
vi.stubEnv("DATABASE_URL", "");

const { getDb } = await import("@/server/db");
const svc = await import("@/server/service");
const { toFindings } = await import("@/server/ai");
const { STARTER } = await import("@/lib/starter");
const { USERS } = await import("@/lib/domain");
const [priya, , maya] = USERS;

const input: NewSubmission = {
  title: "AI", product: "personal_loan", channel: "landing_page", partnerId: null, assetUrl: null, goLiveAt: null, body: "ClearPath loans.",
};
const finding = { ruleId: "misleading-impression", policyVersion: 1, severity: "medium", title: "Vague", quote: null, rationale: "r", suggestion: "s", citation: "UDAAP" };

it("holds approval until AI finishes, then adds its findings", async () => {
  const db = await getDb();
  const { id, versionId } = await svc.createSubmission(db, maya, input);
  expect((await svc.load(db, id, priya)).lane).toBe("standard");
  await expect(svc.decide(db, priya, id, 1, "approved", "")).rejects.toThrow("still running");
  aiScan.mockResolvedValueOnce([finding]);
  await svc.runAi(db, versionId);
  await expect(svc.decide(db, priya, id, 1, "approved", "")).rejects.toThrow("open finding");
});

it("stays out of the fast lane but reviewable when AI fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const db = await getDb();
  const { id, versionId } = await svc.createSubmission(db, maya, input);
  aiScan.mockRejectedValueOnce(new Error("down"));
  await svc.runAi(db, versionId);
  expect((await svc.load(db, id, priya)).lane).toBe("standard");
  await svc.decide(db, priya, id, 1, "approved", "");
});

it("never changes a submission that was already decided", async () => {
  const db = await getDb();
  const { id, versionId } = await svc.createSubmission(db, maya, input);
  await svc.decide(db, priya, id, 1, "changes_requested", "Reword");
  aiScan.mockResolvedValueOnce([finding]);
  await svc.runAi(db, versionId);
  expect((await svc.detail(db, priya, id)).versions[0].findings).toHaveLength(0);
});

it("gives the AI only active policies that apply, including new ones", async () => {
  const db = await getDb();
  const base = STARTER.find((p) => p.id === "respectful-tone")!;
  const on = await svc.savePolicy(db, priya, null, { ...base, title: "No jokes" }, 0, "Created");
  const draft = await svc.savePolicy(db, priya, null, { ...base, status: "draft" }, 0, "Created");
  const { versionId } = await svc.createSubmission(db, maya, input);
  aiScan.mockResolvedValueOnce([]);
  await svc.runAi(db, versionId);
  const ids = aiScan.mock.lastCall![1].map((p: { id: string }) => p.id);
  expect(ids).toContain(on.id);
  expect(ids).not.toContain(draft.id);
  expect(ids).not.toContain("fixed-rate"); // mortgage only
});

it("discards an AI run that a policy change has overtaken", async () => {
  const db = await getDb();
  const { id, versionId } = await svc.createSubmission(db, maya, input);
  const tone = (await svc.policyDetail(db, "respectful-tone")).policy;
  aiScan.mockImplementationOnce(async () => {
    const r = await svc.savePolicy(db, priya, "respectful-tone", { ...tone, severity: "medium" }, tone.version, "Raise it");
    expect(r.versionIds).toContain(versionId);
    return [finding];
  });
  await svc.runAi(db, versionId);
  const v = (await svc.detail(db, priya, id)).versions[0];
  expect([v.aiStatus, v.findings.length]).toEqual(["pending", 0]);
});

it("takes severity and citation from the library and drops anything outside it", () => {
  const scan = { body: "ClearPath loans.", product: "personal_loan" as const, channel: "search" as const };
  const f = (policy_id: string, quote: string | null) => ({ policy_id, quote, rationale: "r", suggestion: "s" });
  const out = toFindings([f("made-up", null), f("clear-disclosures", "not in the copy"), f("superlative", "loans")], scan, STARTER, [{ ...finding, ruleId: "superlative", quote: "loans" } as never]);
  expect(out).toHaveLength(1);
  expect(out[0]).toMatchObject({ ruleId: "clear-disclosures", quote: null, severity: "medium", citation: "UDAAP, 12 U.S.C. § 5531(d); Cal. Fin. Code § 22161(a)(3)" });
});
