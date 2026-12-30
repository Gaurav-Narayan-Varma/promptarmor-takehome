export const PRODUCTS = ["personal_loan", "credit_card", "mortgage_prequal"] as const;
export const CHANNELS = ["affiliate", "email", "sms", "paid_social", "search", "landing_page"] as const;
export type Product = (typeof PRODUCTS)[number];
export type Channel = (typeof CHANNELS)[number];
export type Severity = "high" | "medium" | "low";
export type Status = "in_review" | "changes_requested" | "approved" | "rejected";
export type Lane = "fast" | "standard" | "priority";
export type FindingStatus = "open" | "accepted" | "dismissed";
/** skipped = no API key configured; the submission was screened by rules only. */
export type AiStatus = "pending" | "done" | "failed" | "skipped";

export const LABELS: Record<string, string> = {
  personal_loan: "Personal loan",
  credit_card: "Credit card",
  mortgage_prequal: "Mortgage prequal",
  affiliate: "Affiliate",
  email: "Email",
  sms: "SMS",
  paid_social: "Paid social",
  search: "Search ad",
  landing_page: "Landing page",
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
  fast: "Fast lane",
  standard: "Standard",
  priority: "Priority",
};

export type Role = "submitter" | "reviewer";
export interface User {
  id: string;
  name: string;
  role: Role;
  title: string;
  /** Set for external affiliates, who only ever see their own submissions. */
  partnerId?: string;
}

// Demo personas. Replace with SSO before real use (see README).
export const USERS: User[] = [
  { id: "priya", name: "Priya Shah", role: "reviewer", title: "Compliance reviewer" },
  { id: "tom", name: "Tom Alvarez", role: "reviewer", title: "Compliance reviewer" },
  { id: "maya", name: "Maya Chen", role: "submitter", title: "Growth marketing" },
  { id: "jordan", name: "Jordan Lee", role: "submitter", title: "Affiliate, LendFinder", partnerId: "lendfinder" },
];

export type PartnerTier = "low" | "medium" | "high";
export const PARTNERS: { id: string; name: string; tier: PartnerTier }[] = [
  { id: "lendfinder", name: "LendFinder", tier: "medium" },
  { id: "cardcompass", name: "CardCompass", tier: "low" },
  { id: "quickcash", name: "QuickCash Deals", tier: "high" },
  { id: "homewise", name: "HomeWise Blog", tier: "medium" },
];

export const userName = (id: string | null) => USERS.find((u) => u.id === id)?.name ?? id ?? "Unassigned";
export const partnerName = (id: string | null) => PARTNERS.find((p) => p.id === id)?.name ?? null;
