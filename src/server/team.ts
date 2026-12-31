import { desc, eq, and, inArray, or, sql } from "drizzle-orm";
import { WORKSPACE, partnerName, roleLabel, type MemberType, type User } from "@/lib/domain";
import type { Db } from "./db";
import { events, memberChanges, submissions, user as users } from "./schema";
import { AppError } from "./service";

/** Compliance and internal marketers see everyone. Affiliates see their own company and the owner, so partners can't look each other up. */
const visible = (u: User) =>
  u.role === "reviewer" || u.type === "internal" ? undefined
    : or(eq(users.owner, true), eq(users.id, u.id), u.type === "corporate_affiliate" && u.partnerId ? and(eq(users.type, "corporate_affiliate"), eq(users.partnerId, u.partnerId)) : undefined);

export async function team(db: Db, user: User) {
  const [members, changes] = await Promise.all([
    db.select({
      id: users.id, name: users.name, role: users.role, type: users.type, partnerId: users.partnerId, owner: users.owner, joinedAt: users.createdAt,
      // Masked, as in the audit log: the demo accounts are shared.
      email: sql<string>`regexp_replace(${users.email}, '^(.).*@', '\\1***@')`,
    }).from(users).where(visible(user)).orderBy(desc(users.owner), users.name),
    user.role !== "reviewer" ? [] : db.select({ id: memberChanges.id, actor: users.name, detail: memberChanges.detail, at: memberChanges.createdAt })
      .from(memberChanges).leftJoin(users, eq(users.id, memberChanges.actor)).orderBy(desc(memberChanges.id)).limit(20),
  ]);
  return { workspace: WORKSPACE, members, changes };
}

export const reviewers = (db: Db) => db.select({ id: users.id, name: users.name }).from(users).where(eq(users.role, "reviewer")).orderBy(users.name);

export interface MemberInput {
  kind: "reviewer" | MemberType;
  partnerId: string | null;
}

/** Applies from the person's next request. Work they already sent keeps the partner it was sent under. */
export async function setMember(db: Db, actor: User, id: string, { kind, partnerId }: MemberInput) {
  if (!actor.owner) throw new AppError(403, "Only the workspace owner can change roles.");
  if (kind === "corporate_affiliate" && !partnerId) throw new AppError(400, "Choose the company they work for.");
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(users).where(eq(users.id, id)).for("update");
    if (!m) throw new AppError(404, "Member not found.");
    if (m.owner) throw new AppError(400, "The owner’s role can’t be changed.");
    const next = {
      role: kind === "reviewer" ? ("reviewer" as const) : ("submitter" as const),
      type: kind === "reviewer" ? null : kind,
      partnerId: kind === "corporate_affiliate" ? partnerId : null,
    };
    if (next.role === m.role && next.type === m.type && next.partnerId === m.partnerId) return;
    await tx.update(users).set({ ...next, updatedAt: new Date() }).where(eq(users.id, id));
    const label = (x: Pick<User, "role" | "type"> & { partnerId?: string | null }) => [roleLabel(x), partnerName(x.partnerId ?? null)].filter(Boolean).join(", ");
    await tx.insert(memberChanges).values({ userId: id, actor: actor.id, detail: `${m.name}: ${label(m)} to ${label(next)}` });
    if (m.role === "reviewer" && next.role !== "reviewer") {
      // They can't open the queue any more, so their unfinished work goes back to it.
      const open = await tx.update(submissions).set({ assignee: null })
        .where(and(eq(submissions.assignee, id), inArray(submissions.status, ["in_review", "changes_requested"]))).returning();
      if (open.length) await tx.insert(events).values(open.map((s) => ({ submissionId: s.id, version: s.currentVersion, actor: actor.id, type: "assigned", detail: "unassigned" })));
    }
  });
}
