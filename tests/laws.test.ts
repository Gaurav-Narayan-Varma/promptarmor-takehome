import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { USERS } from "@/lib/domain";
import { DEMO_PASSWORD } from "@/server/demo";
import { SOURCES, type Source } from "@/lib/sources";
import snapshot from "@/server/regulations/snapshot.json";
import type { Fetched, Outcome } from "@/server/regulations/fetch";

const fetchAll = vi.hoisted(() => vi.fn());
const fetchNotices = vi.hoisted(() => vi.fn());
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void pending.push(fn()) }));
vi.mock("@/server/regulations/fetch", async (original) => ({ ...(await original<object>()), fetchAll, fetchNotices }));
vi.stubEnv("OPENROUTER_API_KEY", "");
vi.stubEnv("DATABASE_URL", "");
vi.stubEnv("CRON_SECRET", "cron-test-secret");

const { app } = await import("@/server/api");
const { getDb } = await import("@/server/db");
const { seed } = await import("@/server/seed");
const schema = await import("@/server/schema");
const { eq, sql } = await import("drizzle-orm");
const { commentaryOn, plain, uscode } = await import("@/server/regulations/fetch");

const cookies = new Map<string, string>();
const call = async (user: string | null, path: string, body?: unknown, headers = {}) => {
  const r = await app.request(`http://localhost:3000/api${path}`, {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie: (user && cookies.get(user)) || "", ...headers },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, json: (await r.json()) as any, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
};
const LAWS = snapshot.laws as Record<string, Fetched>;
/** What the publishers would send, with some laws changed or unreachable. */
const publish = (o: Record<string, Partial<Fetched> | string> = {}) =>
  fetchAll.mockImplementationOnce(async (sources: Source[]): Promise<Outcome[]> =>
    sources.map((source) => {
      const x = o[source.id];
      return typeof x === "string" ? { source, error: x } : { source, ok: { ...LAWS[source.id], ...x } };
    }));
const forgetCooldown = async () => (await getDb()).update(schema.lawSyncs).set({ finishedAt: new Date(0) });
const sync = async () => {
  await forgetCooldown();
  const r = await call("priya", "/laws/sync", {});
  await Promise.all(pending.splice(0));
  return r;
};
const list = async () => (await call("priya", "/laws")).json;
const policy = async (id: string) => (await call("priya", `/policies/${id}`)).json;

beforeAll(async () => {
  await getDb();
  for (const u of USERS) cookies.set(u.id, (await call(null, "/auth/sign-in/email", { email: u.email, password: DEMO_PASSWORD })).cookie);
});
beforeEach(() => {
  fetchAll.mockReset();
  fetchNotices.mockReset().mockResolvedValue([]);
});

describe("syncing the law", () => {
  it("reports no changes when the text is the same, even if spacing moved", async () => {
    publish({ "cfr-12-1026.24": { text: LAWS["cfr-12-1026.24"].text.replaceAll(" ", "  ") } });
    expect((await sync()).status).toBe(202);
    const r = await list();
    expect(r.syncs[0]).toMatchObject({ trigger: "manual", actorName: "Priya Shah", checked: SOURCES.length, changed: 0, failed: 0, error: null });
    expect([r.toReview, r.running]).toEqual([0, false]);
  });

  it("flags the policies behind a changed law, without rewriting them", async () => {
    const before = await policy("email-address");
    const text = LAWS["usc-15-7704"].text.replace("a valid physical postal address of the sender", "a street address of the sender");
    publish({ "usc-15-7704": { text } });
    await sync();
    const p = await policy("email-address");
    expect(p.policy).toEqual({ ...before.policy, lawChanged: ["usc-15-7704"] });
    expect(p.basis[0].found).toBe(false);
    expect((await policy("email-optout")).basis[0].found).toBe(true); // same law, different passage
    expect((await policy("superlative")).policy.lawChanged).toEqual([]);

    const law = (await call("priya", "/laws/usc-15-7704")).json;
    expect(law.text).toBe(text);
    expect(law.previous.text).toBe(LAWS["usc-15-7704"].text);
    expect(law.policies.find((x: { id: string }) => x.id === "email-address")).toMatchObject({ flagged: true, quotes: [{ found: false }] });

    // The next sync finds nothing new, but nobody has looked yet.
    publish({ "usc-15-7704": { text } });
    await sync();
    expect((await list()).syncs[0].changed).toBe(0);
    expect((await policy("email-address")).policy.lawChanged).toEqual(["usc-15-7704"]);
  });

  it("clears the flag only when a reviewer confirms what they saw, and keeps a record", async () => {
    const confirm = (o = {}, user = "priya") => call(user, "/policies/email-address/confirm", { version: 1, lawIds: ["usc-15-7704"], note: "Still needs an address", ...o });
    expect((await confirm({}, "maya")).status).toBe(403);
    expect((await confirm({ note: " " })).status).toBe(400);
    expect((await confirm({ version: 9 })).status).toBe(409);
    expect((await confirm({ lawIds: [] })).status).toBe(409);
    expect((await confirm()).status).toBe(200);
    const p = await policy("email-address");
    expect([p.policy.lawChanged, p.policy.version]).toEqual([[], 1]);
    expect(p.reviews[0]).toMatchObject({ actorName: "Priya Shah", note: "Still needs an address", lawIds: ["usc-15-7704"] });
    expect((await confirm()).status).toBe(409);
  });

  it("keeps the last good text when a publisher is down", async () => {
    publish({ "cfr-12-1002.4": "www.ecfr.gov answered 503" });
    await sync();
    const r = await list();
    expect(r.syncs[0]).toMatchObject({ failed: 1, error: null });
    expect(r.laws.find((l: { id: string }) => l.id === "cfr-12-1002.4").error).toContain("503");
    expect((await call("priya", "/laws/cfr-12-1002.4")).json.text).toBe(LAWS["cfr-12-1002.4"].text);
    expect((await policy("ecoa-discouragement")).policy.lawChanged).toEqual([]);
  });

  it("changes nothing when the whole sync fails, and lets it be retried at once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchAll.mockRejectedValueOnce(new Error("boom"));
    await sync();
    expect((await list()).syncs[0].error).toBeTruthy();
    publish();
    expect((await call("priya", "/laws/sync", {})).status).toBe(202);
    await Promise.all(pending.splice(0));
  });

  it("keeps earlier notices when the Federal Register is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    publish();
    fetchNotices.mockResolvedValueOnce([{ id: "n1", title: "A rule", type: "Rule", url: "https://www.federalregister.gov/x", publishedOn: "2026-12-01", effectiveOn: null, cfr: "12 CFR 1026" }]);
    await sync();
    publish();
    fetchNotices.mockRejectedValueOnce(new Error("down"));
    await sync();
    expect((await list()).notices).toHaveLength(1);
  });

  it("runs one at a time, with a pause between manual checks", async () => {
    await forgetCooldown();
    let finish = () => {};
    fetchAll.mockImplementationOnce(() => new Promise((r) => { finish = () => r(SOURCES.map((source) => ({ source, ok: LAWS[source.id] }))); }));
    expect((await call("priya", "/laws/sync", {})).status).toBe(202);
    expect((await list()).running).toBe(true);
    expect((await call("tom", "/laws/sync", {})).status).toBe(409);
    finish();
    await Promise.all(pending.splice(0));
    const again = await call("tom", "/laws/sync", {});
    expect([again.status, again.json.error]).toEqual([409, expect.stringContaining("Try again in")]);
  });

  it("recovers from a sync that was cut off", async () => {
    await (await getDb()).insert(schema.lawSyncs).values({ trigger: "weekly", actor: "system", startedAt: new Date(Date.now() - 3_600_000) });
    expect((await list()).running).toBe(false);
    publish();
    expect((await call("priya", "/laws/sync", {})).status).toBe(202);
    await Promise.all(pending.splice(0));
  });

  it("can be read by everyone, and checked by reviewers and by the scheduler with its secret", async () => {
    for (const u of ["maya", "jordan"]) {
      const { json } = await call(u, "/laws");
      expect([json.laws.length, json.toReview, json.syncs.some((s: { actorName: string | null; actor: string }) => s.actorName || s.actor)]).toEqual([SOURCES.length, 0, false]);
      const law = await call(u, "/laws/usc-15-45");
      expect([law.status, law.json.text.length > 100, law.json.policies.some((p: { flagged: boolean }) => p.flagged)]).toEqual([200, true, false]);
      expect((await call(u, "/laws/usc-15-45/suggest", {})).status).toBe(403);
      expect((await call(u, "/laws/sync", {})).status).toBe(403);
    }
    expect((await call(null, "/cron/laws")).status).toBe(401);
    expect((await call("priya", "/cron/laws", undefined, { authorization: "Bearer nope" })).status).toBe(401);
    expect(fetchAll).not.toHaveBeenCalled();
    publish(); // the weekly run ignores the pause between manual checks
    const r = await call(null, "/cron/laws", undefined, { authorization: "Bearer cron-test-secret" });
    expect([r.status, r.json.checked]).toEqual([200, SOURCES.length]);
    expect((await list()).syncs[0].trigger).toBe("weekly");
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(null, "/cron/laws", undefined, { authorization: "Bearer " })).status).toBe(401);
    expect((await call(null, "/cron/laws", undefined, { authorization: "Bearer undefined" })).status).toBe(401);
  });

  it("keeps every wording", async () => {
    await expect((await getDb()).execute(sql`delete from law_versions`)).rejects.toThrow();
    await expect((await getDb()).execute(sql`update law_reviews set note = 'x'`)).rejects.toThrow();
  });
});

describe("linking policies to the law", () => {
  const base = { status: "draft", source: "regulation", severity: "low", title: "T", requirement: "R", suggestion: "S", citation: "C", products: [], channels: [], check: "judgement", phrases: [] };
  const add = (basis: unknown[]) => call("priya", "/policies", { policy: { ...base, basis } });
  it("accepts only passages that are really in the official text", async () => {
    expect((await add([{ sourceId: "usc-15-45", quote: "unfair or deceptive acts or practices in or affecting commerce" }])).status).toBe(201);
    const invented = await add([{ sourceId: "usc-15-45", quote: "every advertisement must be approved by a lawyer" }]);
    expect([invented.status, invented.json.error]).toEqual([400, expect.stringContaining("15 U.S.C. § 45")]);
    expect((await add([{ sourceId: "made-up", quote: "unfair or deceptive acts or practices" }])).status).toBe(400);
  });
});

describe("upgrading an existing library", () => {
  it("updates untouched starters, leaves edited ones alone, and re-screens open work", async () => {
    const db = await getDb();
    const { id } = (await call("maya", "/submissions", { title: "Up", product: "personal_loan", channel: "landing_page", partnerId: null, assetUrl: null, goLiveAt: null, body: "ClearPath has the best rates. Act now." })).json;
    const { policy: pressure } = await policy("pressure");
    await call("priya", "/policies/pressure", { policy: { ...pressure, title: "Ours now" }, expectedVersion: 1, note: "Our wording" });
    // As if an earlier release had shipped different wording.
    await db.update(schema.policies).set({ citation: "Old citation", basis: [] }).where(eq(schema.policies.id, "superlative"));
    await seed(db);
    expect((await policy("superlative")).policy).toMatchObject({ version: 2, citation: expect.stringContaining("FTC Act") });
    expect((await policy("pressure")).policy).toMatchObject({ version: 2, title: "Ours now" });
    const found = (await call("priya", `/submissions/${id}`)).json.versions[0].findings;
    expect(found.find((f: { ruleId: string }) => f.ruleId === "superlative").policyVersion).toBe(2);
    // A database from before the library existed has findings but no policies.
    await db.execute(sql`truncate policy_versions, law_reviews, policies cascade`);
    await db.update(schema.findings).set({ rationale: "Old wording" }).where(eq(schema.findings.ruleId, "superlative"));
    await seed(db);
    expect((await call("priya", `/submissions/${id}`)).json.versions[0].findings.every((f: { rationale: string }) => f.rationale !== "Old wording")).toBe(true);
    await db.update(schema.policies).set({ version: 2 }).where(eq(schema.policies.id, "superlative"));
    await seed(db); // and it settles
    expect((await policy("superlative")).policy.version).toBe(2);
  });

  it("removes laws it no longer covers, retires what rested only on them, and keeps the history", async () => {
    const db = await getDb();
    const old = { sourceId: "ca-fin-22161", quote: "refers to the supervision of the business by the state" };
    await db.insert(schema.laws).values({ id: old.sourceId, ...LAWS["usc-15-45"], checkedAt: new Date() });
    const [like] = await db.select().from(schema.policies).where(eq(schema.policies.id, "email-honest"));
    const retired = { ...like, id: "ca-state-supervision", version: 1, basis: [old], channels: [], lawChanged: [old.sourceId] };
    await db.insert(schema.policies).values(retired);
    await db.insert(schema.policyVersions).values({ policyId: retired.id, version: 1, snapshot: retired, note: "Starter library", actor: "system" });
    // Someone's own wording survives, without the quote.
    const { policy: tone } = await policy("respectful-tone");
    expect((await call("priya", "/policies/respectful-tone", { policy: { ...tone, title: "Our tone" }, expectedVersion: tone.version, note: "Ours" })).status).toBe(200);
    await db.update(schema.policies).set({ basis: [old, { sourceId: "usc-15-45", quote: "unfair or deceptive acts" }], lawChanged: [old.sourceId, "usc-15-45"] }).where(eq(schema.policies.id, "respectful-tone"));

    await seed(db);
    const after = async () => ({ gone: await policy(retired.id), kept: (await policy("respectful-tone")).policy });
    const { gone, kept } = await after();
    expect(gone.policy).toMatchObject({ status: "off", basis: [], lawChanged: [], version: 2 });
    expect(gone.history).toHaveLength(2);
    expect(kept).toMatchObject({ title: "Our tone", status: "active", basis: [{ sourceId: "usc-15-45" }], lawChanged: ["usc-15-45"], version: tone.version + 2 });
    expect((await call("priya", "/laws/ca-fin-22161")).status).toBe(404);
    expect((await call("priya", "/policies")).json.policies.map((p: { id: string }) => p.id)).not.toContain(retired.id);
    const revive = await call("priya", `/policies/${retired.id}`, { policy: { ...gone.policy, status: "active" }, expectedVersion: 2, note: "Back on" });
    expect(revive.status).toBe(403);
    await seed(db); // and it settles
    expect(await after()).toEqual({ gone, kept });
  });
});

describe("reading the publishers", () => {
  it("turns markup into plain text", () => {
    expect(plain("<P>(a) <I>Rule.</I> A&#xA7;1 &amp; b</P><script>x()</script><P>(b) Next</P>")).toBe("(a) Rule. A§1 & b\n(b) Next");
  });
  it("cuts one section out of the commentary", () => {
    const xml = "<HD1>Section 1026.16—Advertising</HD1><P>1. Cards.</P><HD1>Section 1026.24—Advertising</HD1><P>1. Loans.</P>";
    expect(commentaryOn(xml, "1026.16")).toContain("Cards");
    expect(commentaryOn(xml, "1026.16")).not.toContain("Loans");
    expect(() => commentaryOn(xml, "1026.99")).toThrow();
  });
  it("fails loudly when a page changes layout", () => {
    expect(() => uscode("<html>Sorry</html>", "u")).toThrow("layout");
  });
});
