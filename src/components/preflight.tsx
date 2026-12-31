"use client";
import { useMemo } from "react";
import { scan, type ScanInput } from "@/lib/rules";
import { useApi, type ActivePolicies } from "./client";
import { SeverityChip } from "./ui";

/** Policy checks that run in the browser, so problems get fixed before a reviewer sees them. */
export function Preflight({ input }: { input: ScanInput }) {
  const { data, error } = useApi<ActivePolicies>("/policies/active");
  const found = useMemo(() => (data && input.body.trim() ? scan(input, data.policies) : null), [input, data]);
  return (
    <section className="panel p-4" aria-live="polite">
      <h2 className="text-sm font-semibold">Before you submit</h2>
      {error && !data ? <p className="mt-2 text-sm text-muted">Couldn’t load the policy checks. You can still submit, and they’ll run then.</p>
      : !found ? <p className="mt-2 text-sm text-muted">Policy checks appear here as you write.</p>
      : !found.length ? <p className="mt-2 text-sm text-ok">No policy issues found. A reviewer still makes the final decision.</p>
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
