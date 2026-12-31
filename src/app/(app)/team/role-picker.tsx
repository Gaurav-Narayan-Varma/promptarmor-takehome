import { COMPANIES, LABELS, MEMBER_TYPES, type MemberType } from "@/lib/domain";

export type Kind = "reviewer" | MemberType;
export const KINDS: Kind[] = ["reviewer", ...MEMBER_TYPES];

export function RolePicker({ id, kind, setKind, partnerId, setPartnerId, autoFocus }: {
  id: string; kind: Kind; setKind: (k: Kind) => void; partnerId: string; setPartnerId: (p: string) => void; autoFocus?: boolean;
}) {
  return (
    <>
      <div className="max-sm:w-full"><label htmlFor={`kind-${id}`} className="mb-1 block text-xs text-muted">Role</label>
        <select id={`kind-${id}`} autoFocus={autoFocus} className="field sm:w-auto" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <option key={k} value={k}>{LABELS[k]}</option>)}</select></div>
      {kind === "corporate_affiliate" && (
        <div className="max-sm:w-full"><label htmlFor={`company-${id}`} className="mb-1 block text-xs text-muted">Company</label>
          <select id={`company-${id}`} required className="field sm:w-auto" value={partnerId} onChange={(e) => setPartnerId(e.target.value)}><option value="">Choose a company</option>{COMPANIES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      )}
    </>
  );
}
