"use client";
import { LABELS, type Lane, type Severity, type Status } from "@/lib/domain";

const SEV: Record<Severity, string> = {
  high: "bg-high-soft text-high",
  medium: "bg-medium-soft text-medium",
  low: "bg-low-soft text-low",
};
const STATUS: Record<Status, string> = {
  in_review: "bg-low-soft text-low",
  changes_requested: "bg-medium-soft text-medium",
  approved: "bg-brand-soft text-brand",
  rejected: "bg-high-soft text-high",
};
const LANE: Record<Lane, string> = { fast: "bg-brand-soft text-brand", standard: "bg-low-soft text-low", priority: "bg-high-soft text-high" };

export const Chip = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${className}`}>{children}</span>
);
export const SeverityChip = ({ value }: { value: Severity }) => <Chip className={SEV[value]}>{value[0].toUpperCase() + value.slice(1)}</Chip>;
export const StatusChip = ({ value }: { value: Status }) => <Chip className={STATUS[value]}>{LABELS[value]}</Chip>;
export const LaneChip = ({ value }: { value: Lane }) => <Chip className={LANE[value]}>{LABELS[value]}</Chip>;

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-muted">{sub}</p>}
      </div>
      {children}
    </div>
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
export const percent = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
