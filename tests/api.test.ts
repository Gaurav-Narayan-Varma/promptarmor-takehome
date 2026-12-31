import { beforeAll, describe, expect, it, vi } from "vitest";
import { USERS } from "@/lib/domain";
import { DEMO_PASSWORD } from "@/server/demo";

vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.stubEnv("OPENROUTER_API_KEY", "");
vi.stubEnv("DATABASE_URL", "");
vi.stubEnv("SIGNUP_CODE", "let-me-in");

const { app } = await import("@/server/api");
const { getDb } = await import("@/server/db");

const cookies = new Map<string, string>();
const post = (path: string, body: unknown, cookie = "") =>
  app.request(`http://localhost:3000/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie },
    body: JSON.stringify(body),
  });
const signIn = (id: string, password = DEMO_PASSWORD) =>
  post("/auth/sign-in/email", { email: USERS.find((u) => u.id === id)?.email ?? id, password });

const call = async (user: string | null, path: string, body?: unknown) => {
  const cookie = (user && cookies.get(user)) || "";
  const r = body === undefined ? await app.request(`http://localhost:3000/api${path}`, { headers: { cookie } }) : await post(path, body, cookie);
  const text = await r.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, text, json: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : null) as any };
};
const draft = {
  title: "Test", product: "personal_loan", channel: "landing_page", partnerId: null, assetUrl: null, goLiveAt: null,
  body: "ClearPath loans. Guaranteed approval.",
};
const create = async (o = {}, user = "maya") => (await call(user, "/submissions", { ...draft, ...o })).json.id as number;
const decide = (id: number, decision: string, version = 1, note = "") =>
  call("priya", `/submissions/${id}/decision`, { version, decision, note });

beforeAll(async () => {
  await getDb();
  for (const u of USERS) {
    const r = await signIn(u.id);
    expect(r.status).toBe(200);
    cookies.set(u.id, r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "));
  }
});

describe("login", () => {
  it("rejects bad credentials the same way for known and unknown emails", async () => {
    const wrong = await signIn("priya", "not-the-password");
    const unknown = await signIn("nobody@example.com");
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  const signUp = (o = {}) => post("/auth/sign-up/email", { name: "Sam New", email: "sam@example.com", password: "long-enough-pw", code: "let-me-in", ...o });

  it("signs people up as submitters who see only their own work", async () => {
    const r = await signUp();
    expect(r.status).toBe(200);
    cookies.set("sam", r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "));
    expect((await call("sam", "/submissions")).json).toEqual([]);
    const other = await create();
    expect((await call("sam", `/submissions/${other}`)).status).toBe(404);
    expect((await call("sam", `/submissions/${other}/comments`, { text: "hi" })).status).toBe(404);
    expect((await call("sam", "/audit")).status).toBe(403);

    const mine = await create({}, "sam");
    expect((await call("sam", "/submissions")).json).toHaveLength(1);
    const d = (await call("priya", `/submissions/${mine}`)).json;
    expect([d.submitterName, d.events[0].actorName]).toEqual(["Sam New", "Sam New"]);
    const csv = (await call("priya", "/audit.csv")).text;
    expect(csv).toContain('"Sam New","s***@example.com"');
    expect(csv).not.toContain("sam@example.com");
  });

  it("needs the sign-up code, and lets nobody in when none is set", async () => {
    const before = (await call("priya", "/team")).json.members.length;
    const o = { email: "nocode@example.com" };
    for (const code of [undefined, "", "wrong", "LET-ME-IN", 1, ["let-me-in"]]) expect((await signUp({ ...o, code })).status, String(code)).toBe(403);
    for (const unset of ["", "  "]) {
      vi.stubEnv("SIGNUP_CODE", unset);
      for (const code of [undefined, "", "  ", "let-me-in"]) expect((await signUp({ ...o, code })).status).toBe(403);
    }
    vi.stubEnv("SIGNUP_CODE", "let-me-in");
    expect((await signUp({ email: "priya@clearpath.example", code: "wrong" })).status).toBe(403); // doesn't reveal who has an account
    expect((await call("priya", "/team")).json.members).toHaveLength(before);
    expect((await signUp({ ...o, code: " let-me-in " })).status).toBe(200);
  });

  it("never grants a role or partner at sign-up", async () => {
    for (const [i, extra] of [{ role: "reviewer" }, { partnerId: "lendfinder" }].entries()) {
      const r = await signUp({ email: `sneaky${i}@example.com`, ...extra });
      const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
      cookies.set("sneaky", cookie);
      expect((await call("sneaky", "/audit")).status).not.toBe(200);
      const list = await call("sneaky", "/submissions");
      expect(list.status === 401 || list.json.length === 0).toBe(true);
    }
  });

  it("rejects duplicate emails, short passwords and blank names", async () => {
    expect((await signUp({ email: "PRIYA@clearpath.example" })).status).toBe(422);
    expect((await signUp({ email: "a@example.com", password: "short" })).status).toBe(400);
    expect((await signUp({ email: "b@example.com", name: "   " })).status).toBe(400);
  });

  it("does not let someone promote themselves", async () => {
    await post("/auth/update-user", { role: "reviewer", partnerId: null }, cookies.get("jordan"));
    expect((await call("jordan", "/audit")).status).toBe(403);
  });

  it("ignores a forged identity and ends the session on sign-out", async () => {
    const forged = await app.request("http://localhost:3000/api/submissions", { headers: { "x-demo-user": "priya", cookie: "better-auth.session_token=priya.fake" } });
    expect(forged.status).toBe(401);
    const cookie = (await signIn("tom")).headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const get = () => app.request("http://localhost:3000/api/audit", { headers: { cookie } });
    expect((await get()).status).toBe(200);
    await post("/auth/sign-out", {}, cookie);
    expect((await get()).status).toBe(401);
  });
});

describe("review workflow", () => {
  it("runs submit → confirm → request changes → resubmit → approve", async () => {
    const id = await create();
    let d = (await call("priya", `/submissions/${id}`)).json;
    expect(d.versions[0].findings).toHaveLength(1);
    expect((await decide(id, "approved")).status).toBe(409);
    expect((await decide(id, "changes_requested")).status).toBe(400);

    await call("priya", `/findings/${d.versions[0].findings[0].id}`, { status: "accepted" });
    expect((await decide(id, "changes_requested")).status).toBe(200);

    const v2 = { body: "ClearPath loans. Subject to credit review.", expectedVersion: 1 };
    expect((await call("maya", `/submissions/${id}/versions`, v2)).status).toBe(201);
    expect((await call("maya", `/submissions/${id}/versions`, v2)).status).toBe(400);
    expect((await decide(id, "approved", 1)).status).toBe(409); // decided on a stale version
    expect((await decide(id, "approved", 2)).status).toBe(200);
    expect((await decide(id, "rejected", 2, "x")).status).toBe(409); // already decided

    d = (await call("priya", `/submissions/${id}`)).json;
    expect(d.status).toBe("approved");
    expect(d.events.map((e: { type: string }) => e.type)).toEqual([
      "submitted", "confirmed_finding", "changes_requested", "resubmitted", "approved",
    ]);
  });

  it("needs a reason to dismiss a high finding, and remembers it on the next version", async () => {
    const id = await create();
    const f = (await call("priya", `/submissions/${id}`)).json.versions[0].findings[0];
    expect((await call("priya", `/findings/${f.id}`, { status: "dismissed" })).status).toBe(400);
    expect((await call("priya", `/findings/${f.id}`, { status: "dismissed", reason: "Quoted in a warning" })).status).toBe(200);
    await decide(id, "changes_requested", 1, "Reword the intro");
    await call("maya", `/submissions/${id}/versions`, { body: draft.body + " More.", expectedVersion: 1 });
    const d = (await call("priya", `/submissions/${id}`)).json;
    expect(d.versions[1].findings[0]).toMatchObject({ status: "dismissed", resolution: "Quoted in a warning" });
  });

  it("bulk-approves the fast lane only", async () => {
    const clean = await create({ body: "ClearPath loans." });
    const risky = await create();
    const r = (await call("priya", "/bulk-approve", { items: [{ id: clean, version: 1 }, { id: risky, version: 1 }] })).json;
    expect(r.approved).toEqual([clean]);
    expect(r.failed[0].id).toBe(risky);
  });
});

describe("queue", () => {
  it("says when each submission was last touched", async () => {
    const id = await create();
    const seen = async () => (await call("priya", "/submissions")).json.find((s: { id: number }) => s.id === id).updatedAt as string;
    const before = await seen();
    expect(before).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    await new Promise((r) => setTimeout(r, 5));
    await call("priya", `/submissions/${id}/comments`, { text: "Looking now" });
    expect((await seen()) > before).toBe(true);
  });
});

describe("access", () => {
  it("keeps evals to reviewers", async () => {
    expect((await call(null, "/evals/runs")).status).toBe(401);
    expect((await call("maya", "/evals/runs")).status).toBe(403);
    expect((await call("jordan", "/evals/runs", { dataset: "all", model: null })).status).toBe(403);
    const r = await call("priya", "/evals/runs", { dataset: "all", model: null });
    expect(r.status).toBe(201);
    expect((await call("priya", `/evals/runs/${r.json.id}`)).json.checked).toBe(60);
    expect((await call("priya", "/evals/runs", { dataset: "nope", model: null })).status).toBe(400);
    expect((await call("priya", "/evals/runs/999999")).status).toBe(404);
  });

  it("limits affiliates to their own submissions", async () => {
    const mine = await create({ channel: "affiliate", partnerId: "quickcash" }, "jordan");
    const other = await create();
    const d = (await call("jordan", `/submissions/${mine}`)).json;
    expect(d.partnerId).toBe("lendfinder"); // a claimed partner is ignored
    expect((await call("jordan", `/submissions/${other}`)).status).toBe(404);
    const list = (await call("jordan", "/submissions")).json as { partnerId: string }[];
    expect(list.every((s) => s.partnerId === "lendfinder")).toBe(true);
  });

  it("keeps reviewer actions away from submitters", async () => {
    const id = await create({ body: "ClearPath loans." });
    for (const [path, body] of [
      [`/submissions/${id}/decision`, { version: 1, decision: "approved", note: "" }],
      ["/bulk-approve", { items: [{ id, version: 1 }] }],
      [`/submissions/${id}/assign`, { assignee: "priya" }],
      ["/audit", undefined],
      ["/audit.csv", undefined],
      ["/insights", undefined],
    ] as const) {
      expect((await call("maya", path, body)).status, path).toBe(403);
    }
    expect((await call(null, "/submissions")).status).toBe(401);
  });

  it("rejects script links and escapes formulas in the export", async () => {
    expect((await call("maya", "/submissions", { ...draft, assetUrl: "javascript:alert(1)" })).status).toBe(400);
    await create({ title: "=HYPERLINK(1)" });
    expect((await call("priya", "/audit.csv")).text).toContain(`"'=HYPERLINK(1)"`);
  });

  it("does not let the audit log be edited", async () => {
    const db = await getDb();
    await expect(db.execute("delete from events")).rejects.toThrow();
  });
});

describe("insights", () => {
  it("reports numbers from the log", async () => {
    const r = (await call("priya", "/insights")).json;
    expect(r.medianHours).toBeGreaterThanOrEqual(0);
    expect(r.weeks).toHaveLength(4);
    expect(r.inQueue).toBeGreaterThan(0);
  });
});

describe("compliance library", () => {
  const policy = {
    status: "active", source: "company", severity: "high", title: "No holiday pressure", requirement: "Don't tie borrowing to gift guilt.",
    suggestion: "Describe the product.", citation: "ClearPath policy MKT-10", products: [], channels: [], check: "flag", phrases: ["gift guilt"], basis: [],
  };
  const add = async (o = {}) => call("priya", "/policies", { policy: { ...policy, ...o } });
  const edit = (id: string, expectedVersion: number, o = {}, note = "Because") => call("priya", `/policies/${id}`, { policy: { ...policy, ...o }, expectedVersion, note });
  const found = async (id: number) => (await call("priya", `/submissions/${id}`)).json.versions.at(-1).findings as { id: number; ruleId: string; status: string }[];

  it("can be read by submitters, who see only what's in force and can't change it", async () => {
    const draft = (await add({ status: "draft", title: "Secret draft" })).json.id;
    const live = (await add({ title: "Readable", phrases: ["readable phrase"] })).json.id;
    await edit(live, 1, { title: "Readable", phrases: ["readable phrase"], severity: "low" }, "Private reasoning");
    const shown = (await call("priya", "/policies")).json.policies.filter((p: { status: string }) => p.status === "active").length;
    for (const u of ["maya", "jordan", "alex"]) {
      const all = await call(u, "/policies");
      expect([all.status, all.json.policies.length]).toEqual([200, shown]);
      expect(all.text).not.toContain("Secret draft");
      expect((await call(u, `/policies/${draft}`)).status).toBe(404);
      const one = await call(u, `/policies/${live}`);
      expect([one.status, one.json.policy.title, one.json.history, one.json.reviews]).toEqual([200, "Readable", [], []]);
      expect(one.text).not.toContain("Private reasoning");
      for (const [path, body] of [["/policies", { policy }], [`/policies/${live}`, { policy, expectedVersion: 2, note: "x" }], [`/policies/${live}/confirm`, { version: 2, lawIds: [], note: "x" }], ["/suggestions/1/approve", { wording: null }], ["/suggestions/1/dismiss", { note: "x" }]] as const)
        expect((await call(u, path, body)).status, path).toBe(403);
      expect((await call(u, "/suggestions")).status).toBe(403);
    }
    expect((await call("priya", `/policies/${live}`)).json.policy.version).toBe(2);
    expect((await call(null, "/policies")).status).toBe(401);
    const active = await call("maya", "/policies/active");
    expect(active.status).toBe(200);
    expect(active.text).not.toContain("Secret draft");
    expect((await call(null, "/policies/active")).status).toBe(401);
  });

  it("validates policies", async () => {
    expect((await add({ phrases: [] })).status).toBe(400);
    expect((await add({ citation: " " })).status).toBe(400);
    expect((await add({ check: "built_in", phrases: [] })).status).toBe(400);
    expect((await call("priya", "/policies/nope")).status).toBe(404);
  });

  it("re-screens open work when a policy is added, changed or turned off", async () => {
    const id = await create({ body: "ClearPath loans. Beat the gift guilt." });
    const decided = await create({ body: "ClearPath loans. Less gift guilt." });
    await decide(decided, "changes_requested", 1, "Reword");
    const p = (await add()).json;
    const f = (await found(id)).find((f) => f.ruleId === p.id)!;
    expect(f.status).toBe("open");
    expect(await found(decided)).toHaveLength(0);
    expect((await decide(id, "approved")).status).toBe(409);

    await call("priya", `/findings/${f.id}`, { status: "dismissed", reason: "Quoting a customer" });
    await add({ title: "Unrelated", phrases: ["zzz"] });
    expect((await found(id)).find((x) => x.id === f.id)!.status).toBe("dismissed");
    expect((await edit(p.id, 1, { requirement: "Stricter now." })).json.version).toBe(2);
    expect((await found(id)).find((x) => x.id === f.id)!.status).toBe("open");

    await edit(p.id, 2, { status: "off" });
    expect((await found(id)).some((x) => x.ruleId === p.id)).toBe(false);
    const d = (await call("priya", `/submissions/${id}`)).json;
    expect(d.events.filter((e: { type: string }) => e.type === "rescreened").length).toBe(3);
  });

  it("keeps every version, with a reason, and refuses stale edits", async () => {
    const p = (await add({ title: "Versioned", phrases: ["qqq"] })).json;
    expect((await edit(p.id, 1, {}, " ")).status).toBe(400);
    expect((await edit(p.id, 1, { title: "Renamed" }, "Clearer")).status).toBe(200);
    expect((await edit(p.id, 1, { title: "Lost update" })).status).toBe(409);
    const { history } = (await call("priya", `/policies/${p.id}`)).json;
    expect(history.map((h: { note: string; snapshot: { title: string } }) => [h.note, h.snapshot.title])).toEqual([["Clearer", "Renamed"], ["Created", "Versioned"]]);
    const { sql } = await import("drizzle-orm");
    await expect((await getDb()).execute(sql`delete from policy_versions`)).rejects.toThrow();
  });

  it("lets built-in policies be edited but not the one guarding the screening", async () => {
    const list = (await call("priya", "/policies")).json.policies;
    const get = (id: string) => list.find((p: { id: string }) => p.id === id);
    const save = (id: string, o = {}) => call("priya", `/policies/${id}`, { policy: { ...get(id), ...o }, expectedVersion: 1, note: "Test" });
    expect((await save("reviewer-manipulation", { status: "off" })).status).toBe(403);
    expect((await save("superlative", { check: "flag", phrases: ["best"] })).status).toBe(400);
    expect((await save("superlative", { severity: "low" })).status).toBe(200);
    const id = await create({ body: "ClearPath has the best rates." });
    expect((await found(id))[0]).toMatchObject({ ruleId: "superlative", severity: "low", policyVersion: 2 });
  });

  it("gives reviewers a checklist of what the wording checks can't judge", async () => {
    const id = await create();
    expect((await call("priya", `/submissions/${id}`)).json.judgement.length).toBeGreaterThan(2);
    expect((await call("maya", `/submissions/${id}`)).json.judgement).toEqual([]);
  });
});
