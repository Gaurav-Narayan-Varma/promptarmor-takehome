"use client";
import Link from "next/link";
import { useState } from "react";
import { api, useApi, type LawList } from "@/components/client";
import { LibraryTabs } from "@/components/library-tabs";
import { ReviewerOnly } from "@/components/shell";
import { Chip, ErrorNote, Loading, PageHead, dateTime, day, daysIn } from "@/components/ui";
import { JURISDICTIONS, type Jurisdiction } from "@/lib/sources";

export default function Page() {
  return <ReviewerOnly><Laws /></ReviewerOnly>;
}

const DAY = 86_400_000;
const olderThan = (iso: string, days: number) => Date.now() - new Date(iso).getTime() > days * DAY;
type Law = LawList["laws"][number];

function Laws() {
  const { data, error, mutate } = useApi<LawList>("/laws", { refreshInterval: (d) => (d?.running ? 3000 : 0) });
  const [where, setWhere] = useState<Jurisdiction | "all">("all");
  const [q, setQ] = useState("");
  const [problem, setProblem] = useState("");
  const [starting, setStarting] = useState(false);
  if (!data) return <Loading error={error} />;

  async function check() {
    setProblem("");
    setStarting(true);
    try {
      await api("/laws/sync", {});
    } catch (e) {
      setProblem((e as Error).message);
    }
    await mutate();
    setStarting(false);
  }
  const needle = q.trim().toLowerCase();
  const rows = data.laws.filter((l) => (where === "all" || l.jurisdiction === where) && (!needle || `${l.law} ${l.citation}`.toLowerCase().includes(needle)));
  const groups = Object.entries(Object.groupBy(rows, (l) => l.law));
  const busy = data.running || starting;
  return (
    <>
      <PageHead title="Compliance library" sub="The official text of the laws your policies rest on, checked every week for changes.">
        <button className="btn btn-primary" onClick={check} disabled={busy}>{busy ? "Checking…" : "Check for changes"}</button>
      </PageHead>
      <LibraryTabs />
      <div className="mb-4 space-y-2" role="status">
        <LastCheck data={data} />
        <ErrorNote>{problem}</ErrorNote>
        {data.toReview > 0 && (
          <p className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
            The law behind {data.toReview} {data.toReview === 1 ? "policy" : "policies"} changed and nobody has checked {data.toReview === 1 ? "it" : "them"} yet. <Link href="/library" className="font-medium underline">Go to policies</Link>
          </p>
        )}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex max-w-full gap-0.5 overflow-x-auto rounded-[10px] bg-subtle p-1">
          {(["all", "federal", "california"] as const).map((v) => (
            <button key={v} aria-pressed={where === v} onClick={() => setWhere(v)}
              className="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted hover:text-ink aria-pressed:bg-selected aria-pressed:text-ink aria-pressed:shadow-xs">
              {v === "all" ? "All" : JURISDICTIONS[v]} <span className="ml-1 font-normal tabular-nums">{data.laws.filter((l) => v === "all" || l.jurisdiction === v).length}</span>
            </button>
          ))}
        </div>
        <input className="field ml-auto max-w-64" type="search" placeholder="Search laws" aria-label="Search laws" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!rows.length ? <p className="panel px-4 py-12 text-center text-sm text-muted">No laws here.</p> : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="border-b border-line"><tr>{["Law", "Last amended", "Policies", "Status"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            {groups.map(([law, list]) => (
              <tbody key={law} className="divide-y divide-line border-b border-line last:border-0">
                <tr><th colSpan={4} scope="rowgroup" className="bg-canvas px-4 py-2 text-left text-xs font-medium text-muted">{law}</th></tr>
                {list!.map((l) => (
                  <tr key={l.id} className="relative hover:bg-canvas">
                    <td className="td"><Link href={`/library/laws/${l.id}`} className="font-medium after:absolute after:inset-0">{l.citation}</Link>
                      {l.upcoming && <span className="mt-0.5 block text-xs text-medium">{daysIn(l.upcoming)}</span>}</td>
                    <td className="td whitespace-nowrap">{l.amendedOn ? day(l.amendedOn) : <span className="text-muted">Not given</span>}</td>
                    <td className="td tabular-nums">{l.policies || <span className="text-muted">None</span>}</td>
                    <td className="td"><LawStatus law={l} /></td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <Notices items={data.notices} />
    </>
  );
}

function LawStatus({ law }: { law: Law }) {
  if (law.error) return <><Chip className="bg-medium-soft text-medium">Couldn’t check</Chip><span className="mt-1 block text-xs text-muted">{law.error}{law.checkedAt && `. Showing the text from ${day(law.checkedAt)}`}</span></>;
  if (law.changedAt && !olderThan(law.changedAt, 30)) return <Chip className="bg-high-soft text-high">Changed {day(law.changedAt)}</Chip>;
  return <Chip className="bg-ok-soft text-ok">Up to date</Chip>;
}

function LastCheck({ data }: { data: LawList }) {
  const [latest] = data.syncs;
  if (data.running) return <p className="text-sm text-muted">Reading the official sources. This takes about a minute, and you can leave this page.</p>;
  const good = data.syncs.find((s) => s.finishedAt && !s.error);
  const oldest = data.laws.flatMap((l) => l.checkedAt ?? []).sort()[0];
  const stale = !oldest || olderThan(oldest, 8);
  return (
    <>
      {latest?.error && <p className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">The last check didn’t work: {latest.error}</p>}
      <p className="text-sm text-muted">
        {good ? <>Last checked {dateTime(good.finishedAt!)} {good.trigger === "weekly" ? "by the weekly check" : `by ${good.actorName ?? "a reviewer"}`}. {summary(good)}</>
          : oldest && <>Not checked yet from here. This text was collected on {day(oldest)}.</>}
      </p>
      {stale && <p className="rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">Some of this text is more than a week old.</p>}
    </>
  );
}
const summary = (s: LawList["syncs"][number]) =>
  `${s.changed ? `${s.changed} of ${s.checked} laws changed` : `No changes in ${s.checked} laws`}${s.failed ? `, and ${s.failed} couldn’t be reached` : ""}.`;

function Notices({ items }: { items: LawList["notices"] }) {
  if (!items.length) return null;
  return (
    <section className="mt-8">
      <h2 className="font-semibold">In the Federal Register</h2>
      <p className="mt-0.5 text-sm text-muted">Recent rules and proposals that touch these regulations.</p>
      <ul className="panel mt-3 divide-y divide-line">
        {items.map((n) => (
          <li key={n.id} className="px-4 py-3 text-sm">
            <a href={n.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">{n.title}</a>
            <p className="mt-0.5 text-xs text-muted">{n.type}, published {day(n.publishedOn)}{n.effectiveOn && `, effective ${day(n.effectiveOn)}`}. {n.cfr}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
