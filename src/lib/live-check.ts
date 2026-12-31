import { scan, type Policy, type RawFinding, type ScanInput } from "./rules";

export type LiveResult = "match" | "drift" | "violation";
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Compare what a partner is running with what was approved. */
export function compareLive(approved: ScanInput, liveBody: string, policies: Policy[]): { result: LiveResult; findings: RawFinding[] } {
  if (norm(approved.body) === norm(liveBody)) return { result: "match", findings: [] };
  const key = (f: RawFinding) => `${f.ruleId}|${f.quote?.toLowerCase() ?? ""}`;
  const known = new Set(scan(approved, policies).map(key));
  const findings = scan({ ...approved, body: liveBody }, policies).filter((f) => !known.has(key(f)));
  return { result: findings.some((f) => f.severity !== "low") ? "violation" : "drift", findings };
}
