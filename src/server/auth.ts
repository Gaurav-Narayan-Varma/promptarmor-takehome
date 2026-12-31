import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { createHash, timingSafeEqual } from "node:crypto";
import type { MemberType, Role, User } from "@/lib/domain";
import { getDb, type Db } from "./db";
import { claimInvite, findInvite, recordJoin } from "./invites";
import { account, rateLimit, session, user, verification } from "./schema";

/** Sign-in works only on these addresses. The second is the original one, kept so old links still work. */
const SITES = ["obsequio-app.vercel.app", "promptarmor-takehome.vercel.app"];
const hosts = process.env.VERCEL ? [...SITES, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL].filter((h) => !!h) as string[] : [];

const digest = (s: string) => createHash("sha256").update(s).digest();
/** With no SIGNUP_CODE set, nobody can sign up. */
function codeMatches(sent: unknown) {
  const code = process.env.SIGNUP_CODE?.trim();
  return !!code && typeof sent === "string" && timingSafeEqual(digest(sent.trim()), digest(code));
}

const inviteOf = (ctx: { body?: { invite?: unknown } } | null | undefined) => (typeof ctx?.body?.invite === "string" && ctx.body.invite ? ctx.body.invite : null);
const badInvite = () => new APIError("FORBIDDEN", { code: "INVALID_INVITE", message: "This invite doesn’t work any more. Ask for a new one." });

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
    // People join with an invite, which sets their role, or with the sign-up code, as an independent affiliate who sees only their own work.
    emailAndPassword: { enabled: true },
    // Names appear in the audit log, so they can't be changed after sign-up.
    disabledPaths: ["/update-user"],
    hooks: {
      // Checked here and not only in the form, so a direct request needs the code too.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        const invite = inviteOf(ctx);
        if (invite) {
          const found = await findInvite(db, invite);
          if (!found || String(ctx.body?.email).toLowerCase() !== found.email) throw badInvite();
        } else if (!codeMatches(ctx.body?.code)) throw new APIError("FORBIDDEN", { code: "INVALID_SIGNUP_CODE", message: "That sign-up code isn’t right." });
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (u, ctx) => {
            const name = u.name.trim();
            if (!name || name.length > 80) throw new APIError("BAD_REQUEST", { message: "Enter a name of up to 80 characters." });
            const token = inviteOf(ctx);
            if (!token) return { data: { ...u, name } };
            const i = await claimInvite(db, token, u.email);
            if (!i) throw badInvite();
            return { data: { ...u, name, role: i.role, type: i.type, partnerId: i.partnerId } };
          },
          after: async (u, ctx) => {
            const token = inviteOf(ctx);
            if (token) await recordJoin(db, token, u.id, u.name);
          },
        },
      },
    },
    user: {
      additionalFields: {
        // input: false means a request can never set these.
        role: { type: "string", required: true, input: false, defaultValue: "submitter" },
        type: { type: "string", required: false, input: false, defaultValue: "independent_affiliate" },
        owner: { type: "boolean", required: false, input: false, defaultValue: false },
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
  const { id, name, role, type, partnerId, owner } = s.user;
  return { id, name, role: role as Role, type: (type as MemberType) ?? null, partnerId: partnerId ?? undefined, owner: owner === true };
}
