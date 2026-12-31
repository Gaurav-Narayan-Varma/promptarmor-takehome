import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { partnerName, roleLabel, type User } from "@/lib/domain";
import type { Db } from "./db";
import { invites, memberChanges, user as users } from "./schema";
import { AppError } from "./service";
import type { MemberInput } from "./team";

const DAYS = 7;
/** Only the hash is stored, so reading the database doesn't give anyone a working link. */
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const pending = () => and(isNull(invites.acceptedAt), isNull(invites.cancelledAt));
const usable = (token: string) => and(eq(invites.tokenHash, hash(token)), pending(), gt(invites.expiresAt, new Date()));

const ownerOnly = (u: User) => {
  if (!u.owner) throw new AppError(403, "Only the workspace owner can invite people.");
};

/** Returns the link's token, which can't be shown again. Inviting the same address twice replaces the first link. */
export async function createInvite(db: Db, actor: User, { email, kind, partnerId }: MemberInput & { email: string }) {
  ownerOnly(actor);
  if (kind === "corporate_affiliate" && !partnerId) throw new AppError(400, "Choose the company they work for.");
  if (await db.query.user.findFirst({ columns: { id: true }, where: eq(users.email, email) })) throw new AppError(409, "That person already has an account. Change their role below instead.");
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  await db.transaction(async (tx) => {
    await tx.update(invites).set({ cancelledAt: new Date() }).where(and(eq(invites.email, email), pending()));
    await tx.insert(invites).values({
      tokenHash: hash(token), email, role: kind === "reviewer" ? "reviewer" : "submitter", type: kind === "reviewer" ? null : kind,
      partnerId: kind === "corporate_affiliate" ? partnerId : null, createdBy: actor.id, expiresAt,
    });
  });
  return { token, email, expiresAt };
}

export const pendingInvites = (db: Db) =>
  db.select({ id: invites.id, email: invites.email, role: invites.role, type: invites.type, partnerId: invites.partnerId, expiresAt: invites.expiresAt })
    .from(invites).where(pending()).orderBy(desc(invites.id));

export async function cancelInvite(db: Db, actor: User, id: number) {
  ownerOnly(actor);
  const rows = await db.update(invites).set({ cancelledAt: new Date() }).where(and(eq(invites.id, id), pending())).returning({ id: invites.id });
  if (!rows.length) throw new AppError(404, "That invite was already used or cancelled.");
}

export async function findInvite(db: Db, token: string) {
  const [i] = await db.select({ email: invites.email, role: invites.role, type: invites.type, partnerId: invites.partnerId }).from(invites).where(usable(token));
  return i ?? null;
}

/** Uses the invite up. One statement, so two sign-ups can't both get in on it. */
export async function claimInvite(db: Db, token: string, email: string) {
  const [i] = await db.update(invites).set({ acceptedAt: new Date() }).where(and(usable(token), eq(invites.email, email))).returning();
  return i ?? null;
}

export async function recordJoin(db: Db, token: string, userId: string, name: string) {
  const [i] = await db.update(invites).set({ acceptedBy: userId }).where(eq(invites.tokenHash, hash(token))).returning();
  await db.insert(memberChanges).values({ userId, actor: i.createdBy, detail: `${name} joined by invite: ${[roleLabel(i), partnerName(i.partnerId)].filter(Boolean).join(", ")}` });
}
