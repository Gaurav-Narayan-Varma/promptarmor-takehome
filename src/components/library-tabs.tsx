"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApi, useUser, type Suggestions } from "./client";

const TABS = [["/library", "Policies"], ["/library/laws", "Laws and regulations"], ["/library/suggestions", "Suggestions"]];

/** For reviewers. Polls only while the AI is drafting. */
export const useSuggestions = (enabled = true) => useApi<Suggestions>(enabled ? "/suggestions" : null, { refreshInterval: (d) => (d?.drafting.length ? 3000 : 0) });

export function LibraryTabs() {
  const path = usePathname();
  const reviewer = useUser().role === "reviewer";
  const waiting = useSuggestions(reviewer).data?.open.length ?? 0;
  return (
    <nav aria-label="Library" className="mb-5 flex gap-5 overflow-x-auto border-b border-line text-sm font-medium whitespace-nowrap">
      {(reviewer ? TABS : TABS.slice(0, 2)).map(([href, name]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent pb-2.5 text-muted hover:text-ink aria-[current=page]:border-brand aria-[current=page]:text-ink">
          {name}{href === "/library/suggestions" && waiting > 0 && <span className="ml-1.5 rounded-full bg-emphasis px-1.5 py-0.5 text-xs text-ink tabular-nums">{waiting}</span>}
        </Link>
      ))}
    </nav>
  );
}
