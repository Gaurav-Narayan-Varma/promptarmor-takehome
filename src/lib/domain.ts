export const PRODUCTS = ["personal_loan", "credit_card", "mortgage_prequal"] as const;
export const CHANNELS = ["affiliate", "email", "sms", "paid_social", "search", "landing_page"] as const;
export type Product = (typeof PRODUCTS)[number];
export type Channel = (typeof CHANNELS)[number];
export type Severity = "high" | "medium" | "low";
export type Status = "in_review" | "changes_requested" | "approved" | "rejected" | "removed";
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
  removed: "Removed",
  fast: "Low",
  standard: "Medium",
  priority: "High",
  reviewer: "Compliance reviewer",
  internal: "Internal marketer",
  corporate_affiliate: "Corporate affiliate",
  independent_affiliate: "Independent affiliate",
};

/** Everyone who signs up joins this one workspace. */
export const WORKSPACE = "ClearPath Financial";

export type Role = "submitter" | "reviewer";
export const MEMBER_TYPES = ["internal", "corporate_affiliate", "independent_affiliate"] as const;
/** The kind of marketer a submitter is. It decides whose work they see, and whether their copy is screened as affiliate copy. */
export type MemberType = (typeof MEMBER_TYPES)[number];
export interface User {
  id: string;
  name: string;
  role: Role;
  /** Null for reviewers. */
  type: MemberType | null;
  /** The company a corporate affiliate works for. */
  partnerId?: string;
  /** Can change what other people do. There is exactly one. */
  owner: boolean;
}

/** The accounts created with the sample data. Who is signed in comes from the session, never this list. */
export const USERS: (User & { email: string })[] = [
  { id: "priya", name: "Priya Shah", email: "priya@clearpath.example", role: "reviewer", type: null, owner: true },
  { id: "tom", name: "Tom Alvarez", email: "tom@clearpath.example", role: "reviewer", type: null, owner: false },
  { id: "maya", name: "Maya Chen", email: "maya@clearpath.example", role: "submitter", type: "internal", owner: false },
  { id: "jordan", name: "Jordan Lee", email: "jordan@lendfinder.example", role: "submitter", type: "corporate_affiliate", partnerId: "lendfinder", owner: false },
  { id: "alex", name: "Alex Rivera", email: "alex@moneywithalex.example", role: "submitter", type: "independent_affiliate", owner: false },
];

export type PartnerTier = "low" | "medium" | "high";
/** Stands in for a company on copy from people who work for themselves. Nobody vouches for them, so they carry the most risk. */
export const INDEPENDENT = "independent";
export const PARTNERS: { id: string; name: string; tier: PartnerTier }[] = [
  { id: "lendfinder", name: "LendFinder", tier: "medium" },
  { id: "cardcompass", name: "CardCompass", tier: "low" },
  { id: "quickcash", name: "QuickCash Deals", tier: "high" },
  { id: "homewise", name: "HomeWise Blog", tier: "medium" },
  { id: INDEPENDENT, name: "Independent affiliate", tier: "high" },
];
export const COMPANIES = PARTNERS.filter((p) => p.id !== INDEPENDENT);

export const roleLabel = (u: Pick<User, "role" | "type">) => LABELS[u.role === "reviewer" ? "reviewer" : u.type ?? "independent_affiliate"];
export const partnerName = (id: string | null) => PARTNERS.find((p) => p.id === id)?.name ?? null;
