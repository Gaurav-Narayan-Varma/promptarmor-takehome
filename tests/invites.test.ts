import { sql } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vitest";
import { USERS } from "@/lib/domain";
import { DEMO_PASSWORD } from "@/server/demo";

vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.stubEnv("DATABASE_URL", "");
vi.stubEnv("OPENROUTER_API_KEY", "");
vi.stubEnv("SIGNUP_CODE", "let-me-in");
const { app } = await import("@/server/api");
const { getDb } = await import("@/server/db");

const cookies = new Map<string, string>();
const call = async (user: string | null, path: string, body?: unknown) => {
  const r = await app.request(`http://localhost:3000/api${path}`, {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie: (user && cookies.get(user)) || "" },
  });
  const text = await r.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, text, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), json: (/^[[{]/.test(text) ? JSON.parse(text) : null) as any };
};
const invite = (email: string, kind = "internal", partnerId: string | null = null, by = "priya") => call(by, "/invites", { email, kind, partnerId });
const join = (email: string, token?: unknown, o = {}) => call(null, "/auth/sign-up/email", { name: "New Person", email, password: "long-enough-pw", invite: token, ...o });
const member = async (email: string) => (await call("priya", "/team")).json.members.find((m: { email: string }) => m.email === email);

beforeAll(async () => {
  await getDb();
  for (const u of USERS) cookies.set(u.id, (await call(null, "/auth/sign-in/email", { email: u.email, password: DEMO_PASSWORD })).cookie);
});

it("lets only the owner invite, cancel and see invites", async () => {
  for (const u of ["tom", "maya", "jordan", "alex"]) expect((await invite("a@example.com", "internal", null, u)).status, u).toBe(403);
  await invite("seen@example.com");
  const { invites } = (await call("priya", "/team")).json;
  expect(invites).toMatchObject([{ email: "seen@example.com", type: "internal" }]);
  expect(JSON.stringify(invites)).not.toMatch(/token|hash/i);
  for (const u of ["tom", "maya", "jordan"]) {
    expect((await call(u, "/team")).json.invites).toEqual([]);
    expect((await call(u, `/invites/${invites[0].id}/cancel`, {})).status).toBe(403);
  }
});

it("brings someone in with the role they were invited to, once", async () => {
  for (const [email, kind, partnerId, role, type] of [
    ["rev@example.com", "reviewer", null, "reviewer", null], ["mkt@example.com", "internal", "lendfinder", "submitter", "internal"],
    ["corp@example.com", "corporate_affiliate", "cardcompass", "submitter", "corporate_affiliate"], ["solo@example.com", "independent_affiliate", null, "submitter", "independent_affiliate"],
  ] as const) {
    const { json } = await invite(email.toUpperCase(), kind, partnerId);
    const r = await join(email, json.token);
    expect(r.status, email).toBe(200);
    expect(await member(email)).toMatchObject({ role, type, partnerId: kind === "corporate_affiliate" ? partnerId : null, owner: false });
    expect((await join(`again-${email}`, json.token)).status).toBe(403);
    cookies.set(email, r.cookie);
  }
  expect((await call("rev@example.com", "/audit")).status).toBe(200);
  expect((await call("mkt@example.com", "/audit")).status).toBe(403);
  const { changes, invites } = (await call("priya", "/team")).json;
  expect(changes.map((c: { detail: string }) => c.detail)).toContain("New Person joined by invite: Corporate affiliate, CardCompass");
  expect(invites.map((i: { email: string }) => i.email)).toEqual(["seen@example.com"]);
});

it("refuses a link that is someone else's, cancelled, replaced, expired or made up", async () => {
  const { token } = (await invite("dana@example.com", "reviewer")).json;
  expect((await join("mallory@example.com", token)).status).toBe(403);
  for (const bad of ["made-up", ["x"], { a: 1 }]) expect((await join("dana@example.com", bad)).status).toBe(403);
  expect((await join("dana@example.com", "made-up", { code: "let-me-in" })).status).toBe(403); // a bad invite isn't quietly swapped for the code

  const second = (await invite("dana@example.com", "internal")).json.token;
  expect((await join("dana@example.com", token)).status).toBe(403); // replaced
  const id = (await call("priya", "/team")).json.invites.find((i: { email: string }) => i.email === "dana@example.com").id;
  expect((await call("priya", `/invites/${id}/cancel`, {})).status).toBe(200);
  expect((await call("priya", `/invites/${id}/cancel`, {})).status).toBe(404);
  expect((await join("dana@example.com", second)).status).toBe(403);

  const third = (await invite("dana@example.com", "internal")).json.token;
  await (await getDb()).execute(sql`update invites set expires_at = now() - interval '1 minute' where email = 'dana@example.com'`);
  expect((await join("dana@example.com", third)).status).toBe(403);
  expect(await member("dana@example.com")).toBeUndefined();
  expect(await member("mallory@example.com")).toBeUndefined();
});

it("keeps the invite usable after a mistake, and lets two sign-ups use it only once", async () => {
  const { token } = (await invite("race@example.com", "reviewer")).json;
  expect((await join("race@example.com", token, { password: "short" })).status).toBe(400);
  expect((await join("race@example.com", token, { name: "  " })).status).toBe(400);
  const both = await Promise.all([join("race@example.com", token), join("race@example.com", token)]);
  expect(both.filter((r) => r.status === 200)).toHaveLength(1);
});

it("checks what it's given", async () => {
  expect((await invite("not-an-email")).status).toBe(400);
  expect((await invite("c@example.com", "corporate_affiliate")).status).toBe(400);
  expect((await invite("c@example.com", "owner")).status).toBe(400);
  expect((await invite("MAYA@clearpath.example")).status).toBe(409);
});

it("lets the owner take work out of the queue and keeps its record", async () => {
  const queue = async (u = "priya") => (await call(u, "/submissions")).json as { id: number; status: string; submittedBy: string }[];
  const s = (await queue()).find((s) => s.status === "in_review" && s.submittedBy === "maya")!;
  for (const u of ["tom", "maya"]) expect((await call(u, `/submissions/${s.id}/remove`, {})).status).toBe(403);
  const before = (await call("priya", "/insights")).json.inQueue;
  expect((await call("priya", `/submissions/${s.id}/remove`, {})).status).toBe(200);
  for (const u of ["priya", "maya"]) expect((await queue(u)).some((x) => x.id === s.id)).toBe(false);
  expect((await call("priya", "/insights")).json.inQueue).toBe(before - 1);
  expect((await call("priya", "/audit")).json.filter((e: { submissionId: number }) => e.submissionId === s.id).map((e: { type: string }) => e.type)).toEqual(expect.arrayContaining(["removed", "submitted"]));
  expect((await call("priya", `/submissions/${s.id}`)).json.status).toBe("removed");
  expect((await call("tom", `/submissions/${s.id}/decision`, { version: 1, decision: "rejected", note: "x" })).status).toBe(409);
  expect((await call("priya", `/submissions/${s.id}/remove`, {})).status).toBe(409);
  const approved = (await queue()).find((x) => x.status === "approved")!;
  expect((await call("priya", `/submissions/${approved.id}/remove`, {})).status).toBe(409); // a decision stands
});
