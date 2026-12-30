"use client";
import { useMemo } from "react";
import { scan, type ScanInput } from "@/lib/rules";
import { SeverityChip } from "./ui";

/** Policy checks that run in the browser, so problems get fixed before a reviewer sees them. */
export function Preflight({ input }: { input: ScanInput }) {
  const found = useMemo(() => (input.body.trim() ? scan(input) : null), [input]);
  return (
    <section className="panel p-4" aria-live="polite">
      <h2 className="text-sm font-semibold">Before you submit</h2>
      {!found ? <p className="mt-2 text-sm text-muted">Policy checks appear here as you write.</p>
      : !found.length ? <p className="mt-2 text-sm text-brand">No policy issues found. A reviewer still makes the final decision.</p>
      : (
        <>
          <p className="mt-1 text-sm text-muted">Fixing these now usually saves a round of review.</p>
          <ul className="mt-3 divide-y divide-line">
            {found.map((f, i) => (
              <li key={i} className="py-3 text-sm">
                <div className="flex items-start justify-between gap-2"><span className="font-medium">{f.title}</span><SeverityChip value={f.severity} /></div>
                {f.quote && <p className="mt-1 break-words text-muted">“{f.quote}”</p>}
                <p className="mt-1">Try: {f.suggestion}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
