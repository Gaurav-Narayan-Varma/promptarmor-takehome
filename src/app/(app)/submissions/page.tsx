"use client";
import Link from "next/link";
import { useState } from "react";
import { api, useApi, useUser, type ActivePolicies, type ListItem } from "@/components/client";
import { Due, ErrorNote, LaneChip, Loading, PageHead, StatusChip, relative } from "@/components/ui";
import { LABELS, partnerName, userName, type Status } from "@/lib/domain";

export default function Home() {
  const user = useUser();
  const list = useApi<ListItem[]>("/submissions", { refreshInterval: 15_000 });
  if (!list.data) return <Loading error={list.error} />;
  return user.role === "reviewer"
    ? <Queue key={user.id} items={list.data} refresh={() => list.mutate()} />
    : <Mine items={list.data} />;
}

type View = "all" | "mine" | "fast" | "decided";

function Queue({ items, refresh }: { items: ListItem[]; refresh: () => Promise<unknown> }) {
  const user = useUser();
  const [view, setView] = useState<View>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: lib } = useApi<ActivePolicies>(view === "fast" ? "/policies/active" : null);
  const queue = items.filter((i) => i.status === "in_review");
  const views: Record<View, [string, ListItem[]]> = {
    all: ["To review", queue],
    mine: ["Assigned to me", queue.filter((i) => i.assignee === user.id)],
    fast: ["Fast lane", queue.filter((i) => i.lane === "fast")],
    decided: ["Decided", items.filter((i) => i.status !== "in_review").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))],
  };
  const needle = q.trim().toLowerCase();
  const rows = views[view][1].filter((i) => !needle || `${i.title} ${partnerName(i.partnerId) ?? ""} ${LABELS[i.product]} ${LABELS[i.channel]}`.toLowerCase().includes(needle));
  const batch = view === "fast" ? rows.filter((r) => picked.has(r.id)) : [];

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
      <PageHead title="Review queue" sub="Soonest due first. Copy with nothing left to judge goes to the fast lane, where you can approve it in a batch." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex max-w-full gap-0.5 overflow-x-auto rounded-[10px] bg-subtle p-1">
          {(Object.keys(views) as View[]).map((v) => (
            <button key={v} aria-pressed={view === v} onClick={() => { setView(v); setPicked(new Set()); }}
              className="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted hover:text-ink aria-pressed:bg-selected aria-pressed:text-ink aria-pressed:shadow-xs">
              {views[v][0]} <span className="ml-1 font-normal tabular-nums">{views[v][1].length}</span>
            </button>
          ))}
        </div>
        <input className="field ml-auto max-w-64" type="search" placeholder="Search title, partner, product" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {message && (message.ok ? <p role="status" className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{message.text}</p> : <div className="mb-3"><ErrorNote>{message.text}</ErrorNote></div>)}
      {view === "fast" && rows.length > 0 && (
        <div className="mb-3 flex items-center gap-3 text-sm">
          <button className="btn" onClick={() => setPicked(batch.length === rows.length ? new Set() : new Set(rows.map((r) => r.id)))}>
            {batch.length === rows.length ? "Clear selection" : "Select all"}
          </button>
          <button className="btn btn-primary" disabled={!batch.length || busy} onClick={approve}>{busy ? "Approving…" : `Approve ${batch.length || ""} selected`}</button>
          <span className="text-muted">Copy is shown in full below, so you can read before approving.{lib && !lib.aiEnabled && lib.judgement > 0 && " AI is off, so the library’s judgement policies are yours to check."}</span>
        </div>
      )}
      <Table rows={rows} view={view} picked={picked} toggle={(id) => setPicked((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; })} />
    </>
  );
}

function Table({ rows, view, picked, toggle }: { rows: ListItem[]; view: View; picked: Set<number>; toggle: (id: number) => void }) {
  if (!rows.length) return <p className="panel px-4 py-12 text-center text-sm text-muted">Nothing here right now.</p>;
  const decided = view === "decided";
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[820px]">
        <thead className="border-b border-line">
          <tr>
            {view === "fast" && <th className="th w-8"><span className="sr-only">Select</span></th>}
            <th className="th">Submission</th>
            <th className="th">{decided ? "Decided" : "Due"}</th>
            <th className="th">{decided ? "Status" : "Lane"}</th>
            <th className="th text-right!">Risk</th>
            <th className="th text-right!">Findings</th>
            <th className="th">Reviewer</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-canvas">
              {view === "fast" && (
                <td className="td"><input type="checkbox" className="size-4 accent-brand" aria-label={`Select ${r.title}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></td>
              )}
              <td className="td">
                <Link href={`/submissions/${r.id}`} className="font-medium hover:underline">{r.title}</Link>
                <div className="mt-0.5 text-xs text-muted">
                  {LABELS[r.product]}, {LABELS[r.channel]}{r.partnerId && `, ${partnerName(r.partnerId)}`}{r.currentVersion > 1 && `, version ${r.currentVersion}`}
                </div>
                {view === "fast" && <p className="mt-2 max-w-2xl text-sm whitespace-pre-wrap">{r.body}</p>}
              </td>
              <td className="td">{decided ? r.decidedAt && relative(r.decidedAt) : <Due iso={r.dueAt} />}</td>
              <td className="td">{decided ? <StatusChip value={r.status} /> : <LaneChip value={r.lane} />}</td>
              <td className="td text-right tabular-nums">{r.riskScore}</td>
              <td className="td text-right tabular-nums">{r.aiStatus === "pending" ? "Screening…" : r.open}</td>
              <td className="td whitespace-nowrap">{r.assignee ? userName(r.assignee) : <span className="text-muted">Unassigned</span>}</td>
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
