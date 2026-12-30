import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.stubEnv("ANTHROPIC_API_KEY", "");
vi.stubEnv("DATABASE_URL", "");

const { app } = await import("@/server/api");
const { getDb } = await import("@/server/db");

const call = async (user: string, path: string, body?: unknown) => {
  const r = await app.request(`/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-demo-user": user, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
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

beforeAll(() => getDb());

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
    expect((await call("nobody", "/submissions")).status).toBe(401);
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
