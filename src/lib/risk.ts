import { PARTNERS, type AiStatus, type Channel, type FindingStatus, type Lane, type Severity } from "./domain";

export interface RiskInput {
  channel: Channel;
  partnerId: string | null;
  aiStatus: AiStatus;
  findings: { severity: Severity; status: FindingStatus }[];
}

const WEIGHT: Record<Severity, number> = { high: 30, medium: 12, low: 4 };
const TIER = { low: 5, medium: 10, high: 25 };

export function assess(i: RiskInput): { score: number; lane: Lane } {
  const live = i.findings.filter((f) => f.status !== "dismissed");
  const partner = PARTNERS.find((p) => p.id === i.partnerId);
  const score = Math.min(
    100,
    live.reduce((n, f) => n + WEIGHT[f.severity], 0) +
      (partner ? TIER[partner.tier] : 0) +
      (i.channel === "affiliate" ? 5 : 0),
  );
  if (score >= 60) return { score, lane: "priority" };
  // The fast lane is for copy with nothing left to judge and screening that finished.
  const clean = live.every((f) => f.severity === "low") && i.aiStatus !== "pending" && i.aiStatus !== "failed";
  return { score, lane: clean && score < 25 ? "fast" : "standard" };
}

const HOUR = 3_600_000;
/** Due when the lane's SLA runs out, or at go-live if that comes first. */
export function dueDate(submittedAt: Date, lane: Lane, goLive: Date | null): Date {
  const sla = new Date(submittedAt.getTime() + (lane === "fast" ? 24 : 48) * HOUR);
  return goLive && goLive < sla ? goLive : sla;
}

/** Why a submission can't be approved yet, or null if it can. */
export function approvalBlocker(findings: { severity: Severity; status: FindingStatus }[]): string | null {
  const accepted = findings.filter((f) => f.status === "accepted").length;
  if (accepted) return `${accepted} confirmed ${accepted === 1 ? "issue needs" : "issues need"} a fix. Request changes instead.`;
  const open = findings.filter((f) => f.status === "open" && f.severity !== "low").length;
  if (open) return `Confirm or dismiss ${open} open ${open === 1 ? "finding" : "findings"} first.`;
  return null;
}
