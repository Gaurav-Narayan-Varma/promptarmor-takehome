"use client";
import Link from "next/link";
import { useState } from "react";
import { api, type Suggestions } from "@/components/client";
import { Diff } from "@/components/copy";
import { LibraryTabs, useSuggestions } from "@/components/library-tabs";
import { scopeText } from "@/components/policy";
import { ReviewerOnly } from "@/components/shell";
import { Chip, ErrorNote, Loading, PageHead, SeverityChip, dateTime } from "@/components/ui";
import type { Severity } from "@/lib/domain";

export default function Page() {
  return <ReviewerOnly><SuggestionsPage /></ReviewerOnly>;
}

type Item = Suggestions["open"][number];
const KIND: Record<Item["kind"], [string, string]> = {
  update: ["Update policy", "bg-medium-soft text-medium"],
  new: ["New policy", "bg-low-soft text-low"],
  keep: ["Still fits", "bg-ok-soft text-ok"],
};

function SuggestionsPage() {
  const { data, error, mutate } = useSuggestions();
  const [done, setDone] = useState("");
  if (!data) return <Loading error={error} />;
  const names = (xs: { citation: string }[]) => xs.map((x) => x.citation).join(", ");
  return (
    <>
      <PageHead title="Compliance library" sub="What AI suggests when a law changes, or when a review turns up something no policy covers. Nothing takes effect until you approve it." />
      <LibraryTabs />
      <div className="mb-4 space-y-2" role="status">
        {done && <p className="rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{done}</p>}
        {data.drafting.length > 0 && <p className="text-sm text-muted">Drafting suggestions for {names(data.drafting)}. This can take a minute.</p>}
        {data.failed.length > 0 && <p className="rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">Some suggestions couldn’t be drafted. Open {data.failed.map((f, i) => <span key={f.id}>{i > 0 && ", "}<Link href={f.href} className="underline">{f.citation}</Link></span>)} to try again.</p>}
        {!data.aiEnabled && <p className="rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">AI is off, so there are no new suggestions. Policies are still flagged when their law changes.</p>}
      </div>
      {!data.open.length ? (
        <p className="panel px-4 py-12 text-center text-sm text-muted">
          Nothing is waiting for you. Suggestions appear here when a law changes, or when you approve something you had to send back for a reason no policy covers. You can also ask for them from <Link href="/library/laws" className="underline">any law</Link>.
        </p>
      ) : <ul className="space-y-4">{data.open.map((s) => <Card key={s.id} s={s} onDone={async (text) => { setDone(text); await mutate(); }} />)}</ul>}
      {data.decided.length > 0 && (
        <section className="mt-8">
          <h2 className="font-semibold">Recent decisions</h2>
          <ul className="panel mt-3 divide-y divide-line">
            {data.decided.map((d) => (
              <li key={d.id} className="px-4 py-3 text-sm">
                {d.policyId ? <Link href={`/library/${d.policyId}`} className="font-medium hover:underline">{d.title}</Link> : <span className="font-medium">{d.title}</span>}
                <p className="mt-0.5 text-xs text-muted">{KIND[d.kind][0]}, {d.status} by {d.actorName ?? "a reviewer"}{d.resolvedAt && `, ${dateTime(d.resolvedAt)}`}. {d.citation}{d.note && `. “${d.note}”`}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const FIELDS = [["title", "Title"], ["requirement", "What it requires"], ["suggestion", "Suggested fix"]] as const;

function Card({ s, onDone }: { s: Item; onDone: (text: string) => Promise<void> }) {
  const p = s.proposed;
  const [mode, setMode] = useState<"read" | "edit" | "dismiss">("read");
  const [words, setWords] = useState(p && { title: p.title, requirement: p.requirement, suggestion: p.suggestion, severity: p.severity });
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const title = s.current?.title ?? p?.title ?? "";

  async function send(path: string, body: unknown, text: string) {
    setBusy(true);
    setError("");
    try {
      await api(path, body);
      await onDone(text);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const approve = () => send(`/suggestions/${s.id}/approve`, { wording: mode === "edit" ? words : null },
    s.kind === "new" ? `“${words!.title}” is now in the library.` : s.kind === "update" ? `“${title}” was updated.` : `“${title}” is marked as checked.`);
  const redraft = () => send(`/laws/${s.lawId}/suggest`, {}, `Drafting suggestions for ${s.citation} again.`);
  const quotes = p?.basis.filter((b) => b.sourceId === s.lawId) ?? [];

  return (
    <li className="panel p-5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Chip className={KIND[s.kind][1]}>{KIND[s.kind][0]}</Chip>
        <h2 className="font-semibold">{s.policyId ? <Link href={`/library/${s.policyId}`} className="hover:underline">{title}</Link> : title}</h2>
        <Link href={s.lawId ? `/library/laws/${s.lawId}` : `/submissions/${s.submissionId}`} title={s.submission ?? undefined} className="text-muted underline sm:ml-auto">{s.citation}</Link>
      </div>
      <p className="mt-2 max-w-3xl">{s.reason}</p>

      {p && words && (mode === "edit" ? (
        <div className="mt-4 max-w-3xl space-y-3">
          {FIELDS.map(([key, name]) => (
            <div key={key}><label className="mb-1 block font-medium" htmlFor={`${key}-${s.id}`}>{name}</label>
              {key === "title" ? <input id={`${key}-${s.id}`} className="field" maxLength={120} value={words[key]} onChange={(e) => setWords({ ...words, [key]: e.target.value })} />
                : <textarea id={`${key}-${s.id}`} className="field min-h-20 leading-6" maxLength={key === "requirement" ? 2000 : 1000} value={words[key]} onChange={(e) => setWords({ ...words, [key]: e.target.value })} />}</div>
          ))}
          <div><label className="mb-1 block font-medium" htmlFor={`severity-${s.id}`}>Severity</label>
            <select id={`severity-${s.id}`} className="field sm:w-auto" value={words.severity} onChange={(e) => setWords({ ...words, severity: e.target.value as Severity })}>
              <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
            </select></div>
        </div>
      ) : (
        <dl className="mt-4 max-w-3xl space-y-3">
          {FIELDS.filter(([key]) => (s.current ? s.current[key] !== p[key] : key !== "title")).map(([key, name]) => (
            <div key={key}><dt className="text-xs font-medium text-muted">{name}</dt><dd className="mt-0.5">{s.current ? <Diff before={s.current[key]} after={p[key]} /> : p[key]}</dd></div>
          ))}
          {s.kind === "new" && <div><dt className="text-xs font-medium text-muted">Applies to</dt><dd className="mt-1 flex items-center gap-2">{scopeText(p)} <SeverityChip value={p.severity} /></dd></div>}
          <div><dt className="text-xs font-medium text-muted">{s.evidence ? "What the reviewer wrote" : "Official text it would rest on"}</dt>
            {(s.evidence ? [s.evidence] : quotes.map((b) => b.quote)).map((q, i) => <dd key={i}><blockquote className="mt-1 border-l-2 border-line-strong pl-3 leading-6 whitespace-pre-line text-muted">{q}</blockquote></dd>)}</div>
        </dl>
      ))}

      <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>
      {s.outdated ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-muted">Someone edited this policy after the suggestion was drafted.</p>
          <button className="btn" disabled={busy} onClick={redraft}>Draft again</button>
        </div>
      ) : mode === "dismiss" ? (
        <form className="mt-3 flex max-w-3xl flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void send(`/suggestions/${s.id}/dismiss`, { note }, `Dismissed the suggestion for “${title}”.${s.policyId ? " If its law changed, the policy stays flagged until you check it." : ""}`); }}>
          <input autoFocus className="field flex-1" required maxLength={500} placeholder="Why it isn’t needed" aria-label="Reason for dismissing" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn" disabled={busy || !note.trim()}>Dismiss</button>
          <button type="button" className="btn" onClick={() => setMode("read")}>Cancel</button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" disabled={busy} onClick={approve}>{busy ? "Saving…" : s.kind === "keep" ? "Confirm it still fits" : mode === "edit" ? "Approve with edits" : "Approve"}</button>
          {p && <button className="btn" disabled={busy} onClick={() => setMode(mode === "edit" ? "read" : "edit")}>{mode === "edit" ? "Cancel edits" : "Edit"}</button>}
          <button className="btn" disabled={busy} onClick={() => setMode("dismiss")}>Dismiss</button>
          {p && <span className="text-muted">Open submissions it applies to will be screened again.</span>}
        </div>
      )}
    </li>
  );
}
