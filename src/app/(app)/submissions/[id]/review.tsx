"use client";
import Link from "next/link";
import { useState } from "react";
import { api, useApi, useUser, type Detail, type Finding, type Lesson, type ListItem, type Reviewers } from "@/components/client";
import { Diff, MarkedCopy } from "@/components/copy";
import { PosterDrop, PosterPanel } from "@/components/poster";
import { Preflight } from "@/components/preflight";
import { Breadcrumb, Due, ErrorNote, Loading, PriorityChip, SeverityChip, StatusChip, dateTime } from "@/components/ui";
import { LABELS, partnerName } from "@/lib/domain";
import { modelName } from "@/lib/models";
import { approvalBlocker } from "@/lib/risk";

const EVENT: Record<string, string> = {
  submitted: "submitted", resubmitted: "resubmitted", approved: "approved", rejected: "rejected",
  changes_requested: "requested changes", confirmed_finding: "confirmed a finding", dismissed_finding: "dismissed a finding",
  reopened_finding: "reopened a finding", assigned: "assigned this to", comment: "commented", removed: "removed this from the queue",
  live_check: "checked the live copy", approval_revoked: "revoked approval",
  rescreened: "changed a policy, so this was screened again",
};

export function Review({ id }: { id: string }) {
  const user = useUser();
  const { data: s, error, mutate } = useApi<Detail>(`/submissions/${id}`, {
    refreshInterval: (d) => (d?.versions.at(-1)?.aiStatus === "pending" ? 3000 : 0),
  });
  const { data: people = [] } = useApi<Reviewers>(user.role === "reviewer" ? "/reviewers" : null);
  const [shown, setShown] = useState<number | null>(null);
  const [compare, setCompare] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  if (!s) return <Loading error={error} />;

  const current = s.versions.at(-1)!;
  const version = s.versions.find((v) => v.number === shown) ?? current;
  const previous = s.versions.find((v) => v.number === version.number - 1);
  const reviewer = user.role === "reviewer";
  const canJudge = reviewer && s.status === "in_review" && version === current;

  async function act(path: string, body: unknown) {
    setBusy(true);
    setProblem("");
    try {
      await api(path, body);
      return true;
    } catch (e) {
      setProblem((e as Error).message);
      return false;
    } finally {
      await mutate();
      setBusy(false);
    }
  }
  const pick = (fid: number) => {
    setActive(fid);
    document.getElementById(`finding-${fid}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <>
      <Breadcrumb parent={reviewer ? "Queue" : "My submissions"} href="/submissions" current={s.title} />
      <div className="mt-6 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-xl">{s.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {LABELS[s.product]}, {LABELS[s.channel]}{s.partnerId && `, ${partnerName(s.partnerId)}`}. Submitted by {s.submitterName}.
            {s.assetUrl && <> <a href={s.assetUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand underline">Open creative</a> (not screened, so check it yourself)</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusChip value={s.status} />
          {s.status === "in_review" && <>{reviewer && <><span className="text-muted">Priority <PriorityChip value={s.lane} /></span><span className="text-muted">Risk <b className="text-ink tabular-nums">{s.riskScore}</b></span></>}<span className="text-muted">Due <Due iso={s.dueAt} /></span></>}
          {reviewer && s.status === "in_review" && (
            <select className="rounded-md border border-line bg-control px-2 py-1.5" aria-label="Reviewer" value={s.assignee ?? ""} disabled={busy}
              onChange={(e) => act(`/submissions/${s.id}/assign`, { assignee: e.target.value || null })}>
              <option value="">Unassigned</option>
              {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
        </div>
      </div>
      {problem && <div className="mb-4"><ErrorNote>{problem}</ErrorNote></div>}

      <div className="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <section className="panel">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 text-sm">
              <h2 className="mr-auto font-semibold">Copy</h2>
              {s.versions.length > 1 && s.versions.map((v) => (
                <button key={v.id} className="btn px-2! py-1! text-xs! aria-pressed:bg-emphasis" aria-pressed={v === version}
                  onClick={() => { setShown(v.number); setActive(null); }}>Version {v.number}</button>
              ))}
              {previous && <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" className="accent-brand" checked={compare} onChange={(e) => setCompare(e.target.checked)} />Show changes</label>}
            </div>
            <div className="p-5">
              {compare && previous ? <Diff before={previous.body} after={version.body} />
                : <MarkedCopy body={version.body} items={version.findings.filter((f) => f.status !== "dismissed")} active={active} onPick={(f) => pick(f as number)} />}
            </div>
          </section>
          {version.poster && <PosterPanel key={version.poster.id} poster={version.poster} body={version.body} />}
          <section className="panel">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h2 className="text-sm font-semibold">Findings <span className="font-normal text-muted tabular-nums">{version.findings.length}</span></h2>
              <AiNote status={version.aiStatus} model={reviewer ? version.aiModel : null} retry={canJudge && s.aiEnabled ? () => act(`/submissions/${s.id}/ai`, {}) : undefined} />
            </div>
            {!version.findings.length && <p className="p-4 text-sm text-muted">Automated checks found nothing.{canJudge && " Read the copy before deciding."}</p>}
            <ul className="divide-y divide-line">
              {version.findings.map((f) => (
                <FindingRow key={f.id} f={f} active={active === f.id} busy={busy} canJudge={canJudge} onPick={() => setActive(f.id)}
                  resolve={(status, reason) => act(`/findings/${f.id}`, { status, reason })} />
              ))}
            </ul>
          </section>
          {canJudge && current.aiStatus !== "done" && current.aiStatus !== "pending" && s.judgement.length > 0 && (
            <section className="panel p-4">
              <h2 className="text-sm font-semibold">Check these yourself</h2>
              <p className="mt-1 text-sm text-muted">These {s.judgement.length} policies need judgement, and AI hasn’t screened this copy.</p>
              <ul className="mt-3 divide-y divide-line">
                {s.judgement.map((p) => (
                  <li key={p.id} className="py-2.5 text-sm last:pb-0">
                    <details>
                      <summary className="cursor-pointer font-medium">{p.title}</summary>
                      <p className="mt-1.5 text-muted">{p.requirement}</p>
                      <Link href={`/library/${p.id}`} className="mt-1.5 inline-block text-xs text-muted underline">See policy</Link>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {canJudge && <Decide key={current.id} s={s} busy={busy} act={act} />}
          {!reviewer && s.status === "changes_requested" && <Revise key={current.id} s={s} body={current.body} onDone={() => { setShown(null); return mutate(); }} />}
          {reviewer && s.status === "approved" && s.currentVersion > 1 && <Learned id={s.id} />}
          {reviewer && s.status !== "in_review" && <NextDue id={s.id} />}
          {user.owner && (s.status === "in_review" || s.status === "changes_requested") && <Remove busy={busy} remove={() => act(`/submissions/${s.id}/remove`, {})} />}
        </div>
        {/* After the copy in the source, so on a phone the copy comes first. */}
        <Timeline s={s} busy={busy} comment={(text) => act(`/submissions/${s.id}/comments`, { text })} />
      </div>
    </>
  );
}

function Remove({ busy, remove }: { busy: boolean; remove: () => Promise<boolean> }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="btn btn-danger" onClick={() => setAsking(true)}>Remove from queue</button>;
  return (
    <div className="panel flex flex-wrap items-center gap-3 p-4 text-sm">
      <p className="mr-auto">Remove this without a decision? It can’t be put back. The audit log keeps its record.</p>
      <button autoFocus className="btn" disabled={busy} onClick={() => setAsking(false)}>Keep</button>
      <button className="btn btn-danger" disabled={busy} onClick={remove}>Remove</button>
    </div>
  );
}

function AiNote({ status, model, retry }: { status: string; model: string | null; retry?: () => void }) {
  const text = { pending: "AI screening…", done: `Library checks and ${model ? modelName(model) : "AI"}`, failed: "AI failed, wording checks only", skipped: "Wording checks only" }[status];
  return (
    <span className="text-xs text-muted">{text}{(status === "failed" || status === "skipped") && retry && <button className="ml-2 cursor-pointer text-brand underline" onClick={retry}>Run AI</button>}</span>
  );
}

function FindingRow({ f, active, busy, canJudge, onPick, resolve }: {
  f: Finding; active: boolean; busy: boolean; canJudge: boolean; onPick: () => void;
  resolve: (s: "open" | "accepted" | "dismissed", reason: string) => Promise<boolean>;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const done = f.status !== "open";
  return (
    <li id={`finding-${f.id}`} onClick={onPick} className={`p-4 text-sm ${active ? "bg-canvas" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className={`font-medium ${f.status === "dismissed" ? "text-muted line-through" : ""}`}>{f.title}</h3>
        <SeverityChip value={f.severity} />
      </div>
      {f.quote && <p className="mt-1 break-words text-muted">“{f.quote}”</p>}
      {f.status !== "dismissed" && (
        <>
          <p className="mt-2">{f.rationale}</p>
          <p className="mt-2 rounded-md bg-brand-soft px-3 py-2">{f.suggestion}</p>
          <p className="mt-2 text-xs text-muted">{f.citation}{f.source === "ai" && (f.ruleId === "ai" ? ". Found by AI, so verify the citation." : ". Found by AI.")}
            {f.ruleId !== "ai" && <> <Link href={`/library/${f.ruleId}`} className="underline hover:text-ink">See policy</Link></>}</p>
        </>
      )}
      {done && <p className="mt-2 text-xs font-medium">{f.status === "accepted" ? "Confirmed: needs a fix" : `Dismissed${f.resolution ? `: ${f.resolution}` : ""}`}</p>}
      {canJudge && (reason !== null ? (
        <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await resolve("dismissed", reason)) setReason(null); }}>
          <input autoFocus className="field py-1.5!" placeholder={f.severity === "high" ? "Reason (required)" : "Reason (optional)"} aria-label="Reason for dismissing" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className="btn" disabled={busy || (f.severity === "high" && !reason.trim())}>Dismiss</button>
        </form>
      ) : (
        <div className="mt-3 flex gap-2">
          {done ? <button className="btn" disabled={busy} onClick={() => resolve("open", "")}>Undo</button> : (
            <><button className="btn" disabled={busy} onClick={() => resolve("accepted", "")}>Confirm</button><button className="btn" disabled={busy} onClick={() => setReason("")}>Dismiss</button></>
          )}
        </div>
      ))}
    </li>
  );
}

function Decide({ s, busy, act }: { s: Detail; busy: boolean; act: (path: string, body: unknown) => Promise<boolean> }) {
  const [note, setNote] = useState("");
  const v = s.versions.at(-1)!;
  const accepted = v.findings.filter((f) => f.status === "accepted");
  const blocker = v.aiStatus === "pending" ? "AI screening is still running." : approvalBlocker(v.findings);
  const decide = (decision: string) => act(`/submissions/${s.id}/decision`, { version: v.number, decision, note });
  // Turns confirmed findings into the message a reviewer used to write by hand.
  const draft = () => setNote(accepted.map((f, i) => `${i + 1}. ${f.title}${f.quote ? ` ("${f.quote}")` : ""}. Suggested: ${f.suggestion}`).join("\n"));
  return (
    <section className="panel p-4">
      <div className="mb-2 flex items-center justify-between">
        <label htmlFor="note" className="text-sm font-semibold">Decision</label>
        {accepted.length > 0 && <button className="cursor-pointer text-xs text-brand underline" onClick={draft}>Draft note from {accepted.length} confirmed</button>}
      </div>
      <textarea id="note" className="field min-h-20" maxLength={4000} placeholder="Note to the submitter" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={busy || !!blocker} onClick={() => decide("approved")}>Approve</button>
        <button className="btn" disabled={busy || (!accepted.length && !note.trim())} onClick={() => decide("changes_requested")}>Request changes</button>
        <button className="btn btn-danger ml-auto" disabled={busy || (!accepted.length && !note.trim())} onClick={() => decide("rejected")}>Reject</button>
      </div>
      {blocker && <p className="mt-2 text-xs text-muted">{blocker}</p>}
    </section>
  );
}

function Revise({ s, body, onDone }: { s: Detail; body: string; onDone: () => Promise<unknown> }) {
  const [text, setText] = useState(body);
  const [posterId, setPosterId] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/submissions/${s.id}/versions`, { body: text, expectedVersion: s.currentVersion, posterId });
      await onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="panel p-5">
        <label htmlFor="revise" className="mb-2 block text-sm font-semibold">Revise and resubmit</label>
        <textarea id="revise" className="field min-h-56 leading-6" required maxLength={20000} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="mt-4"><PosterDrop onPoster={setPosterId} onBusy={setReading} setBody={setText} /></div>
        <div className="mt-3 space-y-3"><ErrorNote>{error}</ErrorNote><button className="btn btn-primary" disabled={busy || reading || text.trim() === body.trim()}>{reading ? "Reading the poster…" : busy ? "Submitting…" : `Submit version ${s.currentVersion + 1}`}</button></div>
      </div>
      <Preflight input={{ body: text, product: s.product, channel: s.channel, partnerId: s.partnerId }} />
    </form>
  );
}

/** What this review taught the library. Only for work that was sent back in writing before it was approved. */
function Learned({ id }: { id: number }) {
  const { data, mutate } = useApi<Lesson>(`/submissions/${id}/lesson`, { refreshInterval: (d) => (d?.status === "pending" ? 3000 : 0) });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data?.eligible || (!data.aiEnabled && !data.suggestions.length)) return null;
  const check = async () => {
    setBusy(true);
    setError("");
    await api(`/submissions/${id}/lesson`, {}).catch((e: Error) => setError(e.message));
    await mutate();
    setBusy(false);
  };
  const again = (label: string) => <button className="btn mt-3" disabled={busy} onClick={check}>{label}</button>;
  return (
    <section className="panel p-4 text-sm" aria-live="polite">
      <h2 className="font-semibold">Self-healing</h2>
      {data.suggestions.length ? (
        <>
          <p className="mt-1 text-muted">You asked for something no policy covers. With a new one, screening can catch it next time.</p>
          <ul className="mt-3 space-y-2">
            {data.suggestions.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="mr-auto font-medium">{x.title}</span>
                {x.status === "open" ? <Link className="btn btn-primary" href="/library/suggestions">Review the suggestion</Link>
                  : x.status === "approved" && x.policyId ? <Link className="text-muted underline" href={`/library/${x.policyId}`}>Added to the library</Link>
                  : <span className="text-muted">Dismissed</span>}
              </li>
            ))}
          </ul>
        </>
      ) : data.status === "pending" ? <p className="mt-1 text-muted motion-safe:animate-pulse">Checking your feedback for anything the policies don’t cover…</p>
      : data.status === "done" ? <p className="mt-1 text-muted">No new policy needed. The library already covers what came up in this review.</p>
      : data.status === "failed" ? <><p className="mt-1 text-muted">AI couldn’t check this review for missing policies.</p>{again("Try again")}</>
      : <><p className="mt-1 text-muted">AI can check whether this review asked for something no policy covers.</p>{again("Check for a missing policy")}</>}
      <ErrorNote>{error}</ErrorNote>
    </section>
  );
}

function NextDue({ id }: { id: number }) {
  const next = useApi<ListItem[]>("/submissions").data?.find((i) => i.status === "in_review" && i.id !== id);
  if (!next) return null;
  return (
    <div className="panel flex items-center justify-between gap-3 px-4 py-3 text-sm">
      <span>Next due: <b className="font-medium">{next.title}</b></span>
      <Link className="btn btn-primary" href={`/submissions/${next.id}`}>Review next</Link>
    </div>
  );
}

/** Decisions stand out. Everything else is a neutral dot. */
const DOT: Record<string, string> = { approved: "bg-ok", rejected: "bg-high", approval_revoked: "bg-high", changes_requested: "bg-medium" };

function Timeline({ s, busy, comment }: { s: Detail; busy: boolean; comment: (t: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  return (
    <aside aria-labelledby="timeline" className="min-w-0 lg:sticky lg:top-4 lg:order-first lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:pr-2">
      <h2 id="timeline" className="mb-4 text-sm font-semibold">Timeline</h2>
      <ol className="text-sm">
        {s.events.map((e, i) => (
          <li key={e.id} className="relative pb-5 pl-6">
            {i < s.events.length - 1 && <span aria-hidden className="absolute top-3 -bottom-1.5 left-[5px] w-px bg-line-strong" />}
            <span aria-hidden className={`absolute top-1.5 left-0.5 size-2 rounded-full ${DOT[e.type] ?? "bg-muted"}`} />
            <p className="break-words"><span className="font-medium">{e.actorName ?? e.actor}</span> {EVENT[e.type] ?? e.type}{e.type === "assigned" && ` ${e.detail}`}</p>
            <p className="mt-0.5 text-xs text-muted">
              <time dateTime={e.createdAt}>{dateTime(e.createdAt)}</time>{e.type !== "assigned" && `, version ${e.version}`}
            </p>
            {e.detail && e.type !== "assigned" && <p className="mt-1.5 break-words whitespace-pre-wrap text-muted">{e.detail}</p>}
          </li>
        ))}
      </ol>
      <form className="space-y-2 p-0.5" onSubmit={async (e) => { e.preventDefault(); if (await comment(text)) setText(""); }}>
        <textarea className="field min-h-16" placeholder="Add a comment" aria-label="Comment" required maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" disabled={busy || !text.trim()}>Post</button>
      </form>
    </aside>
  );
}
