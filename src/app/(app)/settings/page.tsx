"use client";
import Link from "next/link";
import { useState } from "react";
import { api, useApi, useRuns, type Settings } from "@/components/client";
import { datasetName, scoreText } from "@/components/evals";
import { ReviewerOnly } from "@/components/shell";
import { Chip, ErrorNote, Loading, PageHead, dateTime } from "@/components/ui";
import { modelName } from "@/lib/models";

export default function Page() {
  return <ReviewerOnly><SettingsPage /></ReviewerOnly>;
}

function SettingsPage() {
  const { data, error, mutate } = useApi<Settings>("/settings");
  const runs = useRuns().data?.runs;
  const [picked, setPicked] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;
  const choice = picked ?? data.current;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem("");
    setSaved("");
    try {
      await api("/settings", { model: choice });
      await mutate();
      setPicked(null);
      setSaved(`New submissions will be screened with ${modelName(choice)}.`);
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <div className="max-w-3xl">
      <PageHead title="Settings" />
      <form onSubmit={save} className="panel p-5">
        <fieldset disabled={busy}>
          <legend className="float-left font-semibold">Model for the AI check</legend>
          <p className="clear-both pt-1 text-sm text-muted">Reads each submission against the policies that apply to it. Scores are from the latest finished <Link href="/evals" className="underline">eval</Link> of each model.</p>
          {!data.aiEnabled && <p className="mt-3 rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">AI is off, so only wording checks run. Your choice applies once it’s turned on.</p>}
          <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
            {data.models.map((id) => {
              const run = runs?.find((r) => r.model === id && r.status === "finished");
              return (
                <li key={id}>
                  <label className="flex cursor-pointer items-start gap-3 px-4 py-3 text-sm hover:bg-canvas">
                    <input type="radio" name="model" value={id} className="mt-0.5 accent-brand" checked={choice === id} onChange={() => { setPicked(id); setSaved(""); }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2"><span className="font-medium">{modelName(id)}</span>
                        {id === data.current && <Chip className="bg-ok-soft text-ok">In use</Chip>}{id === data.standard && <Chip className="bg-low-soft text-low">Default</Chip>}</span>
                      <span className="mt-0.5 block text-muted">
                        {!runs ? " " : run ? `Caught ${scoreText(run.caught, run.violations)} problem ads and passed ${scoreText(run.passed, run.compliant)} clean ones. ${datasetName(run.dataset)}${run.failed ? `, ${run.failed} failed` : ""}` : "Not tested yet"}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="mt-4"><ErrorNote>{problem}</ErrorNote></div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" disabled={choice === data.current}>{busy ? "Saving…" : "Save"}</button>
            <Link href="/evals/new" className="btn">Test a model</Link>
            <p role="status" className="text-sm text-ok">{saved}</p>
          </div>
        </fieldset>
        <p className="mt-4 text-sm text-muted">This applies to the whole workspace from the next screening. Ads already screened keep their findings.</p>
      </form>
      {data.changes.length > 0 && (
        <section className="mt-8">
          <h2 className="font-semibold">Recent changes</h2>
          <ul className="panel mt-3 divide-y divide-line">
            {data.changes.map((c) => <li key={c.id} className="flex flex-wrap justify-between gap-x-4 px-4 py-3 text-sm"><span>{c.actor ?? "A reviewer"} chose {modelName(c.model)}</span><span className="text-muted">{dateTime(c.at)}</span></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
