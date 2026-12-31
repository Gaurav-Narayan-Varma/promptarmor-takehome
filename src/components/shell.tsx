"use client";
import { BookOpenText, ChartNoAxesColumn, FilePlus2, FlaskConical, Inbox, LogOut, ScrollText, Settings, Sparkles, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { WORKSPACE, partnerName, roleLabel, type User } from "@/lib/domain";
import { authClient, hardNavigate } from "./auth-client";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme";
import { useSuggestions } from "./library-tabs";
import { UserProvider, useApi, useRuns, useUser } from "./client";

type NavItem = [string, string, LucideIcon];
const REVIEWER: NavItem[] = [
  ["/ask", "ObsequioGPT", Sparkles],
  ["/submissions", "Queue", Inbox],
  ["/library", "Library", BookOpenText],
  ["/evals", "Evals", FlaskConical],
  ["/team", "Team", Users],
];
/** On a phone this is in the header, since the bottom bar is full. */
const SETTINGS: NavItem = ["/settings", "Settings", Settings];
/** Looking back at the work, rather than doing it. */
const REPORTING: NavItem[] = [
  ["/insights", "Insights", ChartNoAxesColumn],
  ["/audit", "Audit log", ScrollText],
];
const SUBMITTER: NavItem[] = [
  ["/ask", "ObsequioGPT", Sparkles],
  ["/submissions", "My submissions", Inbox],
  ["/submit", "New submission", FilePlus2],
  ["/library", "Policies and laws", BookOpenText],
  ["/team", "Team", Users],
];

export function Shell({ user, children }: { user: User; children: React.ReactNode }) {
  return <UserProvider value={user}><Frame>{children}</Frame></UserProvider>;
}

function Frame({ children }: { children: React.ReactNode }) {
  const user = useUser();
  const path = usePathname();
  const [error, setError] = useState(false);
  const { data: health } = useApi<{ ephemeral: boolean }>("/health", { revalidateOnFocus: false });
  const run = useRuns(user.role === "reviewer").data?.runs.find((r) => r.status === "running");
  const waiting = useSuggestions(user.role === "reviewer").data?.open.length ?? 0;
  const main = user.role === "reviewer" ? REVIEWER : SUBMITTER;
  const reporting = user.role === "reviewer" ? REPORTING : [];
  const current = (href: string) => (path === href || path.startsWith(`${href}/`) ? "page" : undefined);

  const sideLink = ([href, label, Icon]: NavItem) => (
    <Link key={href} href={href} aria-current={current(href)}
      className="mb-0.5 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm font-medium text-low hover:bg-subtle hover:text-ink aria-[current=page]:bg-emphasis aria-[current=page]:text-ink">
      <Icon className="size-4" aria-hidden />{label}
      {href === "/library" && waiting > 0 && <span className="ml-auto rounded-full bg-emphasis px-1.5 text-xs text-ink tabular-nums">{waiting}<span className="sr-only"> policy suggestions waiting</span></span>}
      {href === "/evals" && run && (
        <span className="ml-auto flex items-center gap-1.5 text-xs font-normal text-muted tabular-nums">
          <span className="size-1.5 rounded-full bg-accent motion-safe:animate-pulse" aria-hidden /><span className="sr-only">Running: </span>{run.checked + run.failed}/{run.total}
        </span>
      )}
    </Link>
  );

  async function signOut() {
    const r = await authClient.signOut().catch(() => null);
    if (!r || r.error) return setError(true);
    hardNavigate("/login");
  }

  return (
    <div className="min-h-dvh md:flex">
      <aside className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-canvas px-4 py-2.5 md:h-dvh md:w-56 md:shrink-0 md:flex-col md:items-stretch md:justify-start md:border-r md:border-b-0 md:px-3 md:py-4">
        <div>
          <Logo href="/submissions" className="md:px-2" />
          <p className="mt-2 hidden truncate px-2 text-xs text-muted md:block">{WORKSPACE}</p>
        </div>
        <nav aria-label="Main" className="hidden md:mt-5 md:block">
          {main.map(sideLink)}
          {user.role === "reviewer" && sideLink(SETTINGS)}
          {reporting.length > 0 && (
            <div role="group" aria-labelledby="nav-reporting" className="mt-6">
              <p id="nav-reporting" className="mb-1 px-2 text-xs font-medium text-muted">Reporting</p>
              {reporting.map(sideLink)}
            </div>
          )}
        </nav>
        <div className="flex items-center gap-2.5 md:mt-auto md:gap-1.5 md:pl-2">
          <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-xs font-medium text-on-brand">{user.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
          <div className="hidden min-w-0 flex-1 md:block">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.owner ? "Owner" : partnerName(user.partnerId ?? null) ?? roleLabel(user)}</p>
          </div>
          {user.role === "reviewer" && <Link href="/settings" aria-label="Settings" className="rounded-md p-1.5 text-muted hover:bg-emphasis hover:text-ink md:hidden"><Settings className="size-4" aria-hidden /></Link>}
          <ThemeToggle />
          <button onClick={signOut} aria-label="Sign out" title="Sign out" className="cursor-pointer rounded-md p-1.5 text-muted hover:bg-emphasis hover:text-ink"><LogOut className="size-4" aria-hidden /></button>
        </div>
      </aside>
      <div className="min-w-0 flex-1 pb-20 md:pb-0">
        {error && <p role="alert" className="bg-high-soft px-4 py-2 text-sm text-high">Couldn’t sign you out. Try again.</p>}
        {health?.ephemeral && <p className="bg-medium-soft px-4 py-2 text-center text-sm text-medium">Temporary storage: changes can reset at any time because no database is connected.</p>}
        <main className="mx-auto max-w-7xl px-4 py-6 lg:px-8">{children}</main>
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-canvas md:hidden">
        {[...main, ...reporting].map(([href, label, Icon]) => (
          <Link key={href} href={href} aria-current={current(href)} className="flex flex-1 flex-col items-center gap-1 py-2.5 text-xs text-muted aria-[current=page]:font-medium aria-[current=page]:text-ink">
            <span className="relative"><Icon className="size-5" aria-hidden />{href === "/evals" && run && <span className="absolute -top-0.5 -right-1.5 size-2 rounded-full bg-accent"><span className="sr-only">A run is going.</span></span>}{href === "/library" && waiting > 0 && <span className="absolute -top-0.5 -right-1.5 size-2 rounded-full bg-accent"><span className="sr-only">Policy suggestions are waiting.</span></span>}</span>{label === "ObsequioGPT" ? <><span aria-hidden>GPT</span><span className="sr-only">{label}</span></> : label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function ReviewerOnly({ children }: { children: React.ReactNode }) {
  return useUser().role === "reviewer" ? children : <p className="text-sm text-muted">This page is for compliance reviewers.</p>;
}
