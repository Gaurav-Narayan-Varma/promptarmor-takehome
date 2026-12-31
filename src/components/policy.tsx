import { LABELS } from "@/lib/domain";
import type { Check, Policy, PolicySource, PolicyStatus } from "@/lib/rules";
import { JURISDICTIONS, sourceOf, type Jurisdiction } from "@/lib/sources";
import { Chip } from "./ui";

export const SOURCE_LABEL: Record<PolicySource, string> = { regulation: "Regulatory", company: "Company" };
export const STATUS_LABEL: Record<PolicyStatus, string> = { active: "Active", draft: "Draft", off: "Off" };
const PHRASES = "Keyword / phrase based";
export const CHECK_LABEL: Record<Check, string> = { built_in: PHRASES, flag: PHRASES, require: PHRASES, judgement: "AI-based" };
const STATUS: Record<PolicyStatus, string> = { active: "bg-ok-soft text-ok", draft: "bg-medium-soft text-medium", off: "bg-low-soft text-low" };
export const PolicyStatusChip = ({ value }: { value: PolicyStatus }) => <Chip className={STATUS[value]}>{STATUS_LABEL[value]}</Chip>;

export function scopeText(p: Pick<Policy, "products" | "channels">) {
  const parts = [...p.products, ...p.channels].map((x) => LABELS[x]);
  return parts.length ? parts.join(", ") : "Everything";
}

/** Where the law behind a policy comes from. Company policies can rest on a law too. */
export const jurisdictions = (p: Pick<Policy, "basis">) => [...new Set(p.basis.flatMap((b) => sourceOf(b.sourceId)?.jurisdiction ?? []))] as Jurisdiction[];
export const typeText = (p: Pick<Policy, "basis" | "source">) => {
  const where = jurisdictions(p).map((j) => JURISDICTIONS[j]);
  return p.source === "regulation" && where.length ? where.join(", ") : SOURCE_LABEL[p.source];
};
