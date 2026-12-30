"use client";
import { diffWordsWithSpace } from "diff";
import { useMemo } from "react";
import type { Severity } from "@/lib/domain";

const MARK: Record<Severity, string> = {
  high: "bg-high-soft decoration-high",
  medium: "bg-medium-soft decoration-medium",
  low: "bg-low-soft decoration-low",
};

/** Make characters that would otherwise be invisible to a reviewer visible. */
const reveal = (s: string) => s.replace(/[\u200B\u2060\u202A-\u202E\u2066-\u2069]/g, "␣");

export interface Highlight {
  id: number | string;
  quote: string | null;
  severity: Severity;
}

export function MarkedCopy({ body, items, active, onPick }: { body: string; items: Highlight[]; active?: number | string | null; onPick?: (id: number | string) => void }) {
  const parts = useMemo(() => {
    const spans = items
      .flatMap((f) => {
        const at = f.quote ? body.indexOf(f.quote) : -1;
        return at < 0 ? [] : [{ at, end: at + f.quote!.length, f }];
      })
      .sort((a, b) => a.at - b.at || b.end - a.end);
    const out: { text: string; f?: Highlight }[] = [];
    let pos = 0;
    for (const s of spans) {
      if (s.at < pos) continue; // overlapping quote: the finding is still in the list
      out.push({ text: body.slice(pos, s.at) }, { text: body.slice(s.at, s.end), f: s.f });
      pos = s.end;
    }
    out.push({ text: body.slice(pos) });
    return out;
  }, [body, items]);

  return (
    <div className="text-[15px] leading-7 break-words whitespace-pre-wrap">
      {parts.map((p, i) =>
        p.f ? (
          <mark key={i} onClick={() => onPick?.(p.f!.id)}
            className={`rounded-sm text-ink underline decoration-2 underline-offset-4 ${onPick ? "cursor-pointer" : ""} ${MARK[p.f.severity]} ${active === p.f.id ? "ring-2 ring-ink" : ""}`}>
            {reveal(p.text)}
          </mark>
        ) : <span key={i}>{reveal(p.text)}</span>,
      )}
    </div>
  );
}

/** Merge changes separated only by spaces, so a rewritten phrase reads as one edit. */
function phraseDiff(before: string, after: string) {
  const out: { removed: string; added: string; same: string }[] = [{ removed: "", added: "", same: "" }];
  for (const p of diffWordsWithSpace(before, after)) {
    let last = out[out.length - 1];
    if (!p.added && !p.removed) {
      last.same += p.value;
      continue;
    }
    if (last.same.trim()) out.push((last = { removed: "", added: "", same: "" }));
    else if (last.same && (last.removed || last.added)) {
      last.removed += last.same;
      last.added += last.same;
      last.same = "";
    } else if (last.same) out.push((last = { removed: "", added: "", same: "" }));
    if (p.removed) last.removed += p.value;
    else last.added += p.value;
  }
  return out;
}

export function Diff({ before, after }: { before: string; after: string }) {
  const parts = useMemo(() => phraseDiff(before, after), [before, after]);
  return (
    <div className="text-[15px] leading-7 break-words whitespace-pre-wrap">
      {parts.map((p, i) => (
        <span key={i}>
          {p.removed && <del className="bg-high-soft text-high">{reveal(p.removed)}</del>}
          {p.removed && p.added && " "}
          {p.added && <ins className="bg-brand-soft text-brand no-underline">{reveal(p.added)}</ins>}
          {reveal(p.same)}
        </span>
      ))}
    </div>
  );
}
