import { beforeAll, describe, expect, it, vi } from "vitest";
import { DEMO_PASSWORD, USERS } from "@/lib/domain";

vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.stubEnv("ANTHROPIC_API_KEY", "");
vi.stubEnv("DATABASE_URL", "");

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

  const signUp = (o = {}) => post("/auth/sign-up/email", { name: "Sam New", email: "sam@example.com", password: "long-enough-pw", ...o });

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

  it("flags live copy that changed after approval, and can revoke", async () => {
    const id = await create({ body: "ClearPath loans." });
    await decide(id, "approved");
    expect((await call("priya", `/submissions/${id}/live-check`, { body: "ClearPath loans. No credit check." })).json.result).toBe("violation");
    expect((await call("priya", `/submissions/${id}/revoke`, { reason: "Live page changed" })).status).toBe(200);
    expect((await call("priya", `/submissions/${id}`)).json.status).toBe("changes_requested");
  });
});

describe("access", () => {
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
