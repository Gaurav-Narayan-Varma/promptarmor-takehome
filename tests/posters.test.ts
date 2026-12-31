import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { mergeCopy } from "@/components/poster";
import { USERS } from "@/lib/domain";
import { DEMO_PASSWORD } from "@/server/demo";

const readPoster = vi.hoisted(() => vi.fn());
const on = vi.hoisted(() => ({ ai: true }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("@/server/ai", async (original) => ({ ...(await original<object>()), aiEnabled: () => on.ai, aiScan: async () => [], readPoster }));
vi.stubEnv("DATABASE_URL", "");
const { app } = await import("@/server/api");
const { getDb } = await import("@/server/db");
const { posters } = await import("@/server/schema");

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("pretend pixels")]).toString("base64");
const cookies = new Map<string, string>();
const call = async (user: string | null, path: string, body?: unknown) => {
  const r = await app.request(`http://localhost:3000/api${path}`, {
    method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie: (user && cookies.get(user)) || "" },
  });
  const text = await r.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, headers: r.headers, json: (text.startsWith("{") ? JSON.parse(text) : null) as any };
};
const add = (user = "maya", data = PNG) => call(user, "/posters", { data });
const submit = (posterId: number | null, user = "maya") =>
  call(user, "/submissions", { title: "Poster", product: "personal_loan", channel: "landing_page", partnerId: null, assetUrl: null, goLiveAt: null, body: "ClearPath loans.", posterId });

beforeAll(async () => {
  await getDb();
  for (const u of USERS) {
    const r = await call(null, "/auth/sign-in/email", { email: u.email, password: DEMO_PASSWORD });
    cookies.set(u.id, r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "));
  }
});
beforeEach(async () => {
  on.ai = true;
  readPoster.mockReset().mockResolvedValue("Guaranteed approval!");
});

it("reads the text, then keeps the poster with the submission", async () => {
  const r = await add();
  expect([r.status, r.json.text, r.json.problem]).toEqual([201, "Guaranteed approval!", null]);
  expect(readPoster.mock.calls[0][0]).toBe(`data:image/png;base64,${PNG}`);
  const { id } = (await submit(r.json.id)).json;
  const [version] = (await call("priya", `/submissions/${id}`)).json.versions;
  expect(version.poster).toEqual({ id: r.json.id, versionId: version.id, text: "Guaranteed approval!" }); // and not the image itself
  const image = await call("priya", `/posters/${r.json.id}`);
  expect([image.status, image.headers.get("content-type"), image.headers.get("x-content-type-options")]).toEqual([200, "image/png", "nosniff"]);
});

it("shows a poster only to people who can see its submission", async () => {
  const { id } = (await add()).json;
  expect((await call("maya", `/posters/${id}`)).status).toBe(200);
  for (const u of ["jordan", "priya"]) expect((await call(u, `/posters/${id}`)).status).toBe(404); // not sent yet
  expect((await submit(id, "jordan")).status).toBe(400); // someone else's
  expect((await submit(id)).status).toBe(201);
  expect((await call("priya", `/posters/${id}`)).status).toBe(200);
  expect((await call("jordan", `/posters/${id}`)).status).toBe(404);
  expect((await call(null, `/posters/${id}`)).status).toBe(401);
  expect((await submit(id)).status).toBe(400); // already used
});

it("takes only real images, from submitters", async () => {
  expect((await add("priya")).status).toBe(403);
  expect((await add("maya", Buffer.from("<svg onload=alert(1)>").toString("base64"))).status).toBe(400);
  expect((await add("maya", "not base64!")).status).toBe(400);
  expect((await add("maya", "A".repeat(4_000_004))).status).toBe(400);
  expect(readPoster).not.toHaveBeenCalled();
});

it("keeps the poster when AI is off or fails, so the copy can be typed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  readPoster.mockRejectedValueOnce(new Error("OpenRouter key details"));
  const failed = (await add()).json;
  expect([failed.text, failed.problem]).toEqual([null, expect.stringContaining("couldn’t read")]);
  expect(failed.problem).not.toContain("OpenRouter");
  on.ai = false;
  const off = (await add()).json;
  expect(off.text).toBeNull();
  expect((await submit(off.id)).status).toBe(201);
});

it("goes with a new version too, and limits how many one person can add", async () => {
  const { id } = (await submit(null)).json;
  await call("priya", `/submissions/${id}/decision`, { version: 1, decision: "changes_requested", note: "Fix it" });
  const poster = (await add()).json.id;
  expect((await call("maya", `/submissions/${id}/versions`, { body: "ClearPath loans, fixed.", expectedVersion: 1, posterId: poster })).status).toBe(201);
  const { versions } = (await call("maya", `/submissions/${id}`)).json;
  expect(versions.map((v: { poster: { id: number } | null }) => v.poster?.id ?? null)).toEqual([null, poster]);

  await (await getDb()).insert(posters).values(Array.from({ length: 20 }, () => ({ uploadedBy: "maya", type: "image/png", data: PNG })));
  readPoster.mockClear();
  expect((await add()).status).toBe(429);
  expect(readPoster).not.toHaveBeenCalled();
  expect((await add("jordan")).status).toBe(201);
});

it("adds poster text to the copy without losing what was typed", () => {
  expect(mergeCopy("", "A $5", "")).toBe("A $5");
  expect(mergeCopy("Typed", "A", "")).toBe("Typed\n\nA");
  expect(mergeCopy("Typed\n\nA", "$& B", "A")).toBe("Typed\n\n$& B");
  expect(mergeCopy("Typed\n\nA", "", "A")).toBe("Typed");
  expect(mergeCopy("Edited", "B", "A")).toBe("Edited\n\nB");
});
