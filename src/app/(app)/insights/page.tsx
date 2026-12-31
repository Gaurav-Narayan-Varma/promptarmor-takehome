"use client";
import { useApi, type Insights } from "@/components/client";
import { ReviewerOnly } from "@/components/shell";
import { Loading, PageHead, percent } from "@/components/ui";
import { partnerName, userName } from "@/lib/domain";

export default function Page() {
  return <ReviewerOnly><InsightsView /></ReviewerOnly>;
}

function InsightsView() {
  const { data: d, error } = useApi<Insights>("/insights");
  if (!d) return <Loading error={error} />;
  const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <>
      <PageHead title="Insights" sub="How fast work moves and what slows it down. Calculated from the audit log. Decision figures cover the last 30 days." />
      <dl className="panel mb-6 grid grid-cols-2 divide-line sm:grid-cols-3 lg:grid-cols-5 lg:divide-x">
        <Stat label="Waiting for review" value={d.inQueue} />
        <Stat label="Overdue" value={d.overdue} />
        <Stat label="Median time to decision" value={d.medianHours === null ? "–" : d.medianHours < 1 ? "<1h" : `${Math.round(d.medianHours)}h`} />
        <Stat label="Approved first time" value={percent(d.firstPassRate)} />
        <Stat label="Queue at low priority" value={percent(d.fastLaneShare)} />
      </dl>
      <div className="grid gap-6 lg:grid-cols-2">
        <Bars title="Decisions per week" rows={d.weeks.map((w) => ({ label: `Week of ${day(w.start)}`, value: w.value }))} />
        <Bars title="Most common issues" rows={d.topIssues.map((t) => ({ label: t.key, value: t.value }))} />
        <Bars title="Decisions by reviewer" rows={d.byReviewer.map((t) => ({ label: userName(t.key), value: t.value }))} />
        <section className="panel p-5">
          <h2 className="mb-3 text-sm font-semibold">Partners</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="pb-2 font-medium">Partner</th><th className="pb-2 text-right font-medium">Submissions</th><th className="pb-2 text-right font-medium">Approved first time</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.partners.map((p) => <tr key={p.id}><td className="py-2">{partnerName(p.id)}</td><td className="py-2 text-right tabular-nums">{p.submissions}</td><td className="py-2 text-right tabular-nums">{percent(p.firstPassRate)}</td></tr>)}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}

const Stat = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="p-4"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 text-2xl font-semibold">{value}</dd></div>
);

/** One measure, one hue. Every bar carries its label and value as text. */
function Bars({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="panel p-5">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {!rows.length && <p className="text-sm text-muted">No data yet.</p>}
      <ul className="space-y-2.5 text-sm">
        {rows.map((r) => (
          <li key={r.label} title={`${r.label}: ${r.value}`} className="group grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-3">
            <span>{r.label}</span>
            <span className="h-3"><span className="block h-full rounded-r bg-brand group-hover:bg-brand-dark" style={{ width: `${(r.value / max) * 100}%` }} /></span>
            <span className="text-right tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
