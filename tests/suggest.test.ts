import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { USERS } from "@/lib/domain";
import { DEMO_PASSWORD } from "@/server/demo";
import type { Source } from "@/lib/sources";
import snapshot from "@/server/regulations/snapshot.json";
import type { Fetched } from "@/server/regulations/fetch";

const complete = vi.hoisted(() => vi.fn());
const fetchAll = vi.hoisted(() => vi.fn());
const on = vi.hoisted(() => ({ ai: true }));
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void pending.push(fn()) }));
vi.mock("@/server/ai", async (original) => ({ ...(await original<object>()), aiEnabled: () => on.ai, aiScan: async () => [], complete }));
vi.mock("@/server/regulations/fetch", async (original) => ({ ...(await original<object>()), fetchAll, fetchNotices: async () => [] }));
vi.stubEnv("DATABASE_URL", "");

const { app } = await import("@/server/api");
const { getDb } = await import("@/server/db");
const { laws, lawSyncs } = await import("@/server/schema");
const { changesIn, toSuggestions } = await import("@/server/regulations/suggest");
const { STARTER } = await import("@/lib/starter");

const LAWS = snapshot.laws as Record<string, Fetched>;
const CAN_SPAM = "usc-15-7704";
const ADDRESS = "a valid physical postal address of the sender";
const amended = LAWS[CAN_SPAM].text.replace(ADDRESS, "a valid physical street address of the sender");
const cookies = new Map<string, string>();
const call = async (user: string | null, path: string, body?: unknown) => {
  const r = await app.request(`http://localhost:3000/api${path}`, {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie: (user && cookies.get(user)) || "" },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, json: (await r.json()) as any, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
};
const settle = () => Promise.all(pending.splice(0));
const policy = async (id: string) => (await call("priya", `/policies/${id}`)).json;
const open = async () => (await call("priya", "/suggestions")).json.open;

const words = { title: "Missing street address", requirement: "Marketing email must include the sender's street address.", suggestion: "Add the street address.", severity: "low", products: [], channels: ["email"] };
const update = (o = {}) => ({ action: "update", policy_id: "email-address", reason: "A P.O. box no longer counts.", policy: { ...words, quotes: ["a valid physical street address of the sender"], ...o } });
const keep = (id: string) => ({ action: "keep", policy_id: id, reason: "The opt-out rule didn't move.", policy: null });
const fresh = (o = {}) => ({ action: "new", policy_id: null, reason: "Nothing covers this.", policy: { ...words, title: "Hidden sender", quotes: ["a valid physical street address of the sender"], ...o } });
const answer = (...suggestions: unknown[]) => complete.mockResolvedValueOnce({ suggestions });

beforeAll(async () => {
  await getDb();
  for (const u of USERS) cookies.set(u.id, (await call(null, "/auth/sign-in/email", { email: u.email, password: DEMO_PASSWORD })).cookie);
});
beforeEach(() => { on.ai = true; complete.mockReset().mockResolvedValue({ suggestions: [] }); });

it("drafts suggestions when a check finds a change, without touching any policy", async () => {
  const before = (await policy("email-address")).policy;
  fetchAll.mockImplementationOnce(async (sources: Source[]) => sources.map((source) => ({ source, ok: { ...LAWS[source.id], ...(source.id === CAN_SPAM && { text: amended }) } })));
  answer(update(), keep("email-optout"), fresh());
  expect((await call("priya", "/laws/sync", {})).status).toBe(202);
  await settle();
  expect(complete).toHaveBeenCalledTimes(1); // only the law that changed
  const sent = JSON.parse(complete.mock.calls[0][2][1].content);
  expect(JSON.stringify(sent.changes)).toContain("street address");
  expect(sent.law_text).toBeUndefined();
  expect(sent.policies.find((p: { id: string }) => p.id === "email-address").quotes[0].still_in_law).toBe(false);

  expect((await open()).map((s: { kind: string }) => s.kind).sort()).toEqual(["keep", "new", "update"]);
  expect((await policy("email-address")).policy).toEqual({ ...before, lawChanged: [CAN_SPAM] });
});

it("changes the library only when a reviewer approves, under their name", async () => {
  const all = await open();
  const of = (kind: string) => all.find((s: { kind: string }) => s.kind === kind).id;
  expect((await call("maya", "/suggestions")).status).toBe(403);
  expect((await call("maya", `/suggestions/${of("update")}/approve`, { wording: null })).status).toBe(403);

  expect((await call("priya", `/suggestions/${of("update")}/approve`, { wording: null })).status).toBe(200);
  const p = await policy("email-address");
  expect(p.policy).toMatchObject({ version: 2, title: words.title, severity: "high", check: "built_in", lawChanged: [], basis: [{ sourceId: CAN_SPAM }] });
  expect([p.basis[0].found, p.history[0].actorName, p.reviews[0].lawIds]).toEqual([true, "Priya Shah", [CAN_SPAM]]);
  expect((await call("priya", `/suggestions/${of("update")}/approve`, { wording: null })).status).toBe(409);

  await call("priya", `/suggestions/${of("keep")}/approve`, { wording: null });
  expect((await policy("email-optout")).policy).toMatchObject({ version: 1, lawChanged: [] });

  const edited = { title: "Our title", requirement: "Ours.", suggestion: "Ours.", severity: "medium" };
  expect((await call("priya", `/suggestions/${of("new")}/approve`, { wording: { ...edited, title: " " } })).status).toBe(400);
  const { policyId } = (await call("priya", `/suggestions/${of("new")}/approve`, { wording: edited })).json;
  expect((await policy(policyId)).policy).toMatchObject({ ...edited, version: 1, status: "active", check: "judgement", channels: ["email"] });
  expect(await open()).toEqual([]);
  await settle();
});

it("needs a reason to dismiss, and refuses a suggestion the policy has moved past", async () => {
  const ask = async (...s: unknown[]) => {
    answer(...s);
    expect((await call("priya", `/laws/${CAN_SPAM}/suggest`, {})).status).toBe(202);
    await settle();
    return (await open())[0];
  };
  const first = await ask(update({ title: "Again" }));
  expect((await call("priya", `/suggestions/${first.id}/dismiss`, { note: " " })).status).toBe(400);
  expect((await call("priya", `/suggestions/${first.id}/dismiss`, { note: "Not needed" })).status).toBe(200);
  expect((await policy("email-address")).policy.title).toBe(words.title);

  const second = await ask(update({ title: "Once more" }));
  const { policy: p } = await policy("email-address");
  await call("tom", "/policies/email-address", { policy: { ...p, title: "Tom's title" }, expectedVersion: p.version, note: "Mine" });
  expect((await open())[0].outdated).toBe(true);
  expect((await call("priya", `/suggestions/${second.id}/approve`, { wording: null })).status).toBe(409);
  expect((await policy("email-address")).policy.title).toBe("Tom's title");

  const third = await ask(update({ title: "Latest" })); // a new draft replaces the old one
  expect([(await open()).length, third.outdated]).toEqual([1, false]);
  await settle();
});

it("reports a failed or abandoned draft, and lets it be retried", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const status = async () => (await call("priya", "/suggestions")).json;
  let fail = () => {};
  complete.mockReset().mockImplementationOnce(() => new Promise((_, reject) => { fail = () => reject(new Error("down")); }));
  await call("priya", `/laws/${CAN_SPAM}/suggest`, {});
  expect((await call("priya", `/laws/${CAN_SPAM}/suggest`, {})).status).toBe(409);
  await vi.waitFor(() => expect(complete).toHaveBeenCalled());
  fail();
  await settle();
  expect((await status()).failed).toHaveLength(1);
  expect((await open()).length).toBe(1); // the earlier suggestion is still there
  await (await getDb()).update(laws).set({ draftStatus: "pending", draftStartedAt: new Date(Date.now() - 3_600_000) }).where(eq(laws.id, CAN_SPAM));
  expect(await status()).toMatchObject({ drafting: [], failed: [{ id: CAN_SPAM }] });
  answer();
  expect((await call("priya", `/laws/${CAN_SPAM}/suggest`, {})).status).toBe(202);
  await settle();
  expect(await status()).toMatchObject({ open: [], failed: [], drafting: [] });
  expect((await call("priya", "/laws/made-up/suggest", {})).status).toBe(404);
});

it("does nothing extra when AI is off", async () => {
  on.ai = false;
  await (await getDb()).update(lawSyncs).set({ finishedAt: new Date(0) });
  fetchAll.mockImplementationOnce(async (sources: Source[]) => sources.map((source) => ({ source, ok: LAWS[source.id] })));
  await call("priya", "/laws/sync", {});
  await settle();
  expect(complete).not.toHaveBeenCalled();
  expect((await policy("email-optout")).policy.lawChanged).toEqual([CAN_SPAM]); // still flagged for a person
  expect((await call("priya", `/laws/${CAN_SPAM}/suggest`, {})).status).toBe(400);
});

it("drops anything the official text doesn't back", () => {
  const law = { id: CAN_SPAM, text: amended };
  const resting = STARTER.filter((p) => p.basis.some((b) => b.sourceId === CAN_SPAM)).map((p) => ({ ...p, lawChanged: [CAN_SPAM] }));
  const kinds = (...raw: unknown[]) => toSuggestions(raw as never, law, resting).map((s) => s.kind);
  expect(kinds(update({ quotes: ["every email must be approved by a lawyer"] }), fresh({ quotes: [ADDRESS] }))).toEqual([]);
  expect(kinds({ ...update(), policy_id: "superlative" }, { ...update(), policy: null }, update({ title: "x".repeat(121) }))).toEqual([]);
  expect(kinds(keep("email-address"))).toEqual([]); // its passage is gone, so it can't still fit
  expect(kinds(keep("email-optout"), keep("email-optout"))).toEqual(["keep"]);
  expect(kinds(fresh(), fresh(), fresh(), fresh())).toHaveLength(3);
});

it("sends the changed lines with only a little around them", () => {
  const lines = Array.from({ length: 50 }, (_, i) => `line ${i}`);
  const sent = JSON.stringify(changesIn(lines.join("\n"), lines.with(25, "NEW").join("\n")));
  expect(sent).toContain("NEW");
  expect(sent).toContain("line 23");
  expect(sent).not.toContain("line 5\\n");
});
