"use client";
import Link from "next/link";
import { useApi, type PolicyList } from "@/components/client";
import { CaseItem } from "@/components/evals";
import { ReviewerOnly } from "@/components/shell";
import { Chip, PageHead } from "@/components/ui";
import { DATASETS } from "@/lib/evals";

export function DatasetPage({ id }: { id: string }) {
  return <ReviewerOnly><Dataset id={id} /></ReviewerOnly>;
}

function Dataset({ id }: { id: string }) {
  const { data } = useApi<PolicyList>("/policies");
  const d = DATASETS.find((d) => d.id === id)!;
  const bad = d.cases.filter((c) => c.breaks.length).length;
  return (
    <>
      <Link href="/evals/datasets" className="mb-3 inline-block text-sm text-muted hover:text-ink">← Datasets</Link>
      <PageHead title={d.name} sub={`${d.about} ${d.cases.length} ads: ${bad} violations and ${d.cases.length - bad} compliant.`}>
        <Link href={`/evals/new?dataset=${id}`} className="btn btn-primary">Run this dataset</Link>
      </PageHead>
      <ul className="panel divide-y divide-line">
        {d.cases.map((c) => (
          <CaseItem key={c.id} c={c} title={(pid) => data?.policies.find((p) => p.id === pid)?.title ?? pid}
            chip={c.breaks.length ? <Chip className="bg-high-soft text-high">Violation</Chip> : <Chip className="bg-ok-soft text-ok">Compliant</Chip>} />
        ))}
      </ul>
    </>
  );
}
