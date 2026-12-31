import Link from "next/link";

/** An O in two halves: the draft, and the approved version it becomes. */
export const Mark = ({ className = "size-6" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
    <path d="M11.5 2a8.5 8.5 0 0 0 0 17v-4.5a4 4 0 0 1 0-8Z" className="fill-ink" />
    <path d="M12.5 5a8.5 8.5 0 0 1 0 17v-4.5a4 4 0 0 0 0-8Z" className="fill-accent" />
  </svg>
);

export const LogoMark = ({ className = "" }: { className?: string }) => (
  <span className={`inline-flex items-center gap-2 font-display text-lg ${className}`}>
    <Mark />
    Obsequio
  </span>
);

export const Logo = ({ href, className = "" }: { href: string; className?: string }) => (
  <Link href={href} className={`inline-flex ${className}`}><LogoMark /></Link>
);
