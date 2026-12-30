"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi, useUser, type AuditItem } from "@/components/client";
import { ReviewerOnly } from "@/components/shell";
import { ErrorNote, Loading, PageHead, dateTime } from "@/components/ui";
import { partnerName, userName } from "@/lib/domain";

export default function Page() {
  return <ReviewerOnly><Audit /></ReviewerOnly>;
}

function Audit() {
  const user = useUser();
  const { data, error } = useApi<AuditItem[]>("/audit");
  const [q, setQ] = useState("");
  const [problem, setProblem] = useState("");
  if (!data) return <Loading error={error} />;
  const needle = q.trim().toLowerCase();
  const rows = data.filter((r) => `${r.title} ${userName(r.actor)} ${r.type.replaceAll("_", " ")} ${partnerName(r.partnerId) ?? ""}`.toLowerCase().includes(needle));

  async function download() {
    setProblem("");
    const r = await fetch("/api/audit.csv", { headers: { "x-demo-user": user.id } }).catch(() => null);
    if (!r?.ok) return setProblem("The export failed. Try again.");
    const url = URL.createObjectURL(await r.blob());
    Object.assign(document.createElement("a"), { href: url, download: "clearpath-audit.csv" }).click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <PageHead title="Audit log" sub="Every submission, judgement, and decision, with who and when. Entries can't be edited or deleted.">
        <div className="flex gap-2">
          <input className="field w-60" type="search" placeholder="Search" aria-label="Search the log" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn" onClick={download}>Export all (CSV)</button>
        </div>
      </PageHead>
      <ErrorNote>{problem}</ErrorNote>
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[720px]">
          <thead className="border-b border-line"><tr><th className="th">Time</th><th className="th">Person</th><th className="th">Action</th><th className="th">Submission</th><th className="th">Detail</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.slice(0, 200).map((r) => (
              <tr key={r.id}>
                <td className="td whitespace-nowrap text-muted tabular-nums">{dateTime(r.at)}</td>
                <td className="td whitespace-nowrap">{userName(r.actor)}</td>
                <td className="td whitespace-nowrap first-letter:uppercase">{r.type.replaceAll("_", " ")}</td>
                <td className="td"><Link href={`/submissions/${r.submissionId}`} className="hover:underline">{r.title}</Link> <span className="text-muted">v{r.version}</span></td>
                <td className="td max-w-md text-muted">{r.type === "assigned" ? userName(r.detail) : r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 200 && <p className="mt-2 text-xs text-muted">Showing the latest 200 of {rows.length}. The export has all of them.</p>}
    </>
  );
}
