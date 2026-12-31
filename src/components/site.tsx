import Link from "next/link";
import { Logo } from "./logo";
import { Status } from "./status";
import { ThemeToggle } from "./theme";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line/60 bg-page/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Logo href="/" />
        <nav className="flex items-center gap-3 text-sm sm:gap-5 font-medium" aria-label="Site">
          {[["Teams", "/#teams"], ["Features", "/#features"], ["How it works", "/#how"], ["Customers", "/#customers"], ["Security", "/#control"], ["Docs", "/docs"]].map(([label, href]) => (
            <Link key={label} href={href} className="hidden text-muted hover:text-ink md:inline">{label}</Link>
          ))}
          <ThemeToggle />
          <Link href="/login" className="whitespace-nowrap hover:underline">Log in</Link>
          <Link href="/signup" className="btn btn-primary rounded-full! px-4!">Sign up</Link>
        </nav>
      </div>
    </header>
  );
}

const COLUMNS: [string, [string, string][]][] = [
  ["Product", [["Compliance library", "/#library"], ["Pre-screening", "/#pre-screening"], ["Review queue", "/#queue"], ["Live monitoring", "/#monitoring"], ["Audit log", "/#audit"]]],
  ["Teams", [["Compliance", "/#teams"], ["Marketing", "/#checker"], ["Affiliate partners", "/#control"], ["Customers", "/#customers"]]],
  ["Resources", [["Docs", "/docs"], ["Try the checker", "/#checker"], ["How it works", "/#how"], ["Security", "/#control"], ["Sign in", "/login"]]],
  ["Legal", [["Privacy", "/privacy"], ["Terms", "/terms"]]],
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-panel">
      <div className="mx-auto max-w-6xl px-4 pt-14 pb-8 sm:px-6">
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-4 lg:grid-cols-[1.7fr_repeat(4,1fr)]">
          <div className="col-span-2 sm:col-span-4 lg:col-span-1">
            <Logo href="/" />
            <p className="mt-3 max-w-64 text-sm leading-6 text-muted">Marketing compliance for consumer lending, from first draft to live page.</p>
          </div>
          {COLUMNS.map(([title, links]) => (
            <nav key={title} aria-label={title}>
              <h2 className="text-sm font-medium">{title}</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-muted">
                {links.map(([label, href]) => <li key={label}><Link href={href} className="hover:text-ink">{label}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-14 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-line pt-6 text-sm text-muted">
          <p>© 2026 Obsequio</p>
          <Status />
        </div>
        <p className="mt-4 max-w-3xl text-xs leading-5 text-muted">Screening results help reviewers and are not legal advice. This site is a product demo. ClearPath Financial and the other customers shown are fictional, and their stories are examples.</p>
      </div>
    </footer>
  );
}
