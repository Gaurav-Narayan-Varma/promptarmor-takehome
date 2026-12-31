import { LABELS } from "@/lib/domain";
import type { Check, Policy, PolicySource, PolicyStatus } from "@/lib/rules";
import { Chip } from "./ui";

export const SOURCE_LABEL: Record<PolicySource, string> = { regulation: "Regulatory", company: "Company" };
export const STATUS_LABEL: Record<PolicyStatus, string> = { active: "Active", draft: "Draft", off: "Off" };
export const CHECK_LABEL: Record<Check, string> = {
  built_in: "Built-in check", flag: "Flags phrases", require: "Requires wording", judgement: "Needs judgement",
};
const STATUS: Record<PolicyStatus, string> = { active: "bg-ok-soft text-ok", draft: "bg-medium-soft text-medium", off: "bg-low-soft text-low" };
export const PolicyStatusChip = ({ value }: { value: PolicyStatus }) => <Chip className={STATUS[value]}>{STATUS_LABEL[value]}</Chip>;

export function scopeText(p: Pick<Policy, "products" | "channels">) {
  const parts = [...p.products, ...p.channels].map((x) => LABELS[x]);
  return parts.length ? parts.join(", ") : "Everything";
}
