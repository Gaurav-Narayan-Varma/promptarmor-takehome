"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CHANNELS, LABELS, PRODUCTS, type Channel, type Product, type Severity } from "@/lib/domain";
import { WORDING } from "@/lib/wording";
import { inScope, requiresWording, scan, type Basis, type Check, type Policy, type PolicySource, type PolicyStatus } from "@/lib/rules";
import { SOURCES, sourceOf } from "@/lib/sources";
import { api, useApi, type ListItem, type PolicyDetail } from "./client";
import { MarkedCopy } from "./copy";
import { CHECK_LABEL, SOURCE_LABEL, STATUS_LABEL } from "./policy";
import { ReviewerOnly } from "./shell";
import { ErrorNote, Loading, PageHead, dateTime, day } from "./ui";

const BLANK: Policy = {
  id: "new", version: 0, status: "active", source: "company", severity: "medium", title: "", requirement: "", suggestion: "", citation: "",
  products: [], channels: [], check: "flag", phrases: [], basis: [],
};

export function PolicyPage({ id }: { id: string }) {
  return <ReviewerOnly>{id === "new" ? <Editor policy={BLANK} /> : <Existing id={id} />}</ReviewerOnly>;
}

function Existing({ id }: { id: string }) {
  // No refetch on focus: it would throw away what someone is typing.
  const { data, error, mutate } = useApi<PolicyDetail>(`/policies/${id}`, { revalidateOnFocus: false });
  if (!data) return <Loading error={error} />;
  return <Editor key={data.policy.version} policy={data.policy} detail={data} reload={mutate} />;
}

const CHECKS: [Exclude<Check, "built_in">, string, string][] = [
  ["flag", `${CHECK_LABEL.flag}: flag these phrases`, "Raises an issue when the copy uses one of them."],
  ["require", `${CHECK_LABEL.require}: require this wording`, "Raises an issue when none of them appear."],
  ["judgement", CHECK_LABEL.judgement, "AI reads the policy and decides if the copy breaks it. When AI is off, the reviewer gets a checklist."],
];
const label = "mb-1 block text-sm font-medium";

function Editor({ policy, detail, reload }: { policy: Policy; detail?: PolicyDetail; reload?: () => Promise<unknown> }) {
  const router = useRouter();
  const [p, setP] = useState(policy);
  const [phrases, setPhrases] = useState(policy.phrases.join("\n"));
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (o: Partial<Policy>) => setP((v) => ({ ...v, ...o }));
  const locked = !!detail?.locked;
  const wording = p.check === "flag" || p.check === "require";
  const draft = useMemo<Policy>(() => ({ ...p, phrases: wording ? [...new Set(phrases.split("\n").map((x) => x.trim()).filter(Boolean))] : [] }), [p, phrases, wording]);
  const dirty = JSON.stringify(draft) !== JSON.stringify({ ...policy });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      // The server owns the id and version, and ignores anything else.
      const r = await api<{ id: string }>(detail ? `/policies/${policy.id}` : "/policies", detail ? { policy: draft, expectedVersion: policy.version, note } : { policy: draft });
      if (reload) await reload();
      else router.replace(`/library/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  return (
    <>
      <Link href="/library" className="text-sm text-muted hover:underline">Back to library</Link>
      <div className="mt-2"><PageHead title={detail ? policy.title : "Add a policy"} sub={detail ? `Version ${policy.version}. ${policy.citation}` : "Add a regulatory standard or a policy of your own."} /></div>
      {locked && <p className="mb-4 rounded-lg bg-low-soft px-3 py-2 text-sm text-low">This policy protects the screening itself, so it can’t be changed or turned off.</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_400px]">
        <form onSubmit={save} className="panel p-5">
          <fieldset disabled={locked || busy} className="space-y-5">
            <div><label className={label} htmlFor="p-title">Title</label>
              <input id="p-title" className="field" required maxLength={120} placeholder="What a reviewer sees when it’s broken" value={p.title} onChange={(e) => set({ title: e.target.value })} /></div>
            <div className="grid gap-5 sm:grid-cols-3">
              <Select id="p-source" name="Type" value={p.source} options={SOURCE_LABEL} onChange={(source) => set({ source: source as PolicySource })} />
              <Select id="p-severity" name="Severity" value={p.severity} options={{ high: "High", medium: "Medium", low: "Low" }} onChange={(severity) => set({ severity: severity as Severity })} />
              <Select id="p-status" name="Status" value={p.status} options={STATUS_LABEL} onChange={(status) => set({ status: status as PolicyStatus })} />
            </div>
            <div><label className={label} htmlFor="p-citation">{p.source === "regulation" ? "Regulation" : "Policy reference"}</label>
              <input id="p-citation" className="field" required maxLength={200} placeholder={p.source === "regulation" ? "Reg Z, 12 CFR § 1026.24" : "ClearPath policy MKT-10"} value={p.citation} onChange={(e) => set({ citation: e.target.value })} /></div>
            <div><label className={label} htmlFor="p-requirement">What it requires</label>
              <textarea id="p-requirement" className="field min-h-28 leading-6" required maxLength={2000} aria-describedby="p-requirement-hint" value={p.requirement} onChange={(e) => set({ requirement: e.target.value })} />
              <p id="p-requirement-hint" className="mt-1 text-xs text-muted">AI screening applies this text as written, so be specific about what is and isn’t allowed.</p></div>
            <div><label className={label} htmlFor="p-suggestion">Suggested fix</label>
              <textarea id="p-suggestion" className="field min-h-16 leading-6" required maxLength={1000} placeholder="Wording a marketer can use instead" value={p.suggestion} onChange={(e) => set({ suggestion: e.target.value })} /></div>

            <LawPicker value={p.basis} onChange={(basis) => set({ basis })} />

            {policy.check === "built_in" ? (
              <BuiltIn id={policy.id} />
            ) : (
              <fieldset>
                <legend className={label}>How it’s checked</legend>
                <div className="space-y-2">
                  {CHECKS.map(([value, name, hint]) => (
                    <label key={value} className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 text-sm has-checked:border-brand">
                      <input type="radio" name="check" className="mt-0.5 accent-brand" checked={p.check === value} onChange={() => set({ check: value })} />
                      <span><span className="block font-medium">{name}</span><span className="text-muted">{hint}</span></span>
                    </label>
                  ))}
                </div>
                {wording && (
                  <div className="mt-4"><label className={label} htmlFor="p-phrases">Phrases, one per line</label>
                    <textarea id="p-phrases" className="field min-h-24 leading-6" required value={phrases} onChange={(e) => setPhrases(e.target.value)} />
                    <p className="mt-1 text-xs text-muted">Whole words only. Capitals don’t matter.</p></div>
                )}
              </fieldset>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <Scope name="Products" all={PRODUCTS} value={p.products} onToggle={(x: Product) => set({ products: toggle(p.products, x) })} />
              <Scope name="Channels" all={CHANNELS} value={p.channels} onToggle={(x: Channel) => set({ channels: toggle(p.channels, x) })} />
            </div>

            {!locked && (
              <div className="space-y-4 border-t border-line pt-5">
                {detail && <div><label className={label} htmlFor="p-note">Why are you changing it?</label>
                  <input id="p-note" className="field" required maxLength={500} placeholder="Kept in the policy’s history" value={note} onChange={(e) => setNote(e.target.value)} /></div>}
                <ErrorNote>{error}</ErrorNote>
                <div className="flex flex-wrap items-center gap-3">
                  <button className="btn btn-primary" disabled={busy || !dirty}>{busy ? "Saving…" : detail ? "Save changes" : p.status === "active" ? "Add to library" : "Save policy"}</button>
                  {(p.status === "active" || policy.status === "active") && <span className="text-sm text-muted">Open submissions it applies to will be screened again.</span>}
                </div>
              </div>
            )}
          </fieldset>
        </form>
        <div className="space-y-4">
          {detail && detail.basis.length > 0 && <Law detail={detail} reload={reload!} />}
          <Impact policy={draft} />
          {detail && <VersionList detail={detail} />}
        </div>
      </div>
    </>
  );
}

function Select({ id, name, value, options, onChange }: { id: string; name: string; value: string; options: Record<string, string>; onChange: (v: string) => void }) {
  return (
    <div><label className={label} htmlFor={id}>{name}</label>
      <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)}>{Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
  );
}

function Scope<T extends string>({ name, all, value, onToggle }: { name: string; all: readonly T[]; value: T[]; onToggle: (x: T) => void }) {
  return (
    <fieldset>
      <legend className={label}>{name}</legend>
      <p className="mb-2 text-xs text-muted">{value.length ? "Only the ones ticked" : "Applies to all. Tick some to limit it."}</p>
      <div className="space-y-1.5 text-sm">
        {all.map((x) => <label key={x} className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="accent-brand" checked={value.includes(x)} onChange={() => onToggle(x)} />{LABELS[x]}</label>)}
      </div>
    </fieldset>
  );
}

function BuiltIn({ id }: { id: string }) {
  const wording = WORDING[id];
  return (
    <div>
      <p className={label}>How it’s checked</p>
      {wording && (
        <div className="rounded-lg border border-line p-3 text-sm">
          <p className="font-medium">{CHECK_LABEL.built_in}</p>
          <p className="mt-1 text-muted">{requiresWording(id) ? "Flags copy that has none of these" : "Flags copy that uses any of these"}</p>
          <ul className="mt-2 space-y-2">
            {wording.groups.map((g) => (
              <li key={g[0]} className="flex flex-wrap gap-1.5">{g.map((x) => <span key={x} className="rounded-md bg-subtle px-2 py-0.5">{x}</span>)}</li>
            ))}
          </ul>
          {wording.unless && <p className="mt-3"><span className="font-medium">Not flagged if</span> {wording.unless.text}.</p>}
          {wording.note && <p className="mt-2 text-muted">{wording.note}</p>}
        </div>
      )}
      <p className="mt-2 text-xs text-muted">This check is built in, so its wording can’t be edited. You can change everything else about the policy. To flag other wording, add another policy. When AI is on, it also looks for copy that breaks the policy in different words.</p>
    </div>
  );
}

const LAWS = Object.entries(Object.groupBy(SOURCES, (s) => s.law));

function LawPicker({ value, onChange }: { value: Basis[]; onChange: (v: Basis[]) => void }) {
  const edit = (i: number, o: Partial<Basis>) => onChange(value.map((b, j) => (j === i ? { ...b, ...o } : b)));
  return (
    <fieldset>
      <legend className={label}>Law it rests on</legend>
      <p className="mb-2 text-xs text-muted">Quote the official text word for word. You’ll be told if that law changes.</p>
      <div className="space-y-3">
        {value.map((b, i) => (
          <div key={i} className="space-y-2 rounded-lg border border-line p-3">
            <div className="flex gap-2">
              <select className="field" aria-label={`Law ${i + 1}`} required value={b.sourceId} onChange={(e) => edit(i, { sourceId: e.target.value })}>
                <option value="" disabled>Choose a law</option>
                {LAWS.map(([law, list]) => <optgroup key={law} label={law}>{list!.map((s) => <option key={s.id} value={s.id}>{s.citation}</option>)}</optgroup>)}
              </select>
              <button type="button" className="btn shrink-0" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remove law ${i + 1}`}>Remove</button>
            </div>
            <textarea className="field min-h-20 leading-6" aria-label={`Passage from law ${i + 1}`} required minLength={20} maxLength={2000} value={b.quote} onChange={(e) => edit(i, { quote: e.target.value })} />
          </div>
        ))}
      </div>
      {value.length < 8 && <button type="button" className="btn mt-3" onClick={() => onChange([...value, { sourceId: "", quote: "" }])}>Add a law</button>}
    </fieldset>
  );
}

function Law({ detail, reload }: { detail: PolicyDetail; reload: () => Promise<unknown> }) {
  const { policy, basis } = detail;
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/policies/${policy.id}/confirm`, { version: policy.version, lawIds: policy.lawChanged, note });
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <section className="panel p-4 text-sm">
      <h2 className="font-semibold">What the law says</h2>
      {policy.lawChanged.length > 0 && (
        <form onSubmit={confirm} className="mt-3 rounded-lg bg-high-soft p-3 text-high">
          <p>This law changed since the policy was last checked. Compare the text, then edit the policy if it no longer fits.</p>
          <label htmlFor="p-confirm" className="mt-3 mb-1 block font-medium">What did you check?</label>
          <input id="p-confirm" className="field text-ink" required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn mt-3" disabled={busy}>{busy ? "Saving…" : "Mark as checked"}</button>
          {error && <p role="alert" className="mt-2">{error}</p>}
        </form>
      )}
      <ul className="mt-3 space-y-4">
        {basis.map((b, i) => (
          <li key={i}>
            <Link href={`/library/laws/${b.sourceId}`} className="font-medium hover:underline">{sourceOf(b.sourceId)?.citation ?? b.sourceId}</Link>
            {policy.lawChanged.includes(b.sourceId) && <span className="ml-2 text-xs font-medium text-high">Changed</span>}
            <blockquote className="mt-1 border-l-2 border-line-strong pl-3 leading-6 text-muted">{b.quote}</blockquote>
            {!b.found ? <p className="mt-1 text-xs font-medium text-high">This passage is no longer in the official text.</p>
              : b.checkedAt && <p className="mt-1 text-xs text-muted">Matches the official text, checked {day(b.checkedAt)}</p>}
          </li>
        ))}
      </ul>
      {detail.reviews.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-line pt-3 text-xs text-muted">
          {detail.reviews.map((r) => <li key={r.id}>{r.actorName ?? r.actor} checked this after the law changed, {dateTime(r.createdAt)}: {r.note}</li>)}
        </ul>
      )}
    </section>
  );
}

/** Shows what the policy would do, before it does it. */
function Impact({ policy }: { policy: Policy }) {
  const { data } = useApi<ListItem[]>("/submissions");
  const [sample, setSample] = useState("");
  const live = useMemo(() => ({ ...policy, status: "active" as const }), [policy]);
  const covered = (data ?? []).filter((s) => s.status === "in_review" && inScope(live, s));
  const hits = covered.filter((s) => scan(s, [live]).length);
  const tried = useMemo(() => scan({ body: sample, product: "personal_loan", channel: "landing_page" }, [{ ...live, products: [], channels: [] }]), [sample, live]);
  if (policy.check === "judgement")
    return (
      <section className="panel p-4 text-sm">
        <h2 className="font-semibold">In the queue now</h2>
        <p className="mt-2 text-muted">This would apply to {covered.length} open {covered.length === 1 ? "submission" : "submissions"}. There’s no preview, because AI reads each one.</p>
      </section>
    );
  const ready = policy.check === "built_in" || policy.phrases.length > 0;
  return (
    <section className="panel p-4 text-sm">
      <h2 className="font-semibold">In the queue now</h2>
      {!ready ? <p className="mt-2 text-muted">Add a phrase to see what it would flag.</p> : (
        <>
          <p className="mt-2 text-muted" role="status">Flags {hits.length} of {covered.length} open {covered.length === 1 ? "submission" : "submissions"} it applies to.</p>
          <ul className="mt-2 space-y-1.5">{hits.slice(0, 5).map((s) => <li key={s.id}><Link href={`/submissions/${s.id}`} className="hover:underline">{s.title}</Link></li>)}</ul>
          {hits.length > 5 && <p className="mt-1.5 text-muted">And {hits.length - 5} more</p>}
        </>
      )}
      <label htmlFor="p-try" className="mt-5 mb-1 block font-semibold">Try it on some copy</label>
      <textarea id="p-try" className="field min-h-20 leading-6" maxLength={5000} value={sample} onChange={(e) => setSample(e.target.value)} />
      {sample.trim() && ready && (
        <div className="mt-3" aria-live="polite">
          <p className={`mb-2 font-medium ${tried.length ? "text-high" : "text-ok"}`}>{!tried.length ? "Passes" : tried[0].quote ? "Flagged" : "Flagged: required wording is missing"}</p>
          <MarkedCopy body={sample} items={tried.map((f, i) => ({ id: i, quote: f.quote, severity: f.severity }))} />
        </div>
      )}
    </section>
  );
}

const FIELDS: [keyof Policy, string][] = [
  ["title", "title"], ["requirement", "requirement"], ["suggestion", "suggested fix"], ["citation", "reference"], ["source", "type"], ["severity", "severity"],
  ["status", "status"], ["products", "products"], ["channels", "channels"], ["check", "how it’s checked"], ["phrases", "phrases"], ["basis", "law"],
];

function VersionList({ detail }: { detail: PolicyDetail }) {
  return (
    <section className="panel p-4 text-sm">
      <h2 className="font-semibold">History</h2>
      <ol className="mt-3 space-y-3">
        {detail.history.map((h, i) => {
          const before = detail.history[i + 1]?.snapshot;
          const changed = before ? FIELDS.filter(([k]) => JSON.stringify(before[k]) !== JSON.stringify(h.snapshot[k])).map(([, name]) => name) : [];
          return (
            <li key={h.id}>
              <span className="font-medium">Version {h.version}</span> by {h.actorName ?? "Obsequio"}
              <time className="ml-2 text-xs text-muted" dateTime={h.createdAt}>{dateTime(h.createdAt)}</time>
              <p className="mt-0.5 text-muted">{h.note}</p>
              {changed.length > 0 && <p className="mt-0.5 text-xs text-muted">Changed: {changed.join(", ")}</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
