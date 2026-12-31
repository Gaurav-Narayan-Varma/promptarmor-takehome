import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { NewSubmission } from "@/server/service";

const aiScan = vi.hoisted(() => vi.fn());
vi.mock("@/server/ai", async (original) => ({ ...(await original<typeof import("@/server/ai")>()), aiEnabled: () => true, aiScan }));
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void pending.push(fn()) }));
vi.stubEnv("DATABASE_URL", "");

const { getDb } = await import("@/server/db");
const svc = await import("@/server/service");
const { toFindings } = await import("@/server/ai");
const { STARTER } = await import("@/lib/starter");
const { USERS } = await import("@/lib/domain");
const { DEMO_PASSWORD } = await import("@/server/demo");
const { policies, versions } = await import("@/server/schema");
const { seed } = await import("@/server/seed");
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
  const tone = (await svc.policyDetail(db, USERS[0], "respectful-tone")).policy;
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
  expect(out[0]).toMatchObject({ ruleId: "clear-disclosures", quote: null, severity: "medium", citation: "UDAAP, 12 U.S.C. § 5531(d)" });
});

describe("screenings nobody is running", () => {
  const load = async (id: number) => (await svc.detail(await getDb(), priya, id)).versions[0];

  it("are started by the next request after an upgrade re-screens the queue", async () => {
    const db = await getDb();
    const { app } = await import("@/server/api");
    const { id, versionId } = await svc.createSubmission(db, maya, input);
    aiScan.mockReset().mockResolvedValue([]);
    await svc.runAi(db, versionId);
    expect((await load(id)).aiStatus).toBe("done");
    // As if an earlier release had shipped different wording.
    await db.update(policies).set({ citation: "Old citation" }).where(eq(policies.id, "misleading-impression"));
    await seed(db);
    expect((await load(id)).aiStatus).toBe("failed"); // never stuck on "still running"

    const request = (path: string, init = {}) => app.request(`http://localhost:3000/api${path}`, init);
    const signIn = await request("/auth/sign-in/email", {
      method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email: USERS[0].email, password: DEMO_PASSWORD }),
    });
    const cookie = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    expect((await request("/submissions", { headers: { cookie } })).status).toBe(200);
    await Promise.all(pending.splice(0));
    expect((await load(id)).aiStatus).toBe("done");
  });

  it("are claimed once, and never while a run is under way", async () => {
    const db = await getDb();
    const { versionId } = await svc.createSubmission(db, maya, input);
    expect(await svc.claimStalledAi(db)).not.toContain(versionId);
    await db.update(versions).set({ aiStartedAt: new Date(Date.now() - 10 * 60_000) }).where(eq(versions.id, versionId));
    const claims = (await Promise.all([svc.claimStalledAi(db), svc.claimStalledAi(db)])).flat();
    expect(claims.filter((x) => x === versionId)).toHaveLength(1);
  });
});
