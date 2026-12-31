"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi, useUser, type PolicyList } from "@/components/client";
import { LibraryTabs } from "@/components/library-tabs";
import { CHECK_LABEL, PolicyStatusChip, jurisdictions, scopeText, typeText } from "@/components/policy";
import { Chip, Loading, PageHead, SeverityChip } from "@/components/ui";

const VIEWS = { all: "All", federal: "Federal", company: "Company", inactive: "Drafts and off", changed: "Law changed" };
type View = keyof typeof VIEWS;

export default function Library() {
  const reviewer = useUser().role === "reviewer";
  const { data, error } = useApi<PolicyList>("/policies");
  const [view, setView] = useState<View>("all");
  const [q, setQ] = useState("");
  if (!data) return <Loading error={error} />;
  const within = (v: View) => data.policies.filter((p) =>
    v === "all" || (v === "inactive" ? p.status !== "active" : v === "changed" ? p.lawChanged.length > 0 : v === "company" ? p.source === v : p.source === "regulation" && jurisdictions(p).includes(v)));
  const changed = within("changed").length;
  // Hidden until there's something in it, and still shown if it empties while open.
  const views = (Object.keys(VIEWS) as View[]).filter((v) => (reviewer || v !== "inactive") && (v !== "changed" || changed > 0 || view === v));
  const needle = q.trim().toLowerCase();
  const rows = within(view).filter((p) => !needle || `${p.title} ${p.citation} ${p.requirement}`.toLowerCase().includes(needle));
  const judgement = data.policies.filter((p) => p.status === "active" && p.check === "judgement").length;
  return (
    <>
      <PageHead title={reviewer ? "Compliance library" : "Policies and laws"} sub={reviewer ? "The regulatory standards and company policies every submission is screened against." : "What your copy is screened against. The compliance team looks after these, so they’re here to read, not to change."}>
        {reviewer && <Link href="/library/new" className="btn btn-primary">Add policy</Link>}
      </PageHead>
      <LibraryTabs />
      {changed > 0 && (
        <p className="mb-4 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
          The law behind {changed} {changed === 1 ? "policy has" : "policies have"} changed. Check that {changed === 1 ? "it still fits" : "they still fit"}.{" "}
          <button onClick={() => setView("changed")} className="cursor-pointer font-medium underline">Show {changed === 1 ? "it" : "them"}</button>
        </p>
      )}
      {reviewer && !data.aiEnabled && judgement > 0 && (
        <p className="mb-4 rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">
          AI screening is off, so {judgement} AI-based {judgement === 1 ? "policy" : "policies"} can’t be checked automatically. Reviewers see them as a checklist instead.
        </p>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex max-w-full gap-0.5 overflow-x-auto rounded-[10px] bg-subtle p-1">
          {views.map((v) => (
            <button key={v} aria-pressed={view === v} onClick={() => setView(v)}
              className="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted hover:text-ink aria-pressed:bg-selected aria-pressed:text-ink aria-pressed:shadow-xs">
              {VIEWS[v]} <span className="ml-1 font-normal tabular-nums">{within(v).length}</span>
            </button>
          ))}
        </div>
        <input className="field ml-auto max-w-64" type="search" placeholder="Search policies" aria-label="Search policies" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!rows.length ? <p className="panel px-4 py-12 text-center text-sm text-muted">No policies here.</p> : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[860px]">
            <thead className="border-b border-line">
              <tr>{["Policy", "Type", "Applies to", "How it’s checked", "Severity", ...(reviewer ? ["Status"] : [])].map((h) => <th key={h} className="th">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((p) => (
                <tr key={p.id} className="relative hover:bg-canvas">
                  <td className="td max-w-sm">
                    <Link href={`/library/${p.id}`} className="font-medium after:absolute after:inset-0">{p.title}</Link>
                    <span className="mt-0.5 block text-xs text-muted">{p.citation}</span>
                  </td>
                  <td className="td">{typeText(p)}</td>
                  <td className="td">{scopeText(p)}</td>
                  <td className="td whitespace-nowrap">{CHECK_LABEL[p.check]}</td>
                  <td className="td"><SeverityChip value={p.severity} /></td>
                  {reviewer && <td className="td"><PolicyStatusChip value={p.status} />{p.lawChanged.length > 0 && <span className="mt-1 block"><Chip className="bg-high-soft text-high">Law changed</Chip></span>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
