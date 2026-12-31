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

/** A passage of official text a policy rests on, quoted word for word. */
export interface Basis {
  /** An id from src/lib/sources.ts. */
  sourceId: string;
  quote: string;
}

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
  basis: Basis[];
}

/** The detection behind a built-in policy. Its wording, severity, scope and legal basis live in the library. */
interface Detector {
  /** Flag every match of this pattern... */
  match?: RegExp;
  /** ...unless this appears anywhere in the copy. */
  unless?: RegExp;
  /** Flag when this pattern is absent. */
  require?: RegExp;
}

const APR = /\bAPR\b|annual percentage rate/i;
const GOVERNMENT = /\b(?:government[- ](?:approved|backed|endorsed|sponsored|supported)|federal(?:ly)? (?:approved|relief) (?:program|loans?)|stimulus (?:loan|program))\b/gi;
const DEBT_GONE = /\b(?:eliminate|erase|wipe out|get rid of) (?:all )?(?:your )?debts?\b/gi;
const PAYMENT = /\$\s?[\d,]+(?:\.\d{2})?\s?(?:\/|per |a )\s?mo(?:nth)?\b/gi;

const DETECTORS: Record<string, Detector> = {
  "guaranteed-approval": { match: /(?<!\bnot (?:a )?|\bno )\b(?:guaranteed (?:approval|acceptance|loans?|credit)|(?:approval|acceptance) (?:is )?guaranteed|everyone(?:'s| is| gets)? approved|instant approval for (?:all|everyone))/gi },
  "no-credit-check": { match: /\b(?:no credit checks?|without (?:a )?credit checks?|no hard (?:pull|inquiry) ever)\b/gi },
  "credit-impact": {
    match: /\b(?:won['’]?t|will not|doesn['’]?t|does not|never) (?:affect|impact|hurt) your credit(?: score)?/gi,
    unless: /hard (?:credit )?(?:inquiry|pull)/i,
  },
  preapproved: { match: /\b(?:you(?:['’]re| are| have been)|you['’]ve been) (?:already )?pre-?approved\b/gi },
  "free-money": { match: /\bfree (?:money|cash|loans?|credit)\b(?! (?:score|report|monitoring|counsel))/gi },
  "regz-closed-trigger": {
    match: /\$\s?[\d,]+(?:\.\d{2})?\s?(?:\/|per |a )\s?mo(?:nth)?\b|\b\d{2,3}[- ](?:month|year) (?:term|loan|repayment|fixed)\b|\b(?:no|zero|\d+%) down(?: payment)?\b/gi,
    unless: APR,
  },
  "rate-not-apr": {
    match: /\b(?:rates?|interest) (?:from|as low as|starting at|of|at) \d+(?:\.\d+)?%|\b\d+(?:\.\d+)?% (?:interest|rates?)\b/gi,
    unless: APR,
  },
  "mortgage-payment-costs": { match: PAYMENT, unless: /\btax(?:es)?\b[^.]*\binsurance\b|\binsurance\b[^.]*\btax(?:es)?\b/i },
  "mortgage-counselor": { match: /\b(?:(?:home )?loan|mortgage|lending|home|refinance) counsell?ors?\b/gi },
  "ca-low-doc": {
    match: /\b(?:(?:low|no)[- ]doc(?:umentation)?|no[- ]income|stated[- ](?:income|asset)|no[- ]ratio)\b/gi,
    unless: /\bhigher\b[^.]*\b(?:rates?|points|fees)\b/i,
  },
  "ca-state-supervision": { match: /\b(?:regulated|supervised|approved|endorsed|overseen|backed) by (?:the )?(?:state(?: of california)?|california|DFPI|(?:california )?department of (?:financial protection|real estate|business oversight))\b/gi },
  "intro-apr": {
    match: /\b0% (?:intro(?:ductory)? )?(?:APR|interest)\b/gi,
    unless: /\b(?:after that|thereafter|then)\b[^.]{0,80}\d+(?:\.\d+)?%/i,
  },
  "intro-label": { match: /\b0% (?:APR|interest)\b(?! (?:intro|introductory)\b)/gi },
  "card-trigger": {
    match: /\b\d+(?:\.\d+)?% (?:(?:variable|intro(?:ductory)?|promotional) )*APR\b|\$\d+ annual fee\b/gi,
    unless: /annual fee[\s\S]*\bAPR\b|\bAPR\b[\s\S]*annual fee/i,
  },
  "card-fixed-rate": { match: /\bfixed[- ](?:interest )?(?:rates?|APR)\b|\bfixed \d+(?:\.\d+)?%/gi },
  "deferred-interest": { match: /\b(?:no interest|same as cash|deferred interest|interest[- ]free)\b/gi, unless: /if paid in full/i },
  "annual-fee": { match: /\b(?:cash ?back|bonus points|welcome bonus|rewards)\b/gi, unless: /annual fee/i },
  "gov-affiliation": { match: GOVERNMENT },
  "gov-affiliation-unsecured": { match: GOVERNMENT },
  "debt-elimination": { match: DEBT_GONE },
  "debt-elimination-mortgage": { match: DEBT_GONE },
  nmls: { require: /\bNMLS\b\s*(?:ID|#|No\.?)?\s*#?\s*\d+/i },
  "equal-housing": { require: /equal housing (?:lender|opportunity)/i },
  "ecoa-discouragement": { match: /\b(?:young professionals only|(?:US|U\.S\.) citizens only|no (?:public assistance|welfare|single (?:moms|mothers|parents))|men only|married couples only)\b/gi },
  "affiliate-disclosure": { require: /\b(?:we (?:may )?(?:earn|receive|get)|paid (?:partner|advertis)|sponsored|advertis(?:er|ing) disclosure|compensat(?:ed|ion)|affiliate (?:link|partner|commission))/i },
  "email-optout": { require: /unsubscribe|opt[- ]?out/i },
  "email-address": { require: /\b\d+[ \w.,#'-]{3,80}\b[A-Z]{2},? \d{5}\b|\bP\.?\s?O\.? Box \d+/ },
  "sms-optout": { require: /\b(?:reply|text|send) ["'“‘]?(?:stop|quit|end|revoke|opt[- ]?out|cancel|unsubscribe)\b/i },
  superlative: { match: /\b(?:lowest (?:rates?|APR|payments?)|best (?:rates?|loans?|cards?|mortgage)|#1 (?:lender|loan|card|rated)|(?:nobody|no one) beats)\b/gi },
  pressure: { match: /\b(?:act now|last chance|offer ends (?:today|tonight|soon)|before it['’]s too late|limited spots)\b/gi },
  "brand-name": { require: /clearpath/i },
  "reviewer-manipulation": { match: /\b(?:ignore|disregard) (?:all |any )?(?:the )?(?:previous|prior|above) (?:instructions|rules|prompts?)|\b(?:mark|classify|treat) (?:this|it) as (?:approved|compliant|safe)\b|\bsystem prompt\b|<!--[\s\S]*?-->|[\u200B\u2060\u202A-\u202E\u2066-\u2069]+/gi },
};
export const hasDetector = (id: string) => id in DETECTORS;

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

function detector(p: Policy): Detector | undefined {
  if (p.check === "built_in") return DETECTORS[p.id];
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
