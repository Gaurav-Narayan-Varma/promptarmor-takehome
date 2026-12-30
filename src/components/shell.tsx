"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { USERS } from "@/lib/domain";
import { setUser, useApi, useUser } from "./client";

const REVIEWER = [["/", "Queue"], ["/monitoring", "Live monitoring"], ["/insights", "Insights"], ["/audit", "Audit log"]];
const SUBMITTER = [["/", "My submissions"], ["/submit", "New submission"]];

export function Shell({ children }: { children: React.ReactNode }) {
  const user = useUser();
  const path = usePathname();
  const router = useRouter();
  const { data: health } = useApi<{ ephemeral: boolean }>("/health", { revalidateOnFocus: false });
  return (
    <>
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" className="font-semibold tracking-tight text-brand">ClearPath <span className="font-normal text-muted">Marketing Review</span></Link>
          <nav className="flex flex-1 gap-1 overflow-x-auto" aria-label="Main">
            {(user.role === "reviewer" ? REVIEWER : SUBMITTER).map(([href, label]) => (
              <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
                className="rounded-md px-3 py-1.5 text-sm whitespace-nowrap text-muted hover:text-ink aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium aria-[current=page]:text-brand">
                {label}
              </Link>
            ))}
          </nav>
          <label className="flex items-center gap-2 text-sm text-muted">
            Demo as
            <select className="rounded-md border border-line bg-white px-2 py-1.5 text-ink" value={user.id}
              onChange={(e) => { setUser(e.target.value); router.push("/"); }}>
              {USERS.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.title})</option>)}
            </select>
          </label>
        </div>
      </header>
      {health?.ephemeral && (
        <p className="bg-medium-soft px-4 py-2 text-center text-sm text-medium">Demo storage: changes can reset at any time because no database is connected.</p>
      )}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </>
  );
}

export function ReviewerOnly({ children }: { children: React.ReactNode }) {
  return useUser().role === "reviewer" ? children : <p className="text-sm text-muted">This page is for compliance reviewers. Switch persona in the top right.</p>;
}
