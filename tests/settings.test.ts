import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { USERS } from "@/lib/domain";
import { DEMO_PASSWORD } from "@/server/demo";

const complete = vi.hoisted(() => vi.fn());
const aiScan = vi.hoisted(() => vi.fn());
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void pending.push(fn()) }));
vi.mock("@/server/ai", async (original) => ({ ...(await original<object>()), aiEnabled: () => true, aiScan, complete }));
vi.stubEnv("DATABASE_URL", "");
vi.stubEnv("OPENROUTER_MODEL", "");
const { app } = await import("@/server/api");
const { getDb } = await import("@/server/db");
const { aiSettings } = await import("@/server/schema");

const OPUS = "anthropic/claude-opus-5.6", HAIKU = "anthropic/claude-haiku-5.5";
const cookies = new Map<string, string>();
const call = async (user: string | null, path: string, body?: unknown) => {
  const r = await app.request(`http://localhost:3000/api${path}`, {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie: (user && cookies.get(user)) || "" },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, json: (await r.json()) as any, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
};
const submit = async () => {
  const { id } = (await call("maya", "/submissions", { title: "Ad", product: "personal_loan", channel: "email", partnerId: null, assetUrl: null, goLiveAt: null, body: "ClearPath loans." })).json;
  while (pending.length) await Promise.all(pending.splice(0));
  return id as number;
};
const usedOn = async (id: number) => (await call("priya", `/submissions/${id}`)).json.versions.at(-1).aiModel;

beforeAll(async () => {
  await getDb();
  for (const u of USERS) cookies.set(u.id, (await call(null, "/auth/sign-in/email", { email: u.email, password: DEMO_PASSWORD })).cookie);
});
beforeEach(() => {
  aiScan.mockReset().mockResolvedValue([]);
  complete.mockReset().mockResolvedValue({ answer: "Fine." });
});

it("screens with the model reviewers chose, from the next submission on", async () => {
  const before = await submit();
  expect(aiScan.mock.lastCall![3]).toBe(OPUS);
  expect((await call("tom", "/settings", { model: HAIKU })).status).toBe(200);
  const after = await submit();
  expect(aiScan.mock.lastCall![3]).toBe(HAIKU);
  expect([await usedOn(before), await usedOn(after)]).toEqual([OPUS, HAIKU]);
  expect((await call("priya", "/settings")).json).toMatchObject({ current: HAIKU, standard: OPUS, changes: [{ model: HAIKU, actor: "Tom Alvarez" }] });
  expect((await call("priya", "/evals/runs")).json.models[0]).toBe(HAIKU);
  // Saving the same choice again isn't a change.
  await call("priya", "/settings", { model: HAIKU });
  expect((await call("priya", "/settings")).json.changes).toHaveLength(1);
});

it("is for reviewers, takes only listed models, and keeps its history", async () => {
  for (const u of ["maya", "jordan", "alex"]) {
    expect((await call(u, "/settings")).status).toBe(403);
    expect((await call(u, "/settings", { model: OPUS })).status).toBe(403);
  }
  expect((await call("priya", "/settings", { model: "someone/expensive" })).status).toBe(400);
  await expect((async () => (await getDb()).execute(sql`delete from ai_settings`))()).rejects.toThrow();
});

it("falls back to the default when the chosen model is no longer offered", async () => {
  await (await getDb()).insert(aiSettings).values({ model: "gone/model", actor: "priya" });
  await submit();
  expect(aiScan.mock.lastCall![3]).toBe(OPUS);
});

it("lets anyone pick a model for one ObsequioGPT question", async () => {
  const ask = (model?: string) => call("alex", "/ask", { turns: [{ role: "user", text: "Hi" }], model });
  expect((await call("alex", "/ask/models")).json.models).toContain(HAIKU);
  await ask();
  expect(complete.mock.lastCall![0]).toBe(OPUS);
  await ask(HAIKU);
  expect(complete.mock.lastCall![0]).toBe(HAIKU);
  expect((await ask("someone/expensive")).status).toBe(400);
  expect(complete).toHaveBeenCalledTimes(2);
  expect((await call("priya", "/settings")).json.current).toBe(OPUS);
});
