"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [["/library", "Policies"], ["/library/laws", "Laws and regulations"]];

export function LibraryTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Library" className="mb-5 flex gap-5 border-b border-line text-sm font-medium">
      {TABS.map(([href, name]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent pb-2.5 text-muted hover:text-ink aria-[current=page]:border-brand aria-[current=page]:text-ink">{name}</Link>
      ))}
    </nav>
  );
}
