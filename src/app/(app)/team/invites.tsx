"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { api, type Team } from "@/components/client";
import { ErrorNote, day } from "@/components/ui";
import { partnerName, roleLabel } from "@/lib/domain";
import { RolePicker, type Kind } from "./role-picker";

type Created = { token: string; email: string; expiresAt: string };

export function InviteForm({ close, refresh }: { close: () => void; refresh: () => Promise<unknown> }) {
  const [email, setEmail] = useState("");
  const [kind, setKind] = useState<Kind>("internal");
  const [partnerId, setPartnerId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Created | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      setMade(await api<Created>("/invites", { email, kind, partnerId: kind === "corporate_affiliate" ? partnerId || null : null }));
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <section className="panel mb-8 p-4" aria-labelledby="invite">
      <h2 id="invite" className="text-sm font-semibold">Invite someone</h2>
      {made ? <Link made={made} again={() => { setMade(null); setEmail(""); }} close={close} /> : (
        <form onSubmit={send} className="mt-3 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-72"><label htmlFor="invite-email" className="mb-1 block text-xs text-muted">Email</label>
              <input id="invite-email" type="email" required autoFocus maxLength={254} className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <RolePicker id="invite" kind={kind} setKind={setKind} partnerId={partnerId} setPartnerId={setPartnerId} />
            <button className="btn btn-primary" disabled={busy}>{busy ? "Creating…" : "Create invite link"}</button>
            <button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button>
          </div>
          <ErrorNote>{error}</ErrorNote>
        </form>
      )}
    </section>
  );
}

function Link({ made, again, close }: { made: Created; again: () => void; close: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const url = `${window.location.origin}/signup?invite=${made.token}`;
  const copy = () => navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false));
  return (
    <div className="mt-2 space-y-3 text-sm">
      <p className="text-muted">Send this link to <span className="text-ink">{made.email}</span>. Obsequio doesn’t email it for you. It works once, until {day(made.expiresAt)}, and won’t be shown again.</p>
      <div className="flex gap-2">
        <input readOnly aria-label="Invite link" className="field font-mono text-xs!" value={url} onFocus={(e) => e.target.select()} />
        <button className="btn gap-1.5" onClick={copy}>{copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}{copied ? "Copied" : "Copy"}</button>
      </div>
      {copied === false && <ErrorNote>Couldn’t copy. Select the link and copy it yourself.</ErrorNote>}
      <div className="flex gap-2"><button className="btn" onClick={again}>Invite someone else</button><button className="btn" onClick={close}>Done</button></div>
    </div>
  );
}

export function PendingInvites({ invites, refresh }: { invites: Team["invites"]; refresh: () => Promise<unknown> }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function cancel(id: number) {
    setBusy(true);
    setError("");
    await api(`/invites/${id}/cancel`, {}).catch((e: Error) => setError(e.message));
    await refresh();
    setBusy(false);
  }
  return (
    <section aria-labelledby="team-invites">
      <h2 id="team-invites" className="text-sm font-semibold">Invited <span className="ml-1 font-normal text-muted tabular-nums">{invites.length}</span></h2>
      <p className="mt-0.5 mb-2 text-sm text-muted">They haven’t joined yet. Lost the link? Invite the same address again for a new one.</p>
      <ErrorNote>{error}</ErrorNote>
      <ul className="panel divide-y divide-line">
        {invites.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">{i.email}</p>
              <p className="mt-0.5 text-xs text-muted">{roleLabel(i)}{i.partnerId && `, ${partnerName(i.partnerId)}`}. {new Date(i.expiresAt) < new Date() ? "Expired" : "Expires"} {day(i.expiresAt)}</p>
            </div>
            <button className="btn" disabled={busy} aria-label={`Cancel invite for ${i.email}`} onClick={() => cancel(i.id)}>Cancel invite</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
