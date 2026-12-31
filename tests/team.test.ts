import { sql } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vitest";
import { USERS } from "@/lib/domain";
import { DEMO_PASSWORD } from "@/server/demo";

vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.stubEnv("DATABASE_URL", "");
vi.stubEnv("SIGNUP_CODE", "let-me-in");
vi.stubEnv("OPENROUTER_API_KEY", "");
const { app } = await import("@/server/api");
const { getDb } = await import("@/server/db");
const { DDL } = await import("@/server/schema");

const cookies = new Map<string, string>();
const call = async (user: string | null, path: string, body?: unknown) => {
  const r = await app.request(`http://localhost:3000/api${path}`, {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie: (user && cookies.get(user)) || "" },
  });
  const text = await r.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), json: (/^[[{]/.test(text) ? JSON.parse(text) : null) as any };
};
const submit = async (user: string, o = {}) =>
  (await call(user, "/submissions", { title: "T", product: "personal_loan", channel: "email", partnerId: null, assetUrl: null, goLiveAt: null, body: "ClearPath loans.", ...o })).json.id as number;
const set = (id: string, kind: string, partnerId: string | null = null, by = "priya") => call(by, `/team/${id}`, { kind, partnerId });
const names = async (user: string) => (await call(user, "/team")).json.members.map((m: { name: string }) => m.name).sort();
const sees = async (user: string, id: number) => {
  const one = (await call(user, `/submissions/${id}`)).status === 200;
  expect((await call(user, "/submissions")).json.some((s: { id: number }) => s.id === id)).toBe(one); // the list and the page agree
  return one;
};
const join = async (id: string, name: string) => {
  const r = await call(null, "/auth/sign-up/email", { name, email: `${id}@example.com`, password: "long-enough-pw", code: "let-me-in" });
  cookies.set(id, r.cookie);
  return r.json.user.id as string;
};

beforeAll(async () => {
  await getDb();
  for (const u of USERS) cookies.set(u.id, (await call(null, "/auth/sign-in/email", { email: u.email, password: DEMO_PASSWORD })).cookie);
});

it("puts everyone in one workspace that Priya owns", async () => {
  const { workspace, members } = (await call("priya", "/team")).json;
  expect(workspace).toBe("ClearPath Financial");
  expect(members.filter((m: { owner: boolean }) => m.owner).map((m: { id: string }) => m.id)).toEqual(["priya"]);
  expect(Object.fromEntries(members.map((m: { id: string; type: string }) => [m.id, m.type]))).toEqual({
    priya: null, tom: null, maya: "internal", jordan: "corporate_affiliate", alex: "independent_affiliate",
  });
  expect(members.map((m: { email: string }) => m.email).sort()).toEqual(USERS.map((u) => u.email).sort());
  expect(await names("maya")).toHaveLength(5);
});

it("doesn't show affiliates the other partners", async () => {
  expect(await names("jordan")).toEqual(["Jordan Lee", "Priya Shah"]);
  expect(await names("alex")).toEqual(["Alex Rivera", "Priya Shah"]);
  expect((await call("alex", "/team")).json.changes).toEqual([]);
  expect((await call(null, "/team")).status).toBe(401);
});

it("lets only the owner change roles, and never the owner's own", async () => {
  for (const by of ["tom", "maya", "jordan", "alex"]) expect((await set("alex", "reviewer", null, by)).status, by).toBe(403);
  expect((await set("priya", "internal")).status).toBe(400);
  expect((await set("nobody", "internal")).status).toBe(404);
  expect((await set("alex", "corporate_affiliate")).status).toBe(400); // needs a company
  expect((await set("alex", "corporate_affiliate", "independent")).status).toBe(400); // not a company
  expect((await set("alex", "owner")).status).toBe(400);
});

it("starts sign-ups as independent affiliates, whatever they ask for", async () => {
  const id = await join("sam", "Sam New");
  const tried = await call(null, "/auth/sign-up/email", { name: "X", email: "x@example.com", password: "long-enough-pw", code: "let-me-in", owner: true, type: "internal" });
  const members = (await call("priya", "/team")).json.members as { id: string; name: string; type: string; owner: boolean }[];
  expect(members.find((m) => m.id === id)).toMatchObject({ type: "independent_affiliate", owner: false });
  const x = members.find((m) => m.name === "X");
  if (tried.status === 200) expect(x).toMatchObject({ type: "independent_affiliate", owner: false });
  else expect(x).toBeUndefined();
});

it("screens independent copy as affiliate copy and keeps independents apart", async () => {
  const id = await submit("alex", { partnerId: "cardcompass" }); // the claim is ignored
  const s = (await call("priya", `/submissions/${id}`)).json;
  expect(s.partnerId).toBe("independent");
  expect(s.versions[0].findings.map((f: { ruleId: string }) => f.ruleId)).toContain("affiliate-disclosure");
  expect(await sees("alex", id)).toBe(true);
  for (const u of ["sam", "jordan", "maya"]) expect(await sees(u, id), u).toBe(false);
  // The same spotless copy is low priority from an internal marketer, and never from an independent.
  const clean = { product: "mortgage_prequal", channel: "landing_page", body: "See what you may qualify for with ClearPath Financial mortgage prequalification. Prequalification is not a commitment to lend. ClearPath Financial, NMLS #000000. Equal Housing Lender. We may earn a commission when you apply through links on this page." };
  const lane = async (user: string) => { const { json } = await call("priya", `/submissions/${await submit(user, clean)}`); return [json.partnerId, json.versions[0].findings.length, json.lane]; };
  expect(await lane("maya")).toEqual([null, 0, "fast"]);
  expect(await lane("alex")).toEqual(["independent", 0, "standard"]);
});

it("changes what someone sees as soon as their type changes", async () => {
  const jordans = await submit("jordan");
  const alexs = await submit("alex");
  expect(await sees("alex", jordans)).toBe(false);
  expect((await set("alex", "corporate_affiliate", "lendfinder")).status).toBe(200);
  expect(await sees("alex", jordans)).toBe(true);
  expect(await sees("alex", alexs)).toBe(true); // still theirs
  expect(await sees("jordan", alexs)).toBe(false); // sent before Alex joined LendFinder
  expect(await names("jordan")).toEqual(["Alex Rivera", "Jordan Lee", "Priya Shah"]);
  await set("alex", "independent_affiliate");
  expect(await sees("alex", jordans)).toBe(false);
  const { changes } = (await call("tom", "/team")).json;
  expect(changes[0]).toMatchObject({ actor: "Priya Shah", detail: "Alex Rivera: Corporate affiliate, LendFinder to Independent affiliate" });
  await expect((await getDb()).execute(sql`delete from member_changes`)).rejects.toThrow();
});

it("lets a promoted reviewer take work, but not decide on their own", async () => {
  const own = await submit("alex", { body: "ClearPath loans. We may earn a commission." });
  const other = await submit("maya");
  expect((await call("priya", `/submissions/${other}/assign`, { assignee: "alex" })).status).toBe(400);
  await set("alex", "reviewer");
  expect((await call("priya", "/reviewers")).json.map((r: { id: string }) => r.id).sort()).toEqual(["alex", "priya", "tom"]);
  expect((await call("alex", `/submissions/${own}/decision`, { version: 1, decision: "approved", note: "" })).status).toBe(403);
  expect((await call("priya", `/submissions/${other}/assign`, { assignee: "alex" })).status).toBe(200);
  const row = async () => (await call("priya", "/submissions")).json.find((s: { id: number }) => s.id === other);
  expect((await row()).assigneeName).toBe("Alex Rivera");
  expect((await call("priya", `/submissions/${other}`)).json.events.at(-1).detail).toBe("Alex Rivera");

  await set("alex", "independent_affiliate"); // and back again
  expect((await row()).assignee).toBeNull();
  expect((await call("priya", `/submissions/${other}`)).json.events.at(-1).detail).toBe("unassigned");
  expect((await call("alex", "/reviewers")).status).toBe(403);
});

it("gives types to accounts made before there were any, and leaves later choices alone", async () => {
  const db = await getDb();
  await set("tom", "internal");
  await db.execute(sql`update users set member_type = null where id in ('maya', 'jordan', 'alex')`);
  await db.execute(sql`update users set owner = false`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db as any).$client.exec(DDL);
  const { members } = (await call("priya", "/team")).json;
  expect(Object.fromEntries(members.filter((m: { id: string }) => USERS.some((u) => u.id === m.id)).map((m: { id: string; type: string; owner: boolean }) => [m.id, [m.type, m.owner]]))).toEqual({
    priya: [null, true], tom: ["internal", false], maya: ["internal", false], jordan: ["corporate_affiliate", false], alex: ["independent_affiliate", false],
  });
});
