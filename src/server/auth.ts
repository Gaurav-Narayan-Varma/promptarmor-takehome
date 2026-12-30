import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Role, User } from "@/lib/domain";
import { getDb, type Db } from "./db";
import { account, rateLimit, session, user, verification } from "./schema";

const hosts = [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL].filter((h) => !!h) as string[];

const create = (db: Db) =>
  betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification, rateLimit } }),
    // Development gets a fixed secret so the app runs with no setup. Production has to set its own.
    secret: process.env.BETTER_AUTH_SECRET || (process.env.NODE_ENV === "production" ? undefined : "local-development-only-not-a-real-secret"),
    baseURL: process.env.BETTER_AUTH_URL || {
      allowedHosts: [...hosts, "localhost:*"],
      protocol: hosts.length ? "https" : "http",
      fallback: hosts.length ? `https://${hosts[0]}` : "http://localhost:3000",
    },
    // Accounts decide who can approve marketing, so they are provisioned, not self-served.
    emailAndPassword: { enabled: true, disableSignUp: true },
    user: {
      additionalFields: {
        // input: false means a request can never set these.
        role: { type: "string", required: true, input: false },
        title: { type: "string", required: false, input: false },
        partnerId: { type: "string", required: false, input: false },
      },
    },
    // Serverless instances don't share memory, so login attempts are counted in the database.
    rateLimit: { storage: "database" },
  });

let auth: Promise<ReturnType<typeof create>> | undefined;
export function getAuth() {
  auth ??= getDb().then(create).catch((e) => {
    auth = undefined;
    throw e;
  });
  return auth;
}

export async function sessionUser(headers: Headers): Promise<User | null> {
  const s = await (await getAuth()).api.getSession({ headers });
  if (!s) return null;
  const { id, name, role, title, partnerId } = s.user;
  return { id, name, role: role as Role, title: title ?? "", partnerId: partnerId ?? undefined };
}
