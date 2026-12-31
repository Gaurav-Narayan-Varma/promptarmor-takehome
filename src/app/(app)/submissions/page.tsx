"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { api, useApi, useUser, type ActivePolicies, type ListItem, type Reviewers } from "@/components/client";
import { Due, ErrorNote, Loading, PageHead, PriorityChip, StatusChip, relative } from "@/components/ui";
import { LABELS, partnerName, type Status } from "@/lib/domain";

export default function Home() {
  const user = useUser();
  const list = useApi<ListItem[]>("/submissions", { refreshInterval: 15_000 });
  if (!list.data) return <Loading error={list.error} />;
  return user.role === "reviewer"
    ? <Queue key={user.id} items={list.data} refresh={() => list.mutate()} />
    : <Mine items={list.data} />;
}

const STATUSES = { in_review: "To review", changes_requested: "Changes requested", approved: "Approved", rejected: "Rejected", all: "All statuses" };
const PRIORITIES = { all: "All priorities", fast: "Low", standard: "Medium", priority: "High" };
const SORTS = { due: "Due soonest", updated: "Last updated", risk: "Highest risk" };
type Sort = keyof typeof SORTS;

const latest = (a: ListItem, b: ListItem) => b.updatedAt.localeCompare(a.updatedAt);
const COMPARE: Record<Sort, (a: ListItem, b: ListItem) => number> = {
  // Only work still in review is due, so decided items follow it.
  due: (a, b) => Number(a.status !== "in_review") - Number(b.status !== "in_review") || (a.status === "in_review" ? a.dueAt.localeCompare(b.dueAt) : latest(a, b)),
  updated: latest,
  risk: (a, b) => b.riskScore - a.riskScore || a.dueAt.localeCompare(b.dueAt),
};
const DEFAULTS = { status: "in_review" as keyof typeof STATUSES, reviewer: "all", lane: "all" as keyof typeof PRIORITIES };

function Queue({ items, refresh }: { items: ListItem[]; refresh: () => Promise<unknown> }) {
  const user = useUser();
  const [filters, setFilters] = useState(DEFAULTS);
  const [sort, setSort] = useState<Sort>("due");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const { status, reviewer, lane } = filters;
  /** Low priority is the only work that can be approved in a batch. */
  const fast = status === "in_review" && lane === "fast";
  const { data: lib } = useApi<ActivePolicies>(fast ? "/policies/active" : null);
  const { data: people = [] } = useApi<Reviewers>("/reviewers");
  const needle = q.trim().toLowerCase();
  const rows = items
    .filter((i) =>
      (status === "all" || i.status === status) &&
      (reviewer === "all" || (i.assignee ?? "none") === reviewer) &&
      (lane === "all" || i.lane === lane) &&
      (!needle || `${i.title} ${partnerName(i.partnerId) ?? ""} ${LABELS[i.product]} ${LABELS[i.channel]}`.toLowerCase().includes(needle)))
    .sort(COMPARE[sort]);
  const batch = fast ? rows.filter((r) => picked.has(r.id)) : [];
  const filtered = !!needle || Object.keys(DEFAULTS).some((k) => filters[k as keyof typeof DEFAULTS] !== DEFAULTS[k as keyof typeof DEFAULTS]);
  const reviewers = {
    all: "Any reviewer", [user.id]: "Assigned to me", none: "Unassigned",
    ...Object.fromEntries(people.filter((u) => u.id !== user.id).map((u) => [u.id, u.name])),
  };
  const set = (change: Partial<typeof DEFAULTS>) => { setFilters((f) => ({ ...f, ...change })); setPicked(new Set()); };

  async function approve() {
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<{ approved: number[]; failed: { id: number; error: string }[] }>("/bulk-approve", {
        items: batch.map((b) => ({ id: b.id, version: b.currentVersion })),
      });
      setMessage({
        ok: !r.failed.length,
        text: `Approved ${r.approved.length}.` + (r.failed.length ? ` Not approved: ${r.failed.map((f) => `#${f.id} (${f.error})`).join(", ")}` : ""),
      });
      setPicked(new Set());
      await refresh();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHead title="Review queue" sub="Copy with nothing left to judge is low priority. Filter to it to approve in a batch." />
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Pick label="Status" options={STATUSES} value={status} onChange={(v) => set({ status: v as typeof status })} />
        <Pick label="Reviewer" options={reviewers} value={reviewer} onChange={(v) => set({ reviewer: v })} />
        <Pick label="Priority" options={PRIORITIES} value={lane} onChange={(v) => set({ lane: v as typeof lane })} />
        <Pick label="Sort by" options={SORTS} value={sort} onChange={(v) => setSort(v as Sort)} />
        <input className="field sm:ml-auto sm:max-w-64" type="search" placeholder="Search title, partner, product" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <p className="mb-3 text-sm text-muted">
        <span role="status">{rows.length} {rows.length === 1 ? "submission" : "submissions"}</span>
        {filtered && <button className="ml-3 cursor-pointer font-medium text-ink underline underline-offset-4" onClick={() => { set(DEFAULTS); setQ(""); }}>Clear filters</button>}
      </p>
      {message && (message.ok ? <p role="status" className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{message.text}</p> : <div className="mb-3"><ErrorNote>{message.text}</ErrorNote></div>)}
      {fast && rows.length > 0 && (
        <div className="mb-3 flex items-center gap-3 text-sm">
          <button className="btn" onClick={() => setPicked(batch.length === rows.length ? new Set() : new Set(rows.map((r) => r.id)))}>
            {batch.length === rows.length ? "Clear selection" : "Select all"}
          </button>
          <button className="btn btn-primary" disabled={!batch.length || busy} onClick={approve}>{busy ? "Approving…" : `Approve ${batch.length || ""} selected`}</button>
          <span className="text-muted">Copy is shown in full below, so you can read before approving.{lib && !lib.aiEnabled && lib.judgement > 0 && " AI is off, so the library’s judgement policies are yours to check."}</span>
        </div>
      )}
      <Table rows={rows} filtered={filtered} fast={fast} showStatus={status === "all"} picked={picked} toggle={(id) => setPicked((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; })} />
    </>
  );
}

function Pick({ label, options, value, onChange }: { label: string; options: Record<string, string>; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="max-sm:w-[calc(50%-0.25rem)]">
      <label htmlFor={id} className="mb-1 block text-xs text-muted">{label}</label>
      <select id={id} className="field sm:w-auto" value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </div>
  );
}

function Table({ rows, filtered, fast, showStatus, picked, toggle }: { rows: ListItem[]; filtered: boolean; fast: boolean; showStatus: boolean; picked: Set<number>; toggle: (id: number) => void }) {
  if (!rows.length) return <p className="panel px-4 py-12 text-center text-sm text-muted">{filtered ? "No submissions match." : "Nothing is waiting for review."}</p>;
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[900px]">
        <thead className="border-b border-line">
          <tr>
            {fast && <th className="th w-8"><span className="sr-only">Select</span></th>}
            <th className="th">Submission</th>
            {showStatus && <th className="th">Status</th>}
            <th className="th">Due</th>
            <th className="th">Priority</th>
            <th className="th text-right!">Risk</th>
            <th className="th text-right!">Findings</th>
            <th className="th">Reviewer</th>
            <th className="th">Updated</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-canvas">
              {fast && (
                <td className="td"><input type="checkbox" className="size-4 accent-brand" aria-label={`Select ${r.title}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></td>
              )}
              <td className="td">
                <Link href={`/submissions/${r.id}`} className="font-medium hover:underline">{r.title}</Link>
                <div className="mt-0.5 text-xs text-muted">
                  {LABELS[r.product]}, {LABELS[r.channel]}{r.partnerId && `, ${partnerName(r.partnerId)}`}{r.currentVersion > 1 && `, version ${r.currentVersion}`}
                </div>
                {fast && <p className="mt-2 max-w-2xl text-sm whitespace-pre-wrap">{r.body}</p>}
              </td>
              {showStatus && <td className="td"><StatusChip value={r.status} /></td>}
              <td className="td">{r.status === "in_review" ? <Due iso={r.dueAt} /> : <span className="text-muted">–</span>}</td>
              <td className="td"><PriorityChip value={r.lane} /></td>
              <td className="td text-right tabular-nums">{r.riskScore}</td>
              <td className="td text-right tabular-nums">{r.aiStatus === "pending" ? "Screening…" : r.open}</td>
              <td className="td whitespace-nowrap">{r.assignee ? r.assigneeName ?? r.assignee : <span className="text-muted">Unassigned</span>}</td>
              <td className="td whitespace-nowrap text-muted">{relative(r.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const GROUPS: [Status, string][] = [
  ["changes_requested", "Needs your changes"],
  ["in_review", "With compliance"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
];

function Mine({ items }: { items: ListItem[] }) {
  return (
    <>
      <PageHead title="My submissions" sub="Track where each piece is and what compliance needs from you.">
        <Link href="/submit" className="btn btn-primary">New submission</Link>
      </PageHead>
      {!items.length && <p className="panel px-4 py-12 text-center text-sm text-muted">No submissions yet. Send your first piece of copy for review.</p>}
      {GROUPS.map(([status, label]) => {
        const rows = items.filter((i) => i.status === status);
        if (!rows.length) return null;
        return (
          <section key={status} className="mb-8">
            <h2 className="mb-2 text-sm font-semibold">{label} <span className="font-normal text-muted">{rows.length}</span></h2>
            <ul className="panel divide-y divide-line">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <Link href={`/submissions/${r.id}`} className="font-medium hover:underline">{r.title}</Link>
                    <div className="mt-0.5 text-xs text-muted">{LABELS[r.product]}, {LABELS[r.channel]}, version {r.currentVersion}</div>
                  </div>
                  <div className="text-muted">
                    {status === "in_review" ? <>Decision due <Due iso={r.dueAt} /></> : status === "changes_requested" ? <Link className="btn" href={`/submissions/${r.id}`}>Revise</Link> : r.decidedAt && relative(r.decidedAt)}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
