import { diffLines } from "diff";
import { and, desc, eq, inArray, ne, notInArray } from "drizzle-orm";
import { z } from "zod";
import { CHANNELS, PRODUCTS, type User } from "@/lib/domain";
import type { Policy } from "@/lib/rules";
import { quoteFound, sourceOf } from "@/lib/sources";
import { RETIRED } from "@/lib/starter";
import { aiEnabled, aiModel, complete } from "../ai";
import type { Db } from "../db";
import { lawReviews, laws, lawSuggestions, lessons, lawVersions, policies, submissions, user as users } from "../schema";
import { AppError, lockLibrary, savePolicy, type PolicyInput } from "../service";

/** Longer than a draft can take, so one still pending past this was cut off. */
const GIVE_UP = 5 * 60_000;
/** A change this recent is what the draft is about. After that, a draft looks at the law as a whole. */
const RECENT = 30 * 24 * 60 * 60_000;
const MAX_TEXT = 200_000;
const MAX_NEW = 3;

type Law = typeof laws.$inferSelect;
export type DraftStatus = "pending" | "done" | "failed";
export const draftStatus = (l: Pick<Law, "draftStatus" | "draftStartedAt">): DraftStatus | null =>
  l.draftStatus === "pending" && Date.now() - (l.draftStartedAt?.getTime() ?? 0) > GIVE_UP ? "failed" : l.draftStatus;

const output = z.object({
  suggestions: z.array(z.object({
    action: z.enum(["update", "keep", "new"]),
    policy_id: z.string().nullable(),
    reason: z.string(),
    policy: z.object({
      title: z.string(),
      requirement: z.string(),
      suggestion: z.string(),
      severity: z.enum(["high", "medium", "low"]),
      products: z.array(z.enum(PRODUCTS)),
      channels: z.array(z.enum(CHANNELS)),
      quotes: z.array(z.string()),
    }).nullable(),
  })),
});
export type RawSuggestion = z.infer<typeof output>["suggestions"][number];

const SYSTEM = `You help the compliance team at ClearPath Financial, a US consumer lender offering personal loans, credit cards, and mortgage prequalification, keep its marketing policies in line with the law. A compliance reviewer approves, edits or dismisses everything you suggest.

A policy is a short, practical rule in plain English that marketing copy is screened against. It rests on passages quoted from the law. You get one law, the policies that rest on it, and the titles of the other policies. If the law just changed, "changes" shows what was removed and added, with some unchanged lines around it. Otherwise "law_text" is the whole law.

Suggest:
- "update" when a policy in "policies" no longer matches the law: what it requires is now wrong or incomplete, or the passage it quotes is gone. Change only what the law calls for and keep the rest of the wording.
- "keep" when the law changed but a policy still fits as written and the passages it quotes are still there. Leave "policy" null. Give one of "update" or "keep" for every policy in "policies" when the law just changed.
- "new" when the law sets a duty for marketing copy that no existing policy covers, including the ones in "other_policies". The duty must apply to an advertiser of these products and be something a reader could check in an ad. Suggest at most ${MAX_NEW}, and none if nothing is missing.

For each suggestion:
- policy_id: the policy it is about, or null for "new"
- reason: one or two plain sentences on what in the law calls for this
- policy.title: names the problem a reviewer would see, under 120 characters
- policy.requirement: the standard, in two or three plain sentences. Don't go further than the law does.
- policy.suggestion: wording a marketer can use instead
- policy.products and policy.channels: only the ones the law reaches. Empty means all.
- policy.quotes: the passages of this law it rests on, copied character for character from the current text, at least 20 characters each. Never quote removed text.

Reviewers' time is limited, so an empty list is a good answer when nothing needs to change.`;

export const tidy = (s: string, max: number) => (s.trim() && s.trim().length <= max ? s.trim() : null);

/** Turns model output into suggestions. Anything it can't back with the official text is dropped, and the policy stays flagged for a person. */
export function toSuggestions(raw: RawSuggestion[], law: Pick<Law, "id" | "text">, resting: (Policy & { lawChanged: string[] })[]) {
  const out: { kind: "update" | "keep" | "new"; policyId: string | null; policyVersion: number | null; proposed: PolicyInput | null; reason: string }[] = [];
  for (const r of raw) {
    const reason = r.reason.trim().slice(0, 450);
    if (!reason) continue;
    const old = resting.find((p) => p.id === r.policy_id);
    if (r.action !== "new" && (!old || out.some((o) => o.policyId === old.id))) continue;
    if (r.action === "keep") {
      // Only means something while the policy is flagged, and never true when a passage it quotes is gone.
      const intact = old!.basis.every((b) => b.sourceId !== law.id || quoteFound(law.text, b.quote));
      if (old!.lawChanged.includes(law.id) && intact) out.push({ kind: "keep", policyId: old!.id, policyVersion: old!.version, proposed: null, reason });
      continue;
    }
    if (!r.policy) continue;
    const [title, requirement, suggestion] = [tidy(r.policy.title, 120), tidy(r.policy.requirement, 2000), tidy(r.policy.suggestion, 1000)];
    const quotes = [...new Set(r.policy.quotes.map((q) => q.trim()))].filter((q) => q.length >= 20 && q.length <= 2000 && quoteFound(law.text, q));
    if (!title || !requirement || !suggestion || !quotes.length) continue;
    const passages = quotes.map((quote) => ({ sourceId: law.id, quote }));
    if (r.action === "update") {
      const { status, source, severity, citation, products, channels, check, phrases, basis } = old!;
      const next = [...basis.filter((b) => b.sourceId !== law.id), ...passages].slice(0, 8);
      if (title === old!.title && requirement === old!.requirement && suggestion === old!.suggestion && JSON.stringify(next) === JSON.stringify(basis)) continue;
      // Severity, scope and how it's checked are the team's calls, so an update leaves them alone.
      out.push({ kind: "update", policyId: old!.id, policyVersion: old!.version, reason, proposed: { status, source, severity, citation, products, channels, check, phrases, title, requirement, suggestion, basis: next } });
    } else if (out.filter((o) => o.kind === "new").length < MAX_NEW) {
      const { severity, products, channels } = r.policy;
      out.push({
        kind: "new", policyId: null, policyVersion: null, reason,
        proposed: { status: "active", source: "regulation", severity, title, requirement, suggestion, citation: sourceOf(law.id)!.citation, products, channels, check: "judgement", phrases: [], basis: passages.slice(0, 8) },
      });
    }
  }
  return out;
}

/** The changed lines with a little around them, since some laws run to dozens of pages. */
export function changesIn(before: string, after: string) {
  const context = 2;
  return diffLines(before, after).map((p, i, all) => {
    if (p.added || p.removed) return { [p.added ? "added" : "removed"]: p.value };
    const lines = p.value.split("\n").filter(Boolean);
    const keep = [...(i > 0 ? lines.slice(0, context) : []), ...(i < all.length - 1 ? lines.slice(-context) : [])];
    return { unchanged: (lines.length <= keep.length ? lines : keep).join("\n") };
  });
}

/** Claims the draft, so a double click can't pay for it twice. */
export async function startDraft(db: Db, lawId: string) {
  if (!aiEnabled()) throw new AppError(400, "AI is off. Set OPENROUTER_API_KEY to turn it on.");
  await db.transaction(async (tx) => {
    const [law] = await tx.select().from(laws).where(eq(laws.id, lawId)).for("update");
    if (!law || !sourceOf(lawId)) throw new AppError(404, "Law not found.");
    if (draftStatus(law) === "pending") throw new AppError(409, "Suggestions for this law are already being drafted.");
    await tx.update(laws).set({ draftStatus: "pending", draftStartedAt: new Date() }).where(eq(laws.id, lawId));
  });
}

/** Asks the AI what one law means for the library, and saves its answer for a reviewer. It never changes a policy. */
export async function draft(db: Db, lawId: string) {
  try {
    const [law] = await db.select().from(laws).where(eq(laws.id, lawId));
    const [versions, library] = await Promise.all([
      db.select().from(lawVersions).where(eq(lawVersions.lawId, lawId)).orderBy(desc(lawVersions.id)).limit(2),
      db.select().from(policies).where(notInArray(policies.id, RETIRED)).orderBy(policies.id),
    ]);
    const resting = library.filter((p) => p.basis.some((b) => b.sourceId === lawId));
    const changed = versions[1] && law.changedAt && Date.now() - law.changedAt.getTime() < RECENT;
    const content = JSON.stringify({
      law: sourceOf(lawId)!.citation,
      ...(changed ? { changes: changesIn(versions[1].text, law.text) } : { law_text: law.text }),
      policies: resting.map((p) => ({
        id: p.id, title: p.title, requirement: p.requirement, suggestion: p.suggestion,
        quotes: p.basis.filter((b) => b.sourceId === lawId).map((b) => ({ quote: b.quote, still_in_law: quoteFound(law.text, b.quote) })),
      })),
      other_policies: library.filter((p) => !resting.includes(p)).map((p) => p.title),
    });
    if (content.length > MAX_TEXT) throw new Error(`${lawId} is too long to draft from`);
    const raw = output.parse(await complete(aiModel(), z.toJSONSchema(output), [{ role: "system", content: SYSTEM }, { role: "user", content }]));
    const found = toSuggestions(raw.suggestions, law, resting);
    await db.transaction(async (tx) => {
      await lockLibrary(tx);
      const [now] = await tx.select().from(laws).where(eq(laws.id, lawId));
      // The law moved again, or a newer draft took over, while this ran.
      if (now.text !== law.text || now.draftStartedAt?.getTime() !== law.draftStartedAt?.getTime()) return;
      await tx.update(lawSuggestions).set({ status: "replaced", resolvedAt: new Date() }).where(and(eq(lawSuggestions.lawId, lawId), eq(lawSuggestions.status, "open")));
      if (found.length) await tx.insert(lawSuggestions).values(found.map((f) => ({ ...f, lawId })));
      await tx.update(laws).set({ draftStatus: "done" }).where(eq(laws.id, lawId));
    });
  } catch (e) {
    console.error(`Drafting suggestions for ${lawId} failed`, e);
    await db.update(laws).set({ draftStatus: "failed" }).where(eq(laws.id, lawId));
  }
}

export async function draftAll(db: Db, lawIds: string[]) {
  const queue = [...lawIds];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) await draft(db, id);
  }));
}

/** Where a suggestion came from, in a few words. */
const from = (s: { lawId: string | null; submissionId: number | null }) => (s.lawId ? sourceOf(s.lawId)?.citation ?? s.lawId : `Submission #${s.submissionId}`);

export async function listSuggestions(db: Db) {
  const [open, decided, states, learning] = await Promise.all([
    db.select({ s: lawSuggestions, policy: policies, submission: submissions.title }).from(lawSuggestions).leftJoin(policies, eq(policies.id, lawSuggestions.policyId)).leftJoin(submissions, eq(submissions.id, lawSuggestions.submissionId))
      .where(eq(lawSuggestions.status, "open")).orderBy(desc(lawSuggestions.id)),
    db.select({ s: lawSuggestions, title: policies.title, actorName: users.name }).from(lawSuggestions)
      .leftJoin(policies, eq(policies.id, lawSuggestions.policyId)).leftJoin(users, eq(users.id, lawSuggestions.resolvedBy))
      .where(inArray(lawSuggestions.status, ["approved", "dismissed"])).orderBy(desc(lawSuggestions.resolvedAt)).limit(10),
    db.select({ id: laws.id, draftStatus: laws.draftStatus, draftStartedAt: laws.draftStartedAt }).from(laws).where(ne(laws.draftStatus, "done")),
    db.select().from(lessons).where(ne(lessons.draftStatus, "done")),
  ]);
  const drafting = [
    ...states.map((l) => ({ id: l.id, citation: sourceOf(l.id)?.citation ?? l.id, href: `/library/laws/${l.id}`, status: draftStatus(l) })),
    ...learning.map((l) => ({ id: `submission-${l.submissionId}`, citation: `submission #${l.submissionId}`, href: `/submissions/${l.submissionId}`, status: draftStatus(l) })),
  ];
  return {
    aiEnabled: aiEnabled(),
    open: open.map(({ s, policy, submission }) => ({
      ...s, submission, citation: from(s),
      current: policy && { title: policy.title, requirement: policy.requirement, suggestion: policy.suggestion, basis: policy.basis },
      /** Someone edited the policy after this was drafted, so approving it could undo their work. */
      outdated: !!policy && policy.version !== s.policyVersion,
    })),
    decided: decided.map(({ s, title, actorName }) => ({
      id: s.id, kind: s.kind, status: s.status, policyId: s.policyId, title: title ?? s.proposed?.title ?? "", note: s.note, resolvedAt: s.resolvedAt, actorName, citation: from(s),
    })),
    drafting: drafting.filter((d) => d.status === "pending"),
    failed: drafting.filter((d) => d.status === "failed"),
  };
}

export type Wording = Pick<Policy, "title" | "requirement" | "suggestion" | "severity">;

async function claim(tx: Db, id: number) {
  await lockLibrary(tx);
  const [s] = await tx.select().from(lawSuggestions).where(eq(lawSuggestions.id, id)).for("update");
  if (!s) throw new AppError(404, "Suggestion not found.");
  if (s.status !== "open") throw new AppError(409, "This suggestion has already been dealt with. Refresh to see the latest.");
  return s;
}

/** The reviewer's approval is what changes the library. It's saved under their name, like any edit they make. */
export async function approveSuggestion(db: Db, user: User, id: number, wording: Wording | null) {
  return db.transaction(async (tx) => {
    const s = await claim(tx, id);
    let policyId = s.policyId;
    let version = s.policyVersion ?? 0;
    let versionIds: number[] = [];
    if (s.policyId) {
      const p = await tx.query.policies.findFirst({ where: eq(policies.id, s.policyId) });
      if (p?.version !== s.policyVersion) throw new AppError(409, "This policy was edited after the suggestion was drafted. Draft it again.");
    }
    if (s.proposed) {
      const note = `${s.kind === "new" ? "Suggested by AI from" : "Update suggested by AI after a review of"} ${from(s)}${wording ? ", edited by the reviewer" : ""}. ${s.reason}`.slice(0, 600);
      ({ id: policyId, version, versionIds } = await savePolicy(tx, user, s.policyId, { ...s.proposed, ...wording }, version, note));
    }
    const p = (await tx.query.policies.findFirst({ where: eq(policies.id, policyId!) }))!;
    if (s.lawId && p.lawChanged.includes(s.lawId)) {
      await tx.update(policies).set({ lawChanged: p.lawChanged.filter((l) => l !== s.lawId) }).where(eq(policies.id, p.id));
      await tx.insert(lawReviews).values({ policyId: p.id, lawIds: [s.lawId], policyVersion: version, actor: user.id, note: `${s.kind === "keep" ? "Still fits" : "Updated"}. ${s.reason}` });
    }
    await tx.update(lawSuggestions).set({ status: "approved", policyId, resolvedBy: user.id, resolvedAt: new Date() }).where(eq(lawSuggestions.id, id));
    return { policyId: policyId!, versionIds };
  });
}

/** A policy whose law changed stays flagged, so turning down the wording doesn't skip the check. */
export async function dismissSuggestion(db: Db, user: User, id: number, note: string) {
  await db.transaction(async (tx) => {
    await claim(tx, id);
    await tx.update(lawSuggestions).set({ status: "dismissed", note, resolvedBy: user.id, resolvedAt: new Date() }).where(eq(lawSuggestions.id, id));
  });
}
