"use client";
import Link from "next/link";
import { useState } from "react";
import { api, useApi, useRuns, type EvalRunDetail, type PolicyList } from "@/components/client";
import { CaseItem, RunStatus, datasetName, scoreText } from "@/components/evals";
import { ReviewerOnly } from "@/components/shell";
import { Chip, ErrorNote, Loading, PageHead, dateTime } from "@/components/ui";
import { LABELS, PRODUCTS } from "@/lib/domain";
import { EVALS, type Verdict } from "@/lib/evals";
import { modelName } from "@/lib/models";

export function RunPage({ id }: { id: string }) {
  return <ReviewerOnly><Run id={id} /></ReviewerOnly>;
}

const VERDICT: Record<Verdict, [string, string]> = {
  caught: ["Caught", "bg-ok-soft text-ok"],
  other: ["Flagged for something else", "bg-medium-soft text-medium"],
  missed: ["Missed", "bg-high-soft text-high"],
  passed: ["Passed", "bg-ok-soft text-ok"],
  false_alarm: ["Wrongly flagged", "bg-high-soft text-high"],
};
const VIEWS = { all: "All", violations: "Violations", compliant: "Compliant ads", wrong: "Got wrong" };
type View = keyof typeof VIEWS;
const right = (v?: Verdict | null) => v === "caught" || v === "passed";

function Run({ id }: { id: string }) {
  const { data: run, error, mutate } = useApi<EvalRunDetail>(`/evals/runs/${id}`, { refreshInterval: (d) => (d?.status === "running" ? 2000 : 0) });
  const { data: library } = useApi<PolicyList>("/policies");
  const { data: all, mutate: refreshRuns } = useRuns();
  const [view, setView] = useState<View>("all");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  if (!run) return <Loading error={error} />;

  const byCase = new Map(run.results.map((r) => [r.caseId, r]));
  const rows = EVALS.filter((c) => run.caseIds.includes(c.id)).map((c) => ({ c, r: byCase.get(c.id) }));
  const scored = rows.filter(({ r }) => r?.verdict);
  const share = (rs: typeof rows) => scoreText(rs.filter(({ r }) => right(r?.verdict)).length, rs.length);
  const shown = rows.filter(({ c, r }) => view === "all" || (view === "wrong" ? r?.verdict && !right(r.verdict) : (view === "violations") === c.breaks.length > 0));
  const title = (pid: string) => library?.policies.find((p) => p.id === pid)?.title ?? pid;
  const left = run.total - run.checked;
  const running = run.status === "running";
  const needAi = !run.model && library
    ? scored.filter(({ c, r }) => c.breaks.length && !right(r!.verdict) && !library.policies.some((p) => c.breaks.includes(p.id) && p.check !== "judgement")).length : 0;
  const reason = run.results.find((r) => r.error)?.error;

  async function resume() {
    setBusy(true);
    setFailed("");
    try {
      await api(`/evals/runs/${id}/resume`, {});
      await Promise.all([mutate(), refreshRuns()]);
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link href="/evals" className="mb-3 inline-block text-sm text-muted hover:text-ink">← Evals</Link>
      <PageHead title={datasetName(run.dataset)} sub={`Run ${run.id}, started by ${run.starter} on ${dateTime(run.startedAt)}`}>
        <div className="flex items-center gap-3">
          <RunStatus run={run} />
          {!running && <Link href={`/evals/new?dataset=${run.dataset}${run.model ? `&model=${run.model}` : ""}`} className="btn">Run again</Link>}
        </div>
      </PageHead>
      {running && (
        <div className="mb-4">
          <progress className="sr-only" value={run.checked + run.failed} max={run.total} aria-label="Ads checked" />
          <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${((run.checked + run.failed) / run.total) * 100}%` }} /></div>
          <p className="mt-2 text-sm text-muted">You can leave this page. The count can pause for a minute when OpenRouter limits requests.</p>
        </div>
      )}
      {!running && left > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">
          <p className="min-w-0 flex-1 basis-72">{left} of {run.total} ads have no answer, so they aren’t in the score. {reason ?? "The run was cut off before it reached them."}</p>
          {run.libraryChanged ? <span>Your policies have changed, so start a new run.</span> : all?.aiEnabled && <button className="btn" disabled={busy} onClick={resume}>Check the other {left}</button>}
        </div>
      )}
      {failed && <div className="mb-4"><ErrorNote>{failed}</ErrorNote></div>}
      {run.libraryChanged && <p className="mb-4 rounded-lg bg-low-soft px-3 py-2 text-sm text-low">Your policies have changed since this run, so a new run could score differently.</p>}
      {needAi > 0 && <p className="mb-4 rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">{needAi} of the violations not caught break only policies that need judgement, which wording checks can’t apply.</p>}
      <dl className="panel mb-6 grid divide-line max-sm:divide-y sm:grid-cols-3 sm:divide-x">
        <Stat label="Violations caught" value={scoreText(run.caught, run.violations)} note="Flagged under a policy the ad breaks" />
        <Stat label="Compliant ads passed" value={scoreText(run.passed, run.compliant)} note="Nothing flagged at all" />
        <Stat label="Checked with" value={run.model ? "Wording and AI" : "Wording only"} note={run.model ? modelName(run.model) : "No AI used"} />
      </dl>
      <div className="panel mb-6 overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="border-b border-line"><tr>{["Product", "Real violations caught", "Written violations caught", "Compliant ads passed"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {PRODUCTS.filter((p) => rows.some(({ c }) => c.product === p)).map((p) => {
              const of = scored.filter(({ c }) => c.product === p);
              return (
                <tr key={p} className="tabular-nums">
                  <td className="td font-medium">{LABELS[p]}</td>
                  <td className="td">{share(of.filter(({ c }) => c.breaks.length && c.origin !== "written"))}</td>
                  <td className="td">{share(of.filter(({ c }) => c.breaks.length && c.origin === "written"))}</td>
                  <td className="td">{share(of.filter(({ c }) => !c.breaks.length))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mb-3 flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-[10px] bg-subtle p-1">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <button key={v} aria-pressed={view === v} onClick={() => setView(v)}
            className="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted hover:text-ink aria-pressed:bg-selected aria-pressed:text-ink aria-pressed:shadow-xs">{VIEWS[v]}</button>
        ))}
      </div>
      <ul className="panel divide-y divide-line">
        {!shown.length && <li className="px-4 py-12 text-center text-sm text-muted">Nothing here.</li>}
        {shown.map(({ c, r }) => (
          <CaseItem key={c.id} c={c} title={title}
            chip={r?.verdict ? <Chip className={VERDICT[r.verdict][1]}>{VERDICT[r.verdict][0]}</Chip> : <Chip className="bg-low-soft text-low">{r?.error ? "Failed" : running ? "Waiting" : "Not checked"}</Chip>}>
            <dt>Screening flagged</dt>
            <dd>{r?.error ?? (!r ? "Not checked yet" : r.hits.length ? <ul>{r.hits.map((h, i) => <li key={i}>{h.title}{h.quote && <span className="text-muted">: “{h.quote}”</span>}</li>)}</ul> : "Nothing")}</dd>
          </CaseItem>
        ))}
      </ul>
    </>
  );
}

const Stat = ({ label, value, note }: { label: string; value: string; note: string }) => (
  <div className="p-4"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd><dd className="mt-1 text-xs text-muted">{note}</dd></div>
);
