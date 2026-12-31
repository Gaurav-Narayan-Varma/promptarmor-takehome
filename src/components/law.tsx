"use client";
import Link from "next/link";
import { useState } from "react";
import { JURISDICTIONS } from "@/lib/sources";
import { useApi, type LawDetail } from "./client";
import { Diff } from "./copy";
import { ReviewerOnly } from "./shell";
import { Loading, PageHead, day, daysIn } from "./ui";

export function LawPage({ id }: { id: string }) {
  return <ReviewerOnly><Law id={id} /></ReviewerOnly>;
}

function Law({ id }: { id: string }) {
  const { data, error } = useApi<LawDetail>(`/laws/${id}`);
  const [compare, setCompare] = useState(true);
  if (!data) return <Loading error={error} />;
  const { previous } = data;
  const facts: [string, string | null][] = [
    ["Jurisdiction", JURISDICTIONS[data.jurisdiction]],
    ["Last amended", data.amendedOn && day(data.amendedOn)],
    ["Current as of", data.asOf && (/^\d{4}-/.test(data.asOf) ? day(data.asOf) : data.asOf)],
    ["Last checked", day(data.checkedAt)],
  ];
  return (
    <>
      <Link href="/library/laws" className="text-sm text-muted hover:underline">Back to laws and regulations</Link>
      <div className="mt-2"><PageHead title={data.citation} sub={data.law}>
        <a href={data.url} target="_blank" rel="noreferrer" className="btn">Open the source</a>
      </PageHead></div>
      <div className="mb-4 space-y-2 text-sm">
        {data.error && <p className="rounded-lg bg-medium-soft px-3 py-2 text-medium">The latest check couldn’t read this one: {data.error}. This is the last good copy.</p>}
        {data.upcoming && <p className="rounded-lg bg-medium-soft px-3 py-2 text-medium">{daysIn(data.upcoming)}</p>}
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <section className="panel min-w-0 p-5">
          {previous && (
            <label className="mb-4 flex cursor-pointer items-center gap-2 border-b border-line pb-4 text-sm">
              <input type="checkbox" className="accent-brand" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
              Show what changed since the text from {day(previous.fetchedAt)}
            </label>
          )}
          {previous && compare ? <Diff before={previous.text} after={data.text} /> : <div className="text-[15px] leading-7 break-words whitespace-pre-wrap">{data.text}</div>}
        </section>
        <div className="space-y-4">
          <section className="panel p-4 text-sm">
            <dl className="space-y-2">{facts.map(([k, v]) => v && <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
          </section>
          <section className="panel p-4 text-sm">
            <h2 className="font-semibold">Policies that rest on it</h2>
            {!data.policies.length ? <p className="mt-2 text-muted">None yet. You can link it from any policy.</p> : (
              <ul className="mt-3 space-y-3">
                {data.policies.map((p) => (
                  <li key={p.id}>
                    <Link href={`/library/${p.id}`} className="font-medium hover:underline">{p.title}</Link>
                    {p.flagged && <p className="text-xs font-medium text-high">Needs checking against the new text</p>}
                    {p.quotes.some((q) => !q.found) && <p className="text-xs font-medium text-high">The passage it quotes is gone</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
