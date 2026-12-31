import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

const visit = (path: string, credentials?: string) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, {
    headers: credentials === undefined ? {} : { authorization: `Basic ${Buffer.from(credentials).toString("base64")}` },
  })).status;

afterEach(() => vi.unstubAllEnvs());

describe("site password", () => {
  it("is off when SITE_PASSWORD is not set", () => {
    vi.stubEnv("SITE_PASSWORD", "");
    expect(visit("/")).toBe(200);
  });

  it("covers pages and the API, and accepts any username", () => {
    vi.stubEnv("SITE_PASSWORD", "open:sésame");
    for (const path of ["/", "/docs", "/api/health", "/api/auth/sign-in/email"]) {
      expect(visit(path)).toBe(401);
      expect(visit(path, "guest:wrong")).toBe(401);
      expect(visit(path, "open:sésame")).toBe(401);
      expect(visit(path, "guest:open:sésame")).toBe(200);
      expect(visit(path, ":open:sésame")).toBe(200);
    }
  });

  it("skips only the weekly law check", () => {
    vi.stubEnv("SITE_PASSWORD", "sesame");
    expect(visit("/api/cron/laws")).toBe(200);
    expect(visit("/api/cron/laws/other")).toBe(401);
  });
});
