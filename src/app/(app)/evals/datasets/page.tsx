"use client";
import Link from "next/link";
import { useRuns } from "@/components/client";
import { EvalTabs, scoreText } from "@/components/evals";
import { ReviewerOnly } from "@/components/shell";
import { PageHead, relative } from "@/components/ui";
import { DATASETS } from "@/lib/evals";

export default function Page() {
  return <ReviewerOnly><Datasets /></ReviewerOnly>;
}

function Datasets() {
  const { data } = useRuns();
  return (
    <>
      <PageHead title="Evals" sub="Measure screening on ads where the right answer is already known.">
        <Link href="/evals/new" className="btn btn-primary">New run</Link>
      </PageHead>
      <EvalTabs />
      <p className="mb-4 max-w-2xl text-sm text-muted">Each dataset is a slice of the same 60 ads, so an ad can be in more than one.</p>
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[760px]">
          <thead className="border-b border-line"><tr>{["Dataset", "Violations", "Compliant ads", "Latest finished run"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {DATASETS.map((d) => {
              const bad = d.cases.filter((c) => c.breaks.length).length;
              const last = data?.runs.find((r) => r.dataset === d.id && r.status === "finished");
              const parts = last && [last.violations && `Caught ${scoreText(last.caught, last.violations)}`, last.compliant && `Passed ${scoreText(last.passed, last.compliant)}`].filter(Boolean).join(", ");
              return (
                <tr key={d.id} className="relative hover:bg-canvas">
                  <td className="td max-w-sm"><Link href={`/evals/datasets/${d.id}`} className="font-medium after:absolute after:inset-0">{d.name}</Link><span className="mt-0.5 block text-xs text-muted">{d.about}</span></td>
                  <td className="td tabular-nums">{bad}</td>
                  <td className="td tabular-nums">{d.cases.length - bad}</td>
                  <td className="td">{last ? <>{parts || "No ads scored"}<span className="mt-0.5 block text-xs text-muted">{last.model ? "Wording and AI" : "Wording only"}, {relative(last.startedAt)}</span></> : <span className="text-muted">{data ? "Never run" : ""}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
