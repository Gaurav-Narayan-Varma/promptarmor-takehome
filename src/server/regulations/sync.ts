import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { User } from "@/lib/domain";
import { SOURCES, WATCHED_PARTS, normalise, quoteFound, sourceOf } from "@/lib/sources";
import type { Db } from "../db";
import { lawNotices, lawReviews, laws, lawSuggestions, lawSyncs, lawVersions, policies, user as users } from "../schema";
import { AppError, lockLibrary } from "../service";
import { aiEnabled } from "../ai";
import { fetchAll, fetchNotices } from "./fetch";
import { draftAll } from "./suggest";

const MINUTE = 60_000;
/** Longer than the server lets a sync run, so an unfinished one past this was cut off. */
const GIVE_UP = 10 * MINUTE;
/** These are public services. Nothing changes minute to minute, so don't let a button hammer them. */
const COOLDOWN = 10 * MINUTE;
const NOTICE_DAYS = 180;
const SYNC_LOCK = 727403;

type Sync = typeof lawSyncs.$inferSelect;
const running = (s: Sync | undefined) => !!s && !s.finishedAt && Date.now() - s.startedAt.getTime() < GIVE_UP;

/** Claims the sync, so two can't run at once. */
export async function startSync(db: Db, trigger: Sync["trigger"], actor: string) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SYNC_LOCK})`);
    const last = await tx.query.lawSyncs.findFirst({ orderBy: desc(lawSyncs.id) });
    if (running(last)) throw new AppError(409, "A check is already running.");
    // One that failed outright may be retried straight away.
    const wait = last?.finishedAt && !last.error ? COOLDOWN - (Date.now() - last.finishedAt.getTime()) : 0;
    if (trigger === "manual" && wait > 0) throw new AppError(409, `Everything was checked a moment ago. Try again in ${Math.ceil(wait / MINUTE)} min.`);
    await tx.update(lawSyncs).set({ finishedAt: new Date(), error: "Cut off before it finished" }).where(isNull(lawSyncs.finishedAt));
    const [run] = await tx.insert(lawSyncs).values({ trigger, actor, startedAt: new Date() }).returning();
    return run.id;
  });
}

/** Fetches every law and records what changed. It flags policies for a person to check and has the AI suggest what to do, but never rewrites one. */
export async function runSync(db: Db, id: number) {
  const toDraft: string[] = [];
  try {
    const since = new Date(Date.now() - NOTICE_DAYS * 24 * 60 * MINUTE).toISOString().slice(0, 10);
    const [outcomes, notices] = await Promise.all([
      fetchAll(SOURCES),
      fetchNotices(WATCHED_PARTS, since).catch((e) => { console.error("Federal Register check failed", e); return null; }),
    ]);
    await db.transaction(async (tx) => {
      await lockLibrary(tx); // saving a policy reads the same text
      const now = new Date();
      const held = new Map((await tx.select().from(laws)).map((l) => [l.id, l]));
      const changed = new Set<string>();
      for (const o of outcomes) {
        const lawId = o.source.id;
        const old = held.get(lawId);
        if ("error" in o) {
          if (old) await tx.update(laws).set({ error: o.error }).where(eq(laws.id, lawId));
          continue;
        }
        const next = { ...o.ok, checkedAt: now, error: null };
        const differs = !old || normalise(old.text) !== normalise(o.ok.text);
        if (!old) await tx.insert(laws).values({ id: lawId, ...next });
        else await tx.update(laws).set({ ...next, ...(differs && { changedAt: now }) }).where(eq(laws.id, lawId));
        if (differs) await tx.insert(lawVersions).values({ lawId, text: o.ok.text, amendedOn: o.ok.amendedOn, fetchedAt: now });
        if (old && differs) changed.add(lawId);
      }
      if (aiEnabled() && changed.size) {
        await tx.update(laws).set({ draftStatus: "pending", draftStartedAt: now }).where(inArray(laws.id, [...changed]));
        toDraft.push(...changed);
      }
      for (const p of await tx.select().from(policies)) {
        const lawChanged = [...new Set([...p.lawChanged, ...p.basis.map((b) => b.sourceId).filter((s) => changed.has(s))])];
        if (lawChanged.length > p.lawChanged.length) await tx.update(policies).set({ lawChanged }).where(eq(policies.id, p.id));
      }
      if (notices) {
        await tx.delete(lawNotices);
        if (notices.length) await tx.insert(lawNotices).values(notices);
      }
      const failed = outcomes.filter((o) => "error" in o).length;
      await tx.update(lawSyncs)
        .set({ finishedAt: now, checked: outcomes.length - failed, changed: changed.size, failed, error: failed === outcomes.length ? "None of the publishers could be reached" : null })
        .where(eq(lawSyncs.id, id));
    });
  } catch (e) {
    console.error("Regulation sync failed", e);
    await db.update(lawSyncs).set({ finishedAt: new Date(), error: "Something went wrong. Nothing was changed." }).where(eq(lawSyncs.id, id));
    toDraft.length = 0;
  }
  // The check itself is finished and saved by now, so a slow AI can't hold it up.
  await draftAll(db, toDraft);
  return (await db.query.lawSyncs.findFirst({ where: eq(lawSyncs.id, id) }))!;
}

export async function listLaws(db: Db, user: User) {
  const reviewer = user.role === "reviewer";
  const [rows, used, notices, syncs] = await Promise.all([
    db.select().from(laws),
    db.select({ id: policies.id, status: policies.status, basis: policies.basis, lawChanged: policies.lawChanged }).from(policies),
    db.select().from(lawNotices).orderBy(desc(lawNotices.publishedOn)),
    db.select({ sync: lawSyncs, actorName: users.name }).from(lawSyncs).leftJoin(users, eq(users.id, lawSyncs.actor)).orderBy(desc(lawSyncs.id)).limit(5),
  ]);
  return {
    laws: SOURCES.map(({ id, law, citation, jurisdiction }) => {
      const l = rows.find((r) => r.id === id);
      return {
        id, law, citation, jurisdiction,
        amendedOn: l?.amendedOn ?? null, upcoming: l?.upcoming ?? null, checkedAt: l?.checkedAt ?? null, changedAt: l?.changedAt ?? null,
        error: l ? l.error : "Not fetched yet",
        policies: used.filter((p) => p.status === "active" && p.basis.some((b) => b.sourceId === id)).length,
      };
    }),
    toReview: reviewer ? used.filter((p) => p.lawChanged.length).length : 0,
    notices,
    syncs: syncs.map(({ sync, actorName }) => (reviewer ? { ...sync, actorName } : { ...sync, actor: "", actorName: null, error: null })),
    running: running(syncs[0]?.sync),
  };
}

export async function lawDetail(db: Db, user: User, id: string) {
  const reviewer = user.role === "reviewer";
  const source = sourceOf(id);
  const law = source && (await db.query.laws.findFirst({ where: eq(laws.id, id) }));
  if (!source || !law) throw new AppError(404, "Law not found.");
  const [versions, all] = await Promise.all([
    db.select().from(lawVersions).where(eq(lawVersions.lawId, id)).orderBy(desc(lawVersions.id)).limit(2),
    db.select().from(policies).orderBy(policies.title),
  ]);
  return {
    ...law, ...(!reviewer && { draftStatus: null, draftStartedAt: null }), law: source.law, citation: source.citation, jurisdiction: source.jurisdiction,
    /** The wording before the latest change, to compare with. */
    previous: versions[1] ? { text: versions[1].text, fetchedAt: versions[1].fetchedAt } : null,
    policies: all.filter((p) => reviewer || p.status === "active").flatMap((p) => {
      const quotes = p.basis.filter((b) => b.sourceId === id).map((b) => ({ quote: b.quote, found: quoteFound(law.text, b.quote) }));
      return quotes.length ? [{ id: p.id, title: p.title, status: p.status, flagged: reviewer && p.lawChanged.includes(id), quotes }] : [];
    }),
  };
}

/** A reviewer confirms the policy still fits the law as it now reads. */
export async function confirmPolicy(db: Db, user: User, id: string, version: number, lawIds: string[], note: string) {
  await db.transaction(async (tx) => {
    await lockLibrary(tx);
    const p = await tx.query.policies.findFirst({ where: eq(policies.id, id) });
    if (!p) throw new AppError(404, "Policy not found.");
    // Both can move while someone is reading, and they'd be vouching for something they haven't seen.
    if (p.version !== version || p.lawChanged.length !== lawIds.length || p.lawChanged.some((l) => !lawIds.includes(l)))
      throw new AppError(409, "This policy or its law changed since you opened it. Refresh to see the latest.");
    if (!p.lawChanged.length) throw new AppError(409, "Nothing needs checking on this policy.");
    await tx.insert(lawReviews).values({ policyId: id, lawIds: p.lawChanged, policyVersion: p.version, actor: user.id, note });
    await tx.update(policies).set({ lawChanged: [] }).where(eq(policies.id, id));
    // They've checked it themselves, so what the AI made of the same change is no longer needed.
    await tx.update(lawSuggestions).set({ status: "replaced", resolvedAt: new Date() })
      .where(and(eq(lawSuggestions.policyId, id), eq(lawSuggestions.status, "open"), inArray(lawSuggestions.lawId, p.lawChanged)));
  });
}
