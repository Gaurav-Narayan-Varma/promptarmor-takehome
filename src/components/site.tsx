import Link from "next/link";
import { Logo } from "./logo";
import { Status } from "./status";
import { ThemeToggle } from "./theme";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line/60 bg-page/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Logo href="/" />
        <nav className="flex items-center gap-3 text-sm font-medium sm:gap-5" aria-label="Site">
          <Link href="/docs" className="text-muted hover:text-ink">Docs</Link>
          <ThemeToggle />
          <Link href="/login" className="btn btn-primary rounded-full! px-4!">Sign in</Link>
        </nav>
      </div>
    </header>
  );
}

/** For the legal pages. The landing page ends with its feature grid instead. */
export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-panel">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-6 text-sm text-muted sm:px-6">
        <p>© 2026 Obsequio</p>
        <nav aria-label="Legal" className="flex gap-5">
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/terms" className="hover:text-ink">Terms</Link>
        </nav>
        <Status />
      </div>
    </footer>
  );
}
