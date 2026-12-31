import Link from "next/link";
import { LABELS } from "@/lib/domain";
import { requiresWording } from "@/lib/rules";
import { sourceOf } from "@/lib/sources";
import { WORDING } from "@/lib/wording";
import type { PolicyDetail } from "./client";
import { CHECK_LABEL, typeText } from "./policy";
import { PageHead, SeverityChip, day } from "./ui";

/** The wording a built-in check looks for, in words rather than patterns. */
export function Wording({ id }: { id: string }) {
  const wording = WORDING[id];
  if (!wording) return null;
  return (
    <div className="rounded-lg border border-line p-3 text-sm">
      <p className="font-medium">{CHECK_LABEL.built_in}</p>
      <p className="mt-1 text-muted">{requiresWording(id) ? "Flags copy that has none of these" : "Flags copy that uses any of these"}</p>
      <ul className="mt-2 space-y-2">{wording.groups.map((g) => <li key={g[0]}><Phrases list={g} /></li>)}</ul>
      {wording.unless && <p className="mt-3"><span className="font-medium">Not flagged if</span> {wording.unless.text}.</p>}
      {wording.note && <p className="mt-2 text-muted">{wording.note}</p>}
    </div>
  );
}
const Phrases = ({ list }: { list: string[] }) => <span className="flex flex-wrap gap-1.5">{list.map((x) => <span key={x} className="rounded-md bg-subtle px-2 py-0.5">{x}</span>)}</span>;

/** A policy as marketers and affiliates see it. There is nothing here to change. */
export function PolicyRead({ detail: { policy: p, basis } }: { detail: PolicyDetail }) {
  const facts: [string, React.ReactNode][] = [
    ["Type", typeText(p)],
    ["Products", p.products.map((x) => LABELS[x]).join(", ") || "All"],
    ["Channels", p.channels.map((x) => LABELS[x]).join(", ") || "All"],
    ["Severity", <SeverityChip key="s" value={p.severity} />],
  ];
  return (
    <>
      <Link href="/library" className="text-sm text-muted hover:underline">Back to policies</Link>
      <div className="mt-2"><PageHead title={p.title} sub={p.citation} /></div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div className="panel min-w-0 space-y-6 p-5 text-sm">
          <section><h2 className="font-semibold">What it requires</h2><p className="mt-1.5 leading-6">{p.requirement}</p></section>
          <section><h2 className="font-semibold">What to write instead</h2><p className="mt-1.5 rounded-md bg-brand-soft px-3 py-2 leading-6">{p.suggestion}</p></section>
          <section>
            <h2 className="mb-1.5 font-semibold">How it’s checked</h2>
            {p.check === "built_in" ? <Wording id={p.id} /> : p.check === "judgement" ? <p className="leading-6 text-muted">AI reads your copy against this policy. If AI is off, a reviewer checks it.</p> : (
              <div className="rounded-lg border border-line p-3">
                <p className="font-medium">{CHECK_LABEL[p.check]}</p>
                <p className="mt-1 mb-2 text-muted">{p.check === "require" ? "Flags copy that has none of these" : "Flags copy that uses any of these"}</p>
                <Phrases list={p.phrases} />
              </div>
            )}
          </section>
          {basis.length > 0 && (
            <section>
              <h2 className="font-semibold">What the law says</h2>
              <ul className="mt-3 space-y-4">
                {basis.map((b, i) => (
                  <li key={i}>
                    <Link href={`/library/laws/${b.sourceId}`} className="font-medium hover:underline">{sourceOf(b.sourceId)?.citation ?? b.sourceId}</Link>
                    <blockquote className="mt-1 border-l-2 border-line-strong pl-3 leading-6 text-muted">{b.quote}</blockquote>
                    {b.found && b.checkedAt && <p className="mt-1 text-xs text-muted">Matches the official text, checked {day(b.checkedAt)}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <section className="panel p-4 text-sm" aria-label="Where it applies">
          <dl className="space-y-2">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
        </section>
      </div>
    </>
  );
}
