import Link from "next/link";

/** Two lines of copy and a reviewer's tick. */
export function Logo({ href, className = "" }: { href: string; className?: string }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2 font-display text-base ${className}`}>
      <svg viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 6h16M4 12h5" className="stroke-muted" strokeWidth="2.2" />
        <path d="m7.500 16.500 4 4 8.500-9" className="stroke-accent" strokeWidth="2.6" />
      </svg>
      ClearPath Review
    </Link>
  );
}
