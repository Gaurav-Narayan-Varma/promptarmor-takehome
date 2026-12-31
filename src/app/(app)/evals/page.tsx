"use client";
import Link from "next/link";
import { useRuns } from "@/components/client";
import { EvalTabs, RunStatus, checkedWith, datasetName, scoreText } from "@/components/evals";
import { ReviewerOnly } from "@/components/shell";
import { Loading, PageHead, relative } from "@/components/ui";

export default function Page() {
  return <ReviewerOnly><Runs /></ReviewerOnly>;
}

function Runs() {
  const { data, error } = useRuns();
  if (!data) return <Loading error={error} />;
  return (
    <>
      <PageHead title="Evals" sub="Measure screening on ads where the right answer is already known.">
        <Link href="/evals/new" className="btn btn-primary">New run</Link>
      </PageHead>
      <EvalTabs />
      {!data.runs.length ? (
        <p className="panel px-4 py-12 text-center text-sm text-muted">No runs yet. Start one to see how screening scores.</p>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead className="border-b border-line"><tr>{["Dataset", "Status", "Checked with", "Violations caught", "Compliant ads passed", "Started"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {data.runs.map((r) => (
                <tr key={r.id} className="relative hover:bg-canvas">
                  <td className="td"><Link href={`/evals/runs/${r.id}`} className="font-medium after:absolute after:inset-0">{datasetName(r.dataset)}</Link><span className="mt-0.5 block text-xs text-muted">Run {r.id}</span></td>
                  <td className="td"><RunStatus run={r} /></td>
                  <td className="td">{checkedWith(r)}</td>
                  <td className="td tabular-nums">{scoreText(r.caught, r.violations)}</td>
                  <td className="td tabular-nums">{scoreText(r.passed, r.compliant)}</td>
                  <td className="td whitespace-nowrap">{relative(r.startedAt)}<span className="mt-0.5 block text-xs text-muted">{r.starter}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
