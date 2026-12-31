import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Puts the whole site behind one shared password when SITE_PASSWORD is set. Any username works. */
export function proxy(request: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) return NextResponse.next();
  // Vercel's scheduler can't answer a password prompt. This route checks CRON_SECRET itself.
  if (request.nextUrl.pathname === "/api/cron/laws") return NextResponse.next();

  const [scheme, encoded = ""] = (request.headers.get("authorization") ?? "").split(" ");
  if (scheme.toLowerCase() === "basic") {
    const credentials = Buffer.from(encoded, "base64").toString("utf8");
    const colon = credentials.indexOf(":");
    if (colon >= 0 && timingSafeEqual(digest(credentials.slice(colon + 1)), digest(password))) return NextResponse.next();
  }
  return new NextResponse("Password required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Private demo", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}
