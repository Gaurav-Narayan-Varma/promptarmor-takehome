"use client";
import { useMemo, useState } from "react";
import { api, useApi, type PolicyList } from "@/components/client";
import { ReviewerOnly } from "@/components/shell";
import { Chip, ErrorNote, Loading, PageHead } from "@/components/ui";
import { LABELS, PRODUCTS } from "@/lib/domain";
import { EVALS, judge, type EvalCase, type Hit, type Origin, type Verdict } from "@/lib/evals";
import { scan } from "@/lib/rules";

export default function Page() {
  return <ReviewerOnly><Evals /></ReviewerOnly>;
}

const ORIGIN: Record<Origin, string> = { quoted: "Real ad, quoted", described: "Real case, our wording", written: "Written example" };
const VERDICT: Record<Verdict, [string, string]> = {
  caught: ["Caught", "bg-ok-soft text-ok"],
  other: ["Flagged for something else", "bg-medium-soft text-medium"],
  missed: ["Missed", "bg-high-soft text-high"],
  passed: ["Passed", "bg-ok-soft text-ok"],
  false_alarm: ["Wrongly flagged", "bg-high-soft text-high"],
};
const VIEWS = { all: "All", violations: "Violations", compliant: "Compliant ads", wrong: "Got wrong" };
type View = keyof typeof VIEWS;
type Row = { c: EvalCase; hits: Hit[]; verdict: Verdict; needsAi: boolean };

const right = (v: Verdict) => v === "caught" || v === "passed";
const score = (rows: Row[]) => (rows.length ? `${rows.filter((r) => right(r.verdict)).length} of ${rows.length}` : "–");

function Evals() {
  const { data, error } = useApi<PolicyList>("/policies");
  const [ai, setAi] = useState<Record<string, Hit[]>>({});
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState("");
  const [view, setView] = useState<View>("all");
  const [product, setProduct] = useState("");
  const rows = useMemo<Row[]>(() => {
    const policies = data?.policies ?? [];
    return EVALS.map((c) => {
      const hits = [...scan(c, policies), ...(ai[c.id] ?? [])];
      const judgementOnly = c.breaks.length > 0 && !policies.some((p) => c.breaks.includes(p.id) && p.check !== "judgement");
      return { c, hits, verdict: judge(c, hits), needsAi: judgementOnly && !ai[c.id] };
    });
  }, [data, ai]);
  if (!data) return <Loading error={error} />;

  const violations = rows.filter((r) => r.c.breaks.length);
  const compliant = rows.filter((r) => !r.c.breaks.length);
  const needAi = violations.filter((r) => r.needsAi && !right(r.verdict)).length;
  const done = Object.keys(ai).length;
  const missing = done > 0 ? EVALS.length - done : 0;
  const shown = rows.filter((r) =>
    (!product || r.c.product === product) &&
    (view === "all" || (view === "wrong" ? !right(r.verdict) : (view === "violations") === r.c.breaks.length > 0)));
  const title = (id: string) => data.policies.find((p) => p.id === id)?.title ?? id;

  async function runAi() {
    setRunning(true);
    setFailed("");
    // After a run with failures, check only the ads still missing an answer.
    if (!missing) setAi({});
    const queue = EVALS.filter((c) => !missing || !ai[c.id]);
    const total = queue.length;
    const errors: string[] = [];
    const worker = async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const { id } = c;
        await api<Hit[]>(`/evals/${id}/ai`, {}).then((hits) => setAi((a) => ({ ...a, [id]: hits })), (e: Error) => { errors.push(e.message); });
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (errors.length) setFailed(`The AI check failed on ${errors.length} of ${total} ads, so their results show the wording checks only. ${errors[0]}`);
    setRunning(false);
  }

  return (
    <>
      <PageHead title="Evals" sub="How well screening does on ads where the right answer is already known. Scored against your library as it is now, so editing a policy can change the result.">
        {data.aiEnabled && (
          <button className="btn" disabled={running} onClick={runAi} title={`Makes ${missing || EVALS.length} requests on your OpenRouter key`}>
            {running ? `Checking ${done} of ${EVALS.length}…` : missing ? `Check the ${missing} that failed` : done ? "Run AI again" : "Run with AI"}
          </button>
        )}
      </PageHead>
      {needAi > 0 && (
        <p className="mb-4 rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">
          {needAi} of the violations not caught break only policies that need judgement, which wording checks can’t apply.{" "}
          {data.aiEnabled ? "Run with AI to include them." : "AI screening is off, so nothing checks them here."}
        </p>
      )}
      {failed && <div className="mb-4"><ErrorNote>{failed}</ErrorNote></div>}
      <dl className="panel mb-6 grid divide-line max-sm:divide-y sm:grid-cols-3 sm:divide-x">
        <Stat label="Violations caught" value={score(violations)} note="Flagged under a policy the ad breaks" />
        <Stat label="Compliant ads passed" value={score(compliant)} note="Nothing flagged at all" />
        <Stat label="Checked with" value={running ? "Running AI…" : done ? "Wording and AI" : "Wording only"} note={running ? "Can pause for a minute when OpenRouter limits requests" : done ? `AI finished ${done} of ${EVALS.length} ads` : "Runs each time you open this page"} />
      </dl>
      <div className="panel mb-6 overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="border-b border-line"><tr>{["Product", "Real violations caught", "Written violations caught", "Compliant ads passed"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {PRODUCTS.map((p) => {
              const v = violations.filter((r) => r.c.product === p);
              return (
                <tr key={p} className="tabular-nums">
                  <td className="td font-medium">{LABELS[p]}</td>
                  <td className="td">{score(v.filter((r) => r.c.origin !== "written"))}</td>
                  <td className="td">{score(v.filter((r) => r.c.origin === "written"))}</td>
                  <td className="td">{score(compliant.filter((r) => r.c.product === p))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex max-w-full gap-0.5 overflow-x-auto rounded-[10px] bg-subtle p-1">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} aria-pressed={view === v} onClick={() => setView(v)}
              className="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted hover:text-ink aria-pressed:bg-selected aria-pressed:text-ink aria-pressed:shadow-xs">{VIEWS[v]}</button>
          ))}
        </div>
        <select className="field ml-auto w-auto" aria-label="Product" value={product} onChange={(e) => setProduct(e.target.value)}>
          <option value="">All products</option>
          {PRODUCTS.map((p) => <option key={p} value={p}>{LABELS[p]}</option>)}
        </select>
      </div>
      <ul className="panel divide-y divide-line">
        {!shown.length && <li className="px-4 py-12 text-center text-sm text-muted">Nothing here.</li>}
        {shown.map(({ c, hits, verdict }) => (
          <li key={c.id}>
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-sm hover:bg-canvas">
                <span className="line-clamp-2 min-w-0 flex-1 basis-72 font-medium">{c.body}</span>
                <span className="text-xs text-muted">{LABELS[c.product]} · {ORIGIN[c.origin]}</span>
                <Chip className={VERDICT[verdict][1]}>{VERDICT[verdict][0]}</Chip>
              </summary>
              <dl className="grid gap-x-6 gap-y-3 border-t border-line bg-canvas px-4 py-4 text-sm sm:grid-cols-[9rem_minmax(0,1fr)] [&_dt]:text-muted">
                <dt>Ad</dt><dd className="whitespace-pre-line">{c.body}</dd>
                <dt>Right answer</dt>
                <dd>{c.breaks.length ? <>Breaks {c.breaks.map(title).join(" or ")}</> : "Compliant, so nothing should be flagged"}<span className="mt-0.5 block text-muted">{c.why}</span></dd>
                <dt>Screening flagged</dt>
                <dd>{hits.length ? <ul>{hits.map((h, i) => <li key={i}>{h.title}{h.quote && <span className="text-muted">: “{h.quote}”</span>}</li>)}</ul> : "Nothing"}</dd>
                <dt>Source</dt>
                <dd>
                  {c.source ? <><a href={c.source.url} target="_blank" rel="noreferrer" className="font-medium underline">{c.source.name}</a><span className="mt-0.5 block text-muted">{c.source.outcome}</span></> : "Written for this test"}
                  {!c.breaks.length && <span className="mt-0.5 block text-muted">Not yet confirmed by a compliance professional</span>}
                </dd>
              </dl>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}

const Stat = ({ label, value, note }: { label: string; value: string; note: string }) => (
  <div className="p-4"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd><dd className="mt-1 text-xs text-muted">{note}</dd></div>
);
