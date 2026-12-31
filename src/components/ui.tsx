"use client";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { LABELS, type Lane, type Severity, type Status } from "@/lib/domain";

const SEV: Record<Severity, string> = {
  high: "bg-high-soft text-high",
  medium: "bg-medium-soft text-medium",
  low: "bg-low-soft text-low",
};
const STATUS: Record<Status, string> = {
  in_review: "bg-low-soft text-low",
  changes_requested: "bg-medium-soft text-medium",
  approved: "bg-ok-soft text-ok",
  rejected: "bg-high-soft text-high",
  removed: "bg-low-soft text-low",
};
const PRIORITY: Record<Lane, string> = { fast: "bg-ok-soft text-ok", standard: "bg-medium-soft text-medium", priority: "bg-high-soft text-high" };

export const Chip = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span className={`inline-block rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${className}`}>{children}</span>
);
export const SeverityChip = ({ value }: { value: Severity }) => <Chip className={SEV[value]}>{value[0].toUpperCase() + value.slice(1)}</Chip>;
export const StatusChip = ({ value }: { value: Status }) => <Chip className={STATUS[value]}>{LABELS[value]}</Chip>;
export const PriorityChip = ({ value }: { value: Lane }) => <Chip className={PRIORITY[value]}>{LABELS[value]}</Chip>;

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="font-display text-xl">{title}</h1>
        {sub && <p className="mt-0.5 max-w-2xl text-sm text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Breadcrumb({ parent, href, current }: { parent: string; href: string; current: string }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex items-center gap-1.5 text-sm text-muted">
        <li className="shrink-0"><Link href={href} className="hover:text-ink hover:underline">{parent}</Link></li>
        <li className="flex min-w-0 items-center gap-1.5">
          <ChevronRight className="size-3.5 shrink-0" aria-hidden />
          <span aria-current="page" className="truncate text-ink" title={current}>{current}</span>
        </li>
      </ol>
    </nav>
  );
}

export const ErrorNote = ({ children }: { children: React.ReactNode }) =>
  children ? <p role="alert" className="rounded-md bg-high-soft px-3 py-2 text-sm text-high">{children}</p> : null;

export function Loading({ error }: { error?: Error }) {
  return error ? <ErrorNote>{error.message}</ErrorNote> : <p className="py-12 text-center text-sm text-muted" role="status">Loading…</p>;
}

export function relative(iso: string) {
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  const abs = Math.abs(mins);
  if (!abs) return "just now";
  const text = abs < 60 ? `${abs}m` : abs < 48 * 60 ? `${Math.round(abs / 60)}h` : `${Math.round(abs / 1440)}d`;
  return mins < 0 ? `${text} ago` : `in ${text}`;
}
const hoursUntil = (iso: string) => (new Date(iso).getTime() - Date.now()) / 3_600_000;
export function Due({ iso }: { iso: string }) {
  const hours = hoursUntil(iso);
  const late = hours < 0;
  const soon = hours < 12;
  return (
    <span className={`whitespace-nowrap tabular-nums ${late ? "font-medium text-high" : soon ? "font-medium text-medium" : ""}`} title={new Date(iso).toLocaleString()}>
      {late ? `Overdue ${relative(iso).replace(" ago", "")}` : relative(iso)}
    </span>
  );
}
export const dateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** A bare date, like the day a rule was amended, is shown as written. A moment in time is shown in the reader's time zone. */
export const day = (iso: string) => {
  const bare = iso.length === 10;
  return new Date(bare ? `${iso}T00:00:00Z` : iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", ...(bare && { timeZone: "UTC" }) });
};
/** The same, for dates inside a sentence. */
export const daysIn = (text: string) => text.replace(/\b\d{4}-\d\d-\d\d\b/g, day);
export const percent = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
