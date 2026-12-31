"use client";
import { useState } from "react";
import { api, useApi, useUser, type Team } from "@/components/client";
import { Chip, ErrorNote, Loading, PageHead, day } from "@/components/ui";
import { COMPANIES, LABELS, MEMBER_TYPES, WORKSPACE, partnerName, type MemberType } from "@/lib/domain";

type Member = Team["members"][number];
type Kind = "reviewer" | MemberType;
const KINDS: Kind[] = ["reviewer", ...MEMBER_TYPES];
const GROUPS: Record<Kind, [string, string]> = {
  reviewer: ["Compliance", "Review every submission, decide on it, and look after the library."],
  internal: ["Internal marketers", `Work for ${WORKSPACE}. They see their own submissions, and can send copy on a partner’s behalf.`],
  corporate_affiliate: ["Corporate affiliates", "Work for a partner company. They see everything from that company and nothing from any other."],
  independent_affiliate: ["Independent affiliates", "Promote products on their own account. They see only their own submissions. New accounts start here."],
};
const kindOf = (m: Member): Kind => m.type ?? (m.role === "reviewer" ? "reviewer" : "independent_affiliate");

export default function Page() {
  const user = useUser();
  const { data, error, mutate } = useApi<Team>("/team");
  if (!data) return <Loading error={error} />;
  const everyone = user.role === "reviewer" || user.type === "internal";
  const owner = data.members.find((m) => m.owner);
  return (
    <>
      <PageHead title="Team" sub={`Everyone here is in the ${data.workspace} workspace. ${user.owner ? "You’re the owner, so you decide who does what." : `${owner?.name ?? "The owner"} is the owner and can change what people do.`}${everyone ? "" : user.type === "corporate_affiliate" ? " You see the owner and people from your company." : " You see only the owner and yourself."}`} />
      <div className="space-y-8">
        {KINDS.map((kind) => {
          const members = data.members.filter((m) => kindOf(m) === kind);
          if (!members.length && !everyone) return null;
          const [title, text] = GROUPS[kind];
          return (
            <section key={kind} aria-labelledby={`team-${kind}`}>
              <h2 id={`team-${kind}`} className="text-sm font-semibold">{title}{everyone && <span className="ml-1 font-normal text-muted tabular-nums">{members.length}</span>}</h2>
              <p className="mt-0.5 mb-2 text-sm text-muted">{text}</p>
              {members.length ? <ul className="panel divide-y divide-line">{members.map((m) => <Row key={m.id} m={m} refresh={mutate} />)}</ul>
                : <p className="panel px-4 py-3 text-sm text-muted">Nobody yet.</p>}
            </section>
          );
        })}
        {data.changes.length > 0 && (
          <section aria-labelledby="team-changes">
            <h2 id="team-changes" className="mb-2 text-sm font-semibold">Recent changes</h2>
            <ul className="panel divide-y divide-line">
              {data.changes.map((c) => <li key={c.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm"><span>{c.detail}</span><span className="text-muted">{c.actor}, {day(c.at)}</span></li>)}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

function Row({ m, refresh }: { m: Member; refresh: () => Promise<unknown> }) {
  const user = useUser();
  const [editing, setEditing] = useState(false);
  return (
    <li className="px-4 py-3 text-sm">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2"><span className="font-medium break-words">{m.name}</span>{m.owner && <Chip className="bg-ok-soft text-ok">Owner</Chip>}{m.id === user.id && <span className="text-xs text-muted">You</span>}</p>
          <p className="mt-0.5 text-xs break-words text-muted">{m.type === "corporate_affiliate" && `${partnerName(m.partnerId)}, `}{m.email}, joined {day(m.joinedAt)}</p>
        </div>
        {user.owner && !m.owner && !editing && <button className="btn" aria-label={`Change role for ${m.name}`} onClick={() => setEditing(true)}>Change role</button>}
      </div>
      {editing && <Edit m={m} close={() => setEditing(false)} refresh={refresh} />}
    </li>
  );
}

function Edit({ m, close, refresh }: { m: Member; close: () => void; refresh: () => Promise<unknown> }) {
  const [kind, setKind] = useState(kindOf(m));
  const [partnerId, setPartnerId] = useState(m.partnerId ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/team/${m.id}`, { kind, partnerId: kind === "corporate_affiliate" ? partnerId || null : null });
      close();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="mt-3 space-y-3 border-t border-line pt-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="max-sm:w-full"><label htmlFor={`kind-${m.id}`} className="mb-1 block text-xs text-muted">Role</label>
          <select id={`kind-${m.id}`} autoFocus className="field sm:w-auto" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <option key={k} value={k}>{LABELS[k]}</option>)}</select></div>
        {kind === "corporate_affiliate" && (
          <div className="max-sm:w-full"><label htmlFor={`company-${m.id}`} className="mb-1 block text-xs text-muted">Company</label>
            <select id={`company-${m.id}`} required className="field sm:w-auto" value={partnerId} onChange={(e) => setPartnerId(e.target.value)}><option value="">Choose a company</option>{COMPANIES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        )}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button>
      </div>
      <p className="text-xs text-muted">{GROUPS[kind][1]}{m.role === "reviewer" && kind !== "reviewer" && " Open work assigned to them goes back to unassigned."}</p>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}
