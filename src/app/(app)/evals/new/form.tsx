"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useRuns } from "@/components/client";
import { ReviewerOnly } from "@/components/shell";
import { ErrorNote, Loading, PageHead } from "@/components/ui";
import { DATASETS } from "@/lib/evals";
import { MODELS, modelName, roughCost } from "@/lib/models";

export function NewRun(props: { initial: string; initialModel: string }) {
  return <ReviewerOnly><Form {...props} /></ReviewerOnly>;
}

const option = "flex cursor-pointer items-start gap-3 px-4 py-3 text-sm hover:bg-canvas has-checked:bg-subtle has-disabled:cursor-default has-disabled:opacity-60";

function Form({ initial, initialModel }: { initial: string; initialModel: string }) {
  const router = useRouter();
  const { data, error: loadError, mutate } = useRuns();
  const [dataset, setDataset] = useState(DATASETS.some((d) => d.id === initial) ? initial : DATASETS[0].id);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [picked, setPicked] = useState(initialModel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!data) return <Loading error={loadError} />;
  const active = data.runs.find((r) => r.status === "running");
  const aiReady = data.aiEnabled && !active;
  const withAi = aiReady && (choice ?? true);
  const model = data.models.includes(picked) ? picked : data.models[0];
  const size = DATASETS.find((d) => d.id === dataset)!.cases.length;

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { id } = await api<{ id: number }>("/evals/runs", { dataset, model: withAi ? model : null });
      void mutate();
      router.push(`/evals/runs/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      void mutate();
    }
  }

  return (
    <form onSubmit={start} className="max-w-2xl">
      <Link href="/evals" className="mb-3 inline-block text-sm text-muted hover:text-ink">← Evals</Link>
      <PageHead title="New eval run" sub="Scored against your library as it is now. You can leave the page while it runs." />
      <fieldset className="mb-6">
        <legend className="mb-2 text-sm font-medium">Dataset</legend>
        <div className="panel divide-y divide-line overflow-hidden">
          {DATASETS.map((d) => (
            <label key={d.id} className={option}>
              <input type="radio" name="dataset" className="mt-1 accent-brand" checked={dataset === d.id} onChange={() => setDataset(d.id)} />
              <span className="flex-1"><span className="font-medium">{d.name}</span><span className="mt-0.5 block text-muted">{d.about}</span></span>
              <span className="whitespace-nowrap text-muted tabular-nums">{d.cases.length} ads</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="mb-6">
        <legend className="mb-2 text-sm font-medium">Check with</legend>
        <div className="panel divide-y divide-line overflow-hidden">
          <label className={option}>
            <input type="radio" name="with" className="mt-1 accent-brand" disabled={!aiReady} checked={withAi} onChange={() => setChoice(true)} />
            <span><span className="font-medium">Wording checks and AI</span><span className="mt-0.5 block text-muted">
              {!data.aiEnabled ? "AI screening is off." : active ? `Run ${active.id} is still using the AI. Only one AI run can go at a time.` : `Makes ${size} paid requests on your OpenRouter key. Can take a few minutes.`}
            </span></span>
          </label>
          <label className={option}>
            <input type="radio" name="with" className="mt-1 accent-brand" checked={!withAi} onChange={() => setChoice(false)} />
            <span><span className="font-medium">Wording checks only</span><span className="mt-0.5 block text-muted">Free and instant. Policies that need judgement aren’t checked.</span></span>
          </label>
        </div>
      </fieldset>
      {withAi && (
        <div className="mb-6">
          <label htmlFor="model" className="mb-2 block text-sm font-medium">AI model</label>
          <select id="model" className="field" value={model} onChange={(e) => setPicked(e.target.value)} aria-describedby="model-note">
            {data.models.map((id, i) => {
              const about = MODELS.find((m) => m.id === id)?.about;
              const cost = roughCost(id, size);
              return <option key={id} value={id}>{[modelName(id) + (i ? "" : " (used for submissions)"), about, cost].filter(Boolean).join(" · ")}</option>;
            })}
          </select>
          <p id="model-note" className="mt-1.5 text-sm text-muted">Costs are rough estimates for this dataset. This only changes the eval, not how submissions are screened.</p>
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      <button className="btn btn-primary mt-2" disabled={busy}>{busy ? "Starting…" : "Start run"}</button>
    </form>
  );
}
