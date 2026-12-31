export const PRODUCTS = ["personal_loan", "credit_card", "mortgage_prequal"] as const;
export const CHANNELS = ["affiliate", "email", "sms", "paid_social", "search", "landing_page"] as const;
export type Product = (typeof PRODUCTS)[number];
export type Channel = (typeof CHANNELS)[number];
export type Severity = "high" | "medium" | "low";
export type Status = "in_review" | "changes_requested" | "approved" | "rejected";
/** Stored names for priority. Reviewers see them as low, medium and high. */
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
  fast: "Low",
  standard: "Medium",
  priority: "High",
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

/**
 * The accounts created with the sample data, and the reviewers work can be assigned to.
 * Who is signed in comes from the session, never this list.
 */
export const USERS: (User & { email: string })[] = [
  { id: "priya", name: "Priya Shah", email: "priya@clearpath.example", role: "reviewer", title: "Compliance reviewer" },
  { id: "tom", name: "Tom Alvarez", email: "tom@clearpath.example", role: "reviewer", title: "Compliance reviewer" },
  { id: "maya", name: "Maya Chen", email: "maya@clearpath.example", role: "submitter", title: "Growth marketing" },
  { id: "jordan", name: "Jordan Lee", email: "jordan@lendfinder.example", role: "submitter", title: "Affiliate, LendFinder", partnerId: "lendfinder" },
];
/** Public on purpose: it only opens the sample accounts above, and the login page shows it. */
export const DEMO_PASSWORD = "clearpath-demo";

export type PartnerTier = "low" | "medium" | "high";
export const PARTNERS: { id: string; name: string; tier: PartnerTier }[] = [
  { id: "lendfinder", name: "LendFinder", tier: "medium" },
  { id: "cardcompass", name: "CardCompass", tier: "low" },
  { id: "quickcash", name: "QuickCash Deals", tier: "high" },
  { id: "homewise", name: "HomeWise Blog", tier: "medium" },
];

export const userName = (id: string | null) => USERS.find((u) => u.id === id)?.name ?? id ?? "Unassigned";
export const partnerName = (id: string | null) => PARTNERS.find((p) => p.id === id)?.name ?? null;
