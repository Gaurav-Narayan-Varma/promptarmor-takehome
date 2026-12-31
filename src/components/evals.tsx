"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LABELS } from "@/lib/domain";
import { DATASETS, type EvalCase, type Origin } from "@/lib/evals";
import { modelName } from "@/lib/models";
import type { EvalRun } from "./client";
import { Chip } from "./ui";

export const ORIGIN: Record<Origin, string> = { quoted: "Real ad, quoted", described: "Real case, our wording", written: "Written example" };
export const datasetName = (id: string) => DATASETS.find((d) => d.id === id)?.name ?? id;
export const scoreText = (n: number, of: number) => (of ? `${n} of ${of}` : "–");
export const checkedWith = (r: Pick<EvalRun, "model">) => (r.model ? `Wording and ${modelName(r.model)}` : "Wording only");

const TABS = [["/evals", "Runs"], ["/evals/datasets", "Datasets"]];
export function EvalTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Evals" className="mb-5 flex gap-5 border-b border-line text-sm font-medium">
      {TABS.map(([href, name]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent pb-2.5 text-muted hover:text-ink aria-[current=page]:border-brand aria-[current=page]:text-ink">{name}</Link>
      ))}
    </nav>
  );
}

export function RunStatus({ run }: { run: EvalRun }) {
  if (run.status === "running") return <Chip className="bg-low-soft text-low">Running, {run.checked + run.failed} of {run.total}</Chip>;
  if (run.status === "stopped") return <Chip className="bg-medium-soft text-medium">Stopped at {run.checked + run.failed} of {run.total}</Chip>;
  return run.failed ? <Chip className="bg-medium-soft text-medium">Finished, {run.failed} failed</Chip> : <Chip className="bg-ok-soft text-ok">Finished</Chip>;
}

/** The ad, its right answer and where that comes from. Children add what a run found. */
export function CaseItem({ c, title, chip, children }: { c: EvalCase; title: (id: string) => string; chip: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li>
      <details>
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-sm hover:bg-canvas">
          <span className="line-clamp-2 min-w-0 flex-1 basis-72 font-medium">{c.body}</span>
          <span className="text-xs text-muted">{LABELS[c.product]} · {ORIGIN[c.origin]}</span>
          {chip}
        </summary>
        <dl className="grid gap-x-6 gap-y-3 border-t border-line bg-canvas px-4 py-4 text-sm sm:grid-cols-[9rem_minmax(0,1fr)] [&_dt]:text-muted">
          <dt>Ad</dt><dd className="whitespace-pre-line">{c.body}</dd>
          <dt>Channel</dt><dd>{LABELS[c.channel]}</dd>
          <dt>Right answer</dt>
          <dd>{c.breaks.length ? <>Breaks {c.breaks.map(title).join(" or ")}</> : "Compliant, so nothing should be flagged"}<span className="mt-0.5 block text-muted">{c.why}</span></dd>
          {children}
          <dt>Source</dt>
          <dd>
            {c.source ? <><a href={c.source.url} target="_blank" rel="noreferrer" className="font-medium underline">{c.source.name}</a><span className="mt-0.5 block text-muted">{c.source.outcome}</span></> : "Written for this test"}
            {!c.breaks.length && <span className="mt-0.5 block text-muted">Not yet confirmed by a compliance professional</span>}
          </dd>
        </dl>
      </details>
    </li>
  );
}
