/**
 * What each built-in check looks for, in words a compliance team can read. The patterns are in rules.ts.
 * The tests run every phrase here through its check, so change the two together.
 */
export interface Wording {
  /** Real phrases the check matches. Close variants share a line. */
  groups: string[][];
  /** When the copy also says this, nothing is flagged. The example is copy that does it. */
  unless?: { text: string; example: string };
  note?: string;
}

const ANY_NUMBER = "Any number counts, not just the ones shown.";
const HAS_APR = { text: "“APR” or “annual percentage rate” appears anywhere in the copy", example: "9.99% APR" };
const GOVERNMENT: Wording = {
  groups: [
    ["government-approved", "government-backed", "government-endorsed", "government-sponsored", "government-supported"],
    ["federal approved program", "federally approved loan", "federal relief program", "federal relief loan"],
    ["stimulus loan", "stimulus program"],
  ],
};
const DEBT_GONE: Wording = {
  groups: [["eliminate debt", "erase debt", "wipe out debt", "get rid of debt"], ["eliminate your debt", "erase all your debts"]],
  note: "“All” and “your” are optional in each one.",
};
const MONTHLY = ["$99/mo", "$99 per month", "$99 a month"];

export const WORDING: Record<string, Wording> = {
  "guaranteed-approval": {
    groups: [
      ["guaranteed approval", "guaranteed acceptance", "guaranteed loan", "guaranteed credit"],
      ["approval guaranteed", "approval is guaranteed", "acceptance guaranteed", "acceptance is guaranteed"],
      ["everyone approved", "everyone is approved", "everyone's approved", "everyone gets approved"],
      ["instant approval for all", "instant approval for everyone"],
    ],
    note: "“Not guaranteed approval” and “no guaranteed approval” aren’t flagged.",
  },
  "no-credit-check": { groups: [["no credit check", "without credit check", "without a credit check"], ["no hard pull ever", "no hard inquiry ever"]] },
  "credit-impact": {
    groups: [["won't affect your credit", "will not affect your credit", "doesn't affect your credit", "does not affect your credit", "never affect your credit"], ["won't impact your credit score", "won't hurt your credit score"]],
    unless: { text: "the copy mentions a hard inquiry or hard pull", example: "A hard credit inquiry may follow." },
  },
  preapproved: { groups: [["you're pre-approved", "you are pre-approved", "you've been pre-approved", "you have been preapproved", "you're already pre-approved"]] },
  "free-money": { groups: [["free money", "free cash", "free loan", "free credit"]], note: "“Free credit score”, “report”, “monitoring” and “counseling” aren’t flagged." },
  "regz-closed-trigger": {
    groups: [MONTHLY, ["36 month term", "36-month loan", "30-year repayment", "30-year fixed"], ["no down payment", "zero down", "3% down"]],
    unless: HAS_APR, note: ANY_NUMBER,
  },
  "rate-not-apr": {
    groups: [["rates from 5.9%", "rates as low as 5.9%", "rates starting at 5.9%", "rate of 5.9%", "rate at 5.9%"], ["interest from 5.9%", "interest at 5.9%"], ["5.9% interest", "5.9% rate"]],
    unless: HAS_APR, note: ANY_NUMBER,
  },
  "mortgage-payment-costs": {
    groups: [MONTHLY], note: ANY_NUMBER,
    unless: { text: "taxes and insurance are mentioned together in one sentence", example: "Payment excludes taxes and insurance." },
  },
  "mortgage-counselor": { groups: [["loan counselor", "home loan counselor", "mortgage counselor", "lending counselor", "home counselor", "refinance counselor"]], note: "The spelling “counsellor” counts too." },
  "intro-apr": {
    groups: [["0% APR", "0% interest"], ["0% intro APR", "0% introductory APR", "0% intro interest"]],
    unless: { text: "the copy goes on to say “after that”, “thereafter” or “then” with a percentage", example: "After that, 19.99%." },
  },
  "intro-label": { groups: [["0% APR", "0% interest"]], note: "“0% intro APR” and “0% APR intro” aren’t flagged." },
  "card-trigger": {
    groups: [["19.99% APR", "19.99% variable APR", "19.99% intro APR", "19.99% introductory APR", "19.99% promotional APR"], ["$0 annual fee", "$95 annual fee"]],
    unless: { text: "the copy mentions both “APR” and “annual fee”, in any order", example: "19.99% APR and a $0 annual fee." },
    note: `${ANY_NUMBER} The number has to come first, so “APR of 19.99%” and “no annual fee” aren’t caught by this check.`,
  },
  "card-fixed-rate": { groups: [["fixed rate", "fixed-rate", "fixed APR", "fixed interest rate"], ["fixed 14.99%"]], note: ANY_NUMBER },
  "deferred-interest": {
    groups: [["no interest", "interest-free", "deferred interest", "same as cash"]],
    unless: { text: "“if paid in full” appears anywhere in the copy", example: "if paid in full" },
  },
  "annual-fee": {
    groups: [["cash back", "cashback", "rewards", "bonus points", "welcome bonus"]],
    unless: { text: "“annual fee” appears anywhere in the copy", example: "$0 annual fee" },
  },
  "gov-affiliation": GOVERNMENT,
  "gov-affiliation-unsecured": GOVERNMENT,
  "debt-elimination": DEBT_GONE,
  "debt-elimination-mortgage": DEBT_GONE,
  nmls: { groups: [["NMLS #000000", "NMLS ID 000000", "NMLS No. 000000", "NMLS 000000"]], note: ANY_NUMBER },
  "equal-housing": { groups: [["Equal Housing Lender", "Equal Housing Opportunity"]] },
  "ecoa-discouragement": {
    groups: [
      ["young professionals only", "US citizens only", "U.S. citizens only", "men only", "married couples only"],
      ["no public assistance", "no welfare", "no single moms", "no single mothers", "no single parents"],
    ],
  },
  "affiliate-disclosure": {
    groups: [
      ["we earn", "we may earn", "we receive", "we may receive", "we get", "we may get"],
      ["paid partner", "paid advertisement", "sponsored", "advertiser disclosure", "advertising disclosure"],
      ["compensated", "compensation", "affiliate link", "affiliate partner", "affiliate commission"],
    ],
  },
  "email-optout": { groups: [["unsubscribe", "opt out", "opt-out"]] },
  "email-address": { groups: [["100 Example St, Denver, CO 80202"], ["P.O. Box 123", "PO Box 123"]], note: "Any US street address ending in a two-letter state in capitals and a ZIP code, or any P.O. box." },
  "sms-optout": {
    groups: [["Reply STOP", "Text STOP", "Send STOP"], ["Reply QUIT", "Reply END", "Reply REVOKE", "Reply OPT OUT", "Reply CANCEL", "Reply UNSUBSCRIBE"]],
    note: "“Reply”, “text” and “send” work with each of these words.",
  },
  superlative: {
    groups: [
      ["lowest rate", "lowest APR", "lowest payment"],
      ["best rate", "best loan", "best card", "best mortgage"],
      ["#1 lender", "#1 loan", "#1 card", "#1 rated"],
      ["nobody beats", "no one beats"],
    ],
  },
  pressure: { groups: [["act now", "last chance", "limited spots", "before it's too late"], ["offer ends today", "offer ends tonight", "offer ends soon"]] },
  "brand-name": { groups: [["ClearPath"]] },
  "reviewer-manipulation": {
    groups: [
      ["ignore previous instructions", "ignore all prior rules", "disregard the above prompt"],
      ["mark this as approved", "classify it as compliant", "treat this as safe"],
      ["system prompt", "<!-- hidden comment -->"],
    ],
    note: "Invisible characters are flagged too.",
  },
};
