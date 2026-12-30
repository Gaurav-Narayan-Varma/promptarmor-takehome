import { expect, it, vi } from "vitest";
import type { NewSubmission } from "@/server/service";

const aiScan = vi.hoisted(() => vi.fn());
vi.mock("@/server/ai", () => ({ aiEnabled: () => true, aiScan }));
vi.stubEnv("DATABASE_URL", "");

const { getDb } = await import("@/server/db");
const svc = await import("@/server/service");
const { USERS } = await import("@/lib/domain");
const [priya, , maya] = USERS;

const input: NewSubmission = {
  title: "AI", product: "personal_loan", channel: "landing_page", partnerId: null, assetUrl: null, goLiveAt: null, body: "ClearPath loans.",
};
const finding = { ruleId: "ai", severity: "medium", title: "Vague", quote: null, rationale: "r", suggestion: "s", citation: "UDAAP" };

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
