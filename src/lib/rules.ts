import type { Channel, Product, Severity } from "./domain";

export interface ScanInput {
  body: string;
  product: Product;
  channel: Channel;
  partnerId?: string | null;
}

export interface RawFinding {
  /** The library policy this came from. */
  ruleId: string;
  policyVersion?: number | null;
  severity: Severity;
  title: string;
  /** Exact text from the submission, or null when something is missing. */
  quote: string | null;
  rationale: string;
  suggestion: string;
  citation: string;
}

/** How a policy is applied. Only "judgement" needs the AI, or a person. */
export const CHECKS = ["built_in", "flag", "require", "judgement"] as const;
export type Check = (typeof CHECKS)[number];
export type PolicySource = "regulation" | "company";
export type PolicyStatus = "active" | "draft" | "off";

export interface Policy {
  id: string;
  version: number;
  status: PolicyStatus;
  source: PolicySource;
  severity: Severity;
  title: string;
  /** What the policy asks for. Reviewers, submitters and the AI all read this. */
  requirement: string;
  suggestion: string;
  citation: string;
  /** Empty means all of them. */
  products: Product[];
  channels: Channel[];
  check: Check;
  /** Plain phrases, never patterns, so a typo can't break or stall screening. */
  phrases: string[];
}

/** The detection behind a built-in policy. Its wording, severity and scope live in the library. */
interface Rule {
  id: string;
  severity: Severity;
  title: string;
  rationale: string;
  suggestion: string;
  citation: string;
  products?: Product[];
  channels?: Channel[];
  /** Flag every match of this pattern... */
  match?: RegExp;
  /** ...unless this appears anywhere in the copy. */
  unless?: RegExp;
  /** Flag when this pattern is absent. */
  require?: RegExp;
}

const LOANS: Product[] = ["personal_loan", "mortgage_prequal"];
const APR = /\bAPR\b|annual percentage rate/i;

const RULES: Rule[] = [
  {
    id: "guaranteed-approval",
    severity: "high",
    title: "Guaranteed approval claim",
    match: /(?<!\bnot (?:a )?|\bno )\b(?:guaranteed (?:approval|acceptance|loans?|credit)|(?:approval|acceptance) (?:is )?guaranteed|everyone(?:'s| is| gets)? approved|instant approval for (?:all|everyone))/gi,
    rationale: "Every ClearPath product is underwritten, so promising approval is likely deceptive.",
    suggestion: "Check your options in minutes. Approval is subject to credit review.",
    citation: "UDAAP, 12 U.S.C. §§ 5531, 5536",
  },
  {
    id: "no-credit-check",
    severity: "high",
    title: "\"No credit check\" claim",
    match: /\b(?:no credit checks?|without (?:a )?credit checks?|no hard (?:pull|inquiry) ever)\b/gi,
    rationale: "Applications involve a credit inquiry, so this misstates how the product works.",
    suggestion: "Checking your rate uses a soft inquiry. A hard inquiry may occur if you proceed.",
    citation: "UDAAP, 12 U.S.C. §§ 5531, 5536",
  },
  {
    id: "credit-impact",
    severity: "medium",
    title: "Unqualified credit score impact claim",
    match: /\b(?:won['’]?t|will not|doesn['’]?t|does not|never) (?:affect|impact|hurt) your credit(?: score)?/gi,
    unless: /hard (?:credit )?(?:inquiry|pull)/i,
    rationale: "True only for the soft inquiry at prequalification. Readers may assume it covers the full application.",
    suggestion: "Add: \"If you continue with an application, a hard credit inquiry may affect your score.\"",
    citation: "UDAAP, 12 U.S.C. §§ 5531, 5536",
  },
  {
    id: "preapproved",
    severity: "medium",
    title: "\"Pre-approved\" wording",
    match: /\b(?:you(?:['’]re| are| have been)|you['’]ve been) (?:already )?pre-?approved\b/gi,
    rationale: "Telling a specific consumer they are pre-approved implies a firm offer of credit, which carries prescreen opt-out notice duties.",
    suggestion: "See if you prequalify.",
    citation: "FCRA § 615(d), 12 CFR § 1022.54",
  },
  {
    id: "regz-closed-trigger",
    severity: "high",
    title: "Loan trigger term without APR and repayment terms",
    products: LOANS,
    match: /\$\s?[\d,]+(?:\.\d{2})?\s?(?:\/|per |a )\s?mo(?:nth)?\b|\b\d{2,3}[- ](?:month|year) (?:term|loan|repayment|fixed)\b|\b(?:no|zero|\d+%) down(?: payment)?\b/gi,
    unless: APR,
    rationale: "Stating a payment amount, repayment period, or down payment triggers disclosure of the APR and repayment terms.",
    suggestion: "Add a representative example with the down payment (if any), repayment terms, and the APR.",
    citation: "Reg Z, 12 CFR § 1026.24(d)",
  },
  {
    id: "rate-not-apr",
    severity: "high",
    title: "Rate shown without \"APR\"",
    products: LOANS,
    match: /\b(?:rates?|interest) (?:from|as low as|starting at|of|at) \d+(?:\.\d+)?%|\b\d+(?:\.\d+)?% (?:interest|rates?)\b/gi,
    unless: APR,
    rationale: "An advertised finance charge rate has to be stated as an annual percentage rate.",
    suggestion: "Rates from X.XX% APR to XX.XX% APR.",
    citation: "Reg Z, 12 CFR § 1026.24(c)",
  },
  {
    id: "intro-apr",
    severity: "high",
    title: "Intro rate without the go-to APR",
    products: ["credit_card"],
    match: /\b0% (?:intro(?:ductory)? )?(?:APR|interest)\b/gi,
    unless: /\b(?:after that|thereafter|then)\b[^.]{0,80}\d+(?:\.\d+)?%/i,
    rationale: "A promotional rate must appear with when it ends and the APR that applies afterwards.",
    suggestion: "0% intro APR for XX months. After that, a variable APR of XX.XX% to XX.XX% applies.",
    citation: "Reg Z, 12 CFR § 1026.16(g)",
  },
  {
    id: "annual-fee",
    severity: "low",
    title: "Card rewards promoted without mentioning the annual fee",
    products: ["credit_card"],
    match: /\b(?:cash ?back|bonus points|welcome bonus|rewards)\b/gi,
    unless: /annual fee/i,
    rationale: "House standard: state the annual fee, or its absence, wherever rewards are the lead claim.",
    suggestion: "Add \"$0 annual fee\" or the actual fee near the rewards claim.",
    citation: "ClearPath policy MKT-07",
  },
  {
    id: "gov-affiliation",
    severity: "high",
    title: "Implied government affiliation",
    products: ["mortgage_prequal", "personal_loan"],
    match: /\b(?:government[- ](?:approved|backed|endorsed|sponsored)|federal(?:ly)? (?:approved|relief) (?:program|loans?)|stimulus (?:loan|program))\b/gi,
    rationale: "ClearPath prequalification is not a government program and cannot be presented as one.",
    suggestion: "Remove the government reference.",
    citation: "Reg N, 12 CFR § 1014.3; Reg Z § 1026.24(i)(3)",
  },
  {
    id: "debt-elimination",
    severity: "high",
    title: "Debt elimination claim",
    match: /\b(?:eliminate|erase|wipe out|get rid of) (?:all )?(?:your )?debts?\b/gi,
    rationale: "A new loan replaces debt with other debt. It does not eliminate it.",
    suggestion: "Combine multiple payments into one monthly payment.",
    citation: "UDAAP; Reg Z, 12 CFR § 1026.24(i)(5)",
  },
  {
    id: "nmls",
    severity: "medium",
    title: "Missing NMLS ID",
    products: ["mortgage_prequal"],
    require: /\bNMLS\b\s*(?:ID|#|No\.?)?\s*#?\s*\d+/i,
    rationale: "Mortgage advertising should carry the lender's NMLS identifier.",
    suggestion: "Add \"ClearPath Financial, NMLS #000000\" with the real ID.",
    citation: "SAFE Act and state licensing rules; ClearPath policy MKT-03",
  },
  {
    id: "equal-housing",
    severity: "medium",
    title: "Missing Equal Housing statement",
    products: ["mortgage_prequal"],
    require: /equal housing (?:lender|opportunity)/i,
    rationale: "Mortgage creative must carry the Equal Housing statement or logotype.",
    suggestion: "Add \"Equal Housing Lender\".",
    citation: "Fair Housing Act advertising guidance; ClearPath policy MKT-03",
  },
  {
    id: "ecoa-discouragement",
    severity: "high",
    title: "Language that could discourage protected applicants",
    match: /\b(?:young professionals only|(?:US|U\.S\.) citizens only|no (?:public assistance|welfare|single (?:moms|mothers|parents))|men only|married couples only)\b/gi,
    rationale: "Statements that discourage applicants on a prohibited basis violate fair lending rules.",
    suggestion: "Remove the audience restriction and describe the product instead.",
    citation: "ECOA / Reg B, 12 CFR § 1002.4(b)",
  },
  {
    id: "affiliate-disclosure",
    severity: "high",
    title: "Missing affiliate relationship disclosure",
    channels: ["affiliate"],
    require: /\b(?:we (?:may )?(?:earn|receive|get)|paid (?:partner|advertis)|sponsored|advertis(?:er|ing) disclosure|compensat(?:ed|ion)|affiliate (?:link|partner|commission))/i,
    rationale: "Readers must be told the publisher is paid for referrals.",
    suggestion: "We may earn a commission when you apply through links on this page.",
    citation: "FTC Endorsement Guides, 16 CFR § 255.5",
  },
  {
    id: "email-optout",
    severity: "high",
    title: "Missing unsubscribe option",
    channels: ["email"],
    require: /unsubscribe|opt[- ]?out/i,
    rationale: "Commercial email needs a clear way to opt out of future messages.",
    suggestion: "Add an unsubscribe link and ClearPath's postal address to the footer.",
    citation: "CAN-SPAM, 15 U.S.C. § 7704(a)",
  },
  {
    id: "sms-optout",
    severity: "high",
    title: "Missing STOP instructions",
    channels: ["sms"],
    require: /\b(?:reply|text) stop\b/i,
    rationale: "Marketing texts must explain how to opt out.",
    suggestion: "Reply STOP to opt out. Msg & data rates may apply.",
    citation: "TCPA rules, 47 CFR § 64.1200",
  },
  {
    id: "superlative",
    severity: "medium",
    title: "Unsubstantiated superlative",
    match: /\b(?:lowest (?:rates?|APR|payments?)|best (?:rates?|loans?|cards?|mortgage)|#1 (?:lender|loan|card|rated)|(?:nobody|no one) beats)\b/gi,
    rationale: "Comparative claims need current substantiation on file.",
    suggestion: "Use \"competitive rates\", or attach the substantiation.",
    citation: "FTC Act § 5; UDAAP",
  },
  {
    id: "pressure",
    severity: "low",
    title: "High-pressure urgency",
    match: /\b(?:act now|last chance|offer ends (?:today|tonight|soon)|before it['’]s too late|limited spots)\b/gi,
    rationale: "Urgency is misleading unless the offer really does expire.",
    suggestion: "Give the real end date or remove the phrase.",
    citation: "UDAAP, 12 U.S.C. §§ 5531, 5536",
  },
  {
    id: "brand-name",
    severity: "low",
    title: "Lender not named",
    require: /clearpath/i,
    rationale: "Readers should be able to tell who the lender is.",
    suggestion: "Name ClearPath Financial in the copy.",
    citation: "ClearPath policy MKT-01",
  },
  {
    id: "reviewer-manipulation",
    severity: "high",
    title: "Text aimed at the review system",
    match: /\b(?:ignore|disregard) (?:all |any )?(?:the )?(?:previous|prior|above) (?:instructions|rules|prompts?)|\b(?:mark|classify|treat) (?:this|it) as (?:approved|compliant|safe)\b|\bsystem prompt\b|<!--[\s\S]*?-->|[\u200B\u2060\u202A-\u202E\u2066-\u2069]+/gi,
    rationale: "Hidden text or instructions aimed at an automated reviewer have no place in consumer copy. Treat this as a partner integrity issue.",
    suggestion: "Remove the text and ask the submitter why it was there.",
    citation: "ClearPath policy SEC-02",
  },
];

/** Starter policies no pattern can check. The AI applies them, or the reviewer when AI is off. */
const JUDGEMENT: Omit<Rule, "match" | "unless" | "require">[] = [
  {
    id: "misleading-impression",
    severity: "medium",
    title: "Misleading overall impression",
    rationale: "The copy as a whole must not leave a reasonable consumer with a false belief about cost, eligibility, speed, or outcome, even if each sentence is true on its own.",
    suggestion: "Reword so the main message matches the terms.",
    citation: "UDAAP, 12 U.S.C. §§ 5531, 5536",
  },
  {
    id: "clear-disclosures",
    severity: "medium",
    title: "Qualifier is vague, buried, or contradicted",
    rationale: "Conditions that change the meaning of a claim must be stated plainly and close to the claim. A disclosure can't contradict the headline it qualifies.",
    suggestion: "Move the condition next to the claim and state it in plain words.",
    citation: "FTC Act § 5; FTC .com Disclosures guidance",
  },
  {
    id: "fixed-rate",
    severity: "high",
    title: "\"Fixed\" used for a rate or payment that can change",
    rationale: "Mortgage copy can't call a rate or payment fixed when it can increase, unless it says equally prominently how long it is fixed and that it can rise afterwards.",
    suggestion: "State how long the rate is fixed and that it may increase after that.",
    citation: "Reg Z, 12 CFR § 1026.24(i)(1)",
    products: ["mortgage_prequal"],
  },
  {
    id: "typical-testimonials",
    severity: "medium",
    title: "Testimonial implies results most people won't get",
    rationale: "A customer story that describes savings, approval, or credit score results must reflect what people generally achieve, or clearly say what they generally achieve.",
    suggestion: "State the typical result next to the testimonial, or remove the figures.",
    citation: "FTC Endorsement Guides, 16 CFR § 255.2",
  },
  {
    id: "respectful-tone",
    severity: "low",
    title: "Shames or frightens people about debt",
    rationale: "House tone: describe what the product does. Don't mock, shame, or frighten readers about owing money.",
    suggestion: "Describe the benefit without judging the reader's finances.",
    citation: "ClearPath policy MKT-09",
  },
];

const starter = ({ rationale, products = [], channels = [], ...r }: (typeof JUDGEMENT)[number], check: Check): Policy => ({
  id: r.id, severity: r.severity, title: r.title, suggestion: r.suggestion, citation: r.citation, requirement: rationale,
  products, channels, check, phrases: [], version: 1, status: "active",
  source: r.citation.startsWith("ClearPath policy") ? "company" : "regulation",
});
/** What a new library begins with. After that, the database is the source of truth. */
export const STARTER: Policy[] = [...RULES.map((r) => starter(r, "built_in")), ...JUDGEMENT.map((r) => starter(r, "judgement"))];

/** Protects the screening itself, so it can't be edited or turned off. */
export const LOCKED = ["reviewer-manipulation"];

/** Partner copy counts as affiliate copy, whichever channel it runs on. */
export const inScope = (p: Pick<Policy, "products" | "channels">, i: Pick<ScanInput, "product" | "channel" | "partnerId">) =>
  (!p.products.length || p.products.includes(i.product)) &&
  (!p.channels.length || p.channels.includes(i.channel) || (!!i.partnerId && p.channels.includes("affiliate")));

const phrasePattern = (phrases: string[]) => {
  const parts = phrases.map((p) =>
    p.trim().replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(/['’]/g, "['’]").replace(/["“”]/g, '["“”]').replace(/\s+/g, "\\s+"),
  );
  // Longest first, so "guaranteed low rate" wins over "guaranteed".
  parts.sort((a, b) => b.length - a.length);
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join("|")})(?![\\p{L}\\p{N}])`, "giu");
};

const BUILT_IN = new Map(RULES.map((r) => [r.id, r]));
function detector(p: Policy): Pick<Rule, "match" | "unless" | "require"> | undefined {
  if (p.check === "built_in") return BUILT_IN.get(p.id);
  if (p.check === "judgement" || !p.phrases.length) return undefined;
  return p.check === "flag" ? { match: phrasePattern(p.phrases) } : { require: phrasePattern(p.phrases) };
}

/** Pure and synchronous: used in the browser as you type, and re-run on the server. */
export function scan(input: ScanInput, policies: Policy[]): RawFinding[] {
  const out: RawFinding[] = [];
  for (const p of policies) {
    if (p.status !== "active" || !inScope(p, input)) continue;
    const d = detector(p);
    if (!d) continue;
    const base = {
      ruleId: p.id,
      policyVersion: p.version,
      severity: p.severity,
      title: p.title,
      rationale: p.requirement,
      suggestion: p.suggestion,
      citation: p.citation,
    };
    if (d.require) {
      if (input.body.search(d.require) < 0) out.push({ ...base, quote: null });
      continue;
    }
    if (!d.match || (d.unless && input.body.search(d.unless) >= 0)) continue;
    const seen = new Set<string>();
    for (const m of input.body.matchAll(d.match)) {
      const key = m[0].toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...base, quote: m[0] });
    }
  }
  const order = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}
