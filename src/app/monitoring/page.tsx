"use client";
import Link from "next/link";
import { useState } from "react";
import { api, useApi, useUser, type MonitorItem } from "@/components/client";
import { Diff } from "@/components/copy";
import { ReviewerOnly } from "@/components/shell";
import { Chip, ErrorNote, Loading, PageHead, SeverityChip, relative } from "@/components/ui";
import { LABELS, partnerName } from "@/lib/domain";

const RESULT = {
  match: ["bg-brand-soft text-brand", "Matches approval"],
  drift: ["bg-medium-soft text-medium", "Wording changed"],
  violation: ["bg-high-soft text-high", "New violation"],
} as const;

export default function Page() {
  return <ReviewerOnly><Monitoring /></ReviewerOnly>;
}

function Monitoring() {
  const { data, error, mutate } = useApi<MonitorItem[]>("/monitoring");
  const [openId, setOpenId] = useState<number | null>(null);
  if (!data) return <Loading error={error} />;
  const rank = (i: MonitorItem) => (i.lastCheck ? { violation: 0, drift: 1, match: 3 }[i.lastCheck.result] : i.partnerId ? 2 : 4);
  const rows = [...data].sort((a, b) => rank(a) - rank(b));
  return (
    <>
      <PageHead title="Live monitoring" sub="Check that what partners publish is still what you approved. Paste the live copy to compare it and screen anything that changed." />
      <ul className="panel divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="p-4">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <div className="mr-auto">
                <Link href={`/submissions/${r.id}`} className="font-medium hover:underline">{r.title}</Link>
                <div className="mt-0.5 text-xs text-muted">{partnerName(r.partnerId) ?? "In-house"}, {LABELS[r.channel]}, version {r.currentVersion}</div>
              </div>
              {r.lastCheck ? <><span className="text-xs text-muted">Checked {relative(r.lastCheck.createdAt)}</span><Chip className={RESULT[r.lastCheck.result][0]}>{RESULT[r.lastCheck.result][1]}</Chip></> : <span className="text-xs text-muted">Never checked</span>}
              <button className="btn" aria-expanded={openId === r.id} onClick={() => setOpenId(openId === r.id ? null : r.id)}>{openId === r.id ? "Close" : "Check"}</button>
            </div>
            {openId === r.id && <Check item={r} refresh={() => mutate()} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function Check({ item, refresh }: { item: MonitorItem; refresh: () => Promise<unknown> }) {
  const user = useUser();
  const { data } = useApi<{ versions: { body: string }[] }>(`/submissions/${item.id}`);
  const [live, setLive] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (path: string, body: unknown) => {
    setBusy(true);
    setError("");
    try {
      await api(user, path, body);
      setLive("");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const last = item.lastCheck;
  const approved = data?.versions.at(-1)?.body;
  return (
    <div className="mt-4 grid gap-6 border-t border-line pt-4 lg:grid-cols-2">
      <form onSubmit={(e) => { e.preventDefault(); run(`/submissions/${item.id}/live-check`, { body: live }); }}>
        <label className="mb-1 block text-sm font-medium" htmlFor={`live-${item.id}`}>Live copy</label>
        <textarea id={`live-${item.id}`} className="field min-h-32" required maxLength={20000} value={live} onChange={(e) => setLive(e.target.value)} placeholder="Paste the text currently on the partner's page" />
        <button className="btn btn-primary mt-2" disabled={busy || !live.trim()}>Compare</button>
        <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
      </form>
      {last && last.result !== "match" && approved && (
        <div className="space-y-4">
          <div><h3 className="mb-1 text-sm font-medium">Changed since approval</h3><Diff before={approved} after={last.liveBody} /></div>
          {last.findings.map((f, i) => (
            <div key={i} className="text-sm"><span className="mr-2 font-medium">{f.title}</span><SeverityChip value={f.severity} /><p className="mt-1 text-muted">{f.rationale} ({f.citation})</p></div>
          ))}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(`/submissions/${item.id}/revoke`, { reason }); }}>
            <input className="field" required maxLength={2000} aria-label="Reason for revoking" placeholder="What does the partner need to fix?" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button className="btn btn-danger" disabled={busy || !reason.trim()}>Revoke approval</button>
          </form>
        </div>
      )}
      {last?.result === "match" && <p className="text-sm text-brand">The last check matched the approved copy.</p>}
    </div>
  );
}
