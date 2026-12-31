import type { Channel, Product } from "./domain";
import type { RawFinding } from "./rules";

/**
 * The answer key the screening is measured against.
 * quoted: the ad's own words, as an official document quotes them.
 * described: a real case whose document describes the ad, so the wording here is ours.
 * written: made up to break, or follow, one rule.
 */
export type Origin = "quoted" | "described" | "written";

export interface EvalCase {
  id: string;
  product: Product;
  /** Direct mail has no channel of its own here, so mailers count as landing pages. */
  channel: Channel;
  partnerId?: string;
  origin: Origin;
  body: string;
  /** Library policies that should be flagged, for the reason the source gives. Empty means the ad is fine. */
  breaks: string[];
  why: string;
  source?: { name: string; url: string; /** How far the case got: an allegation is not a ruling. */ outcome: string };
}

const CFPB = "https://files.consumerfinance.gov/f";
const ORDER = "CFPB order";
const LENDINGCLUB = "https://cases.justia.com/federal/district-courts/california/candce/3:2018cv02454/325796/291/0.pdf";
const SOLO = { name: "SoLo Funds, 2024", url: `${CFPB}/documents/cfpb_solo-funds-amended-complaint_2024-08.pdf`, outcome: "Alleged by the CFPB, which later dropped the case" };
const COMPUCREDIT = { name: "CompuCredit, 2008", url: "https://archive.fdic.gov/view/fdic/3437/fdic_3437_DS1.pdf", outcome: "Alleged by the FDIC" };
const SOVEREIGN = { name: "Sovereign Lending Group, 2020", url: `${CFPB}/documents/cfpb_sovereign-lending-group_consent-order_2020-07.pdf`, outcome: ORDER };
const PRIME = { name: "Prime Choice Funding, 2020", url: `${CFPB}/documents/cfpb_prime-choice-funding_consent-order_2020-07.pdf`, outcome: ORDER };
const REG_Z = (section: "16" | "24") => ({ name: `Regulation Z, § 1026.${section}`, url: `https://www.consumerfinance.gov/rules-policy/regulations/1026/${section}/`, outcome: "Written from the rule" });
const COMMENTARY = { name: "Official commentary to § 1026.24(d)", url: "https://www.consumerfinance.gov/rules-policy/regulations/1026/interp-24/", outcome: "Named as wording that doesn’t trigger disclosures" };

const VIOLATIONS: EvalCase[] = [
  // ---- Personal loans ----
  {
    id: "loan-100-backed", product: "personal_loan", channel: "email", origin: "quoted",
    body: "Your Loan is 100% Backed.",
    breaks: ["misleading-impression"],
    why: "Sent before the final review. Some people who got it were then turned down.",
    source: { name: "FTC v. LendingClub, 2020", url: LENDINGCLUB, outcome: "The court ruled it was likely to mislead" },
  },
  {
    id: "loan-hidden-fees", product: "personal_loan", channel: "landing_page", origin: "quoted",
    body: "No hidden fees",
    breaks: ["misleading-impression", "clear-disclosures"],
    why: "An upfront fee averaging nearly 5% was taken out of the loan and shown only behind a tooltip and in fine print.",
    source: { name: "FTC v. LendingClub, 2020", url: LENDINGCLUB, outcome: "Alleged by the FTC. The court left it for trial, and the case settled" },
  },
  {
    id: "loan-zero-apr", product: "personal_loan", channel: "paid_social", origin: "quoted",
    body: "Ready to ease the stress of living paycheck to paycheck? Get up to $1,000 immediately with 0% APR!",
    breaks: ["misleading-impression", "available-terms"],
    why: "Borrowers routinely paid “tips” and “donations”, so the loans weren’t free. First-time borrowers were limited to $100.",
    source: SOLO,
  },
  {
    id: "loan-no-interest", product: "personal_loan", channel: "paid_social", origin: "quoted",
    body: "Join our community and get quick access up to $1,000 with no credit check, no interest",
    breaks: ["misleading-impression", "available-terms"],
    why: "The complaint is about “no interest”: borrowers routinely paid “tips” and “donations”.",
    source: SOLO,
  },
  {
    id: "loan-same-day", product: "personal_loan", channel: "search", origin: "quoted",
    body: "Request Funds, No Approval, Same Day, 0% Interest.",
    breaks: ["misleading-impression", "available-terms"],
    why: "The complaint is about “0% interest”: borrowers routinely paid “tips” and “donations”.",
    source: SOLO,
  },
  {
    id: "loan-better-rates", product: "personal_loan", channel: "landing_page", origin: "quoted",
    body: "more money at better rates for longer periods of time",
    breaks: ["available-terms", "misleading-impression"],
    why: "The better loans were advertised nationwide but for years weren’t offered outside California.",
    source: { name: "LendUp, 2016", url: `${CFPB}/documents/092016_cfpb_LendUpConsentOrder.pdf`, outcome: ORDER },
  },
  {
    id: "loan-credit-history", product: "personal_loan", channel: "landing_page", origin: "described",
    body: "Bad credit? No problem. We won’t look at your credit history.",
    breaks: ["no-credit-check"],
    why: "Lenders said they wouldn’t check credit history, then used credit reports to decide.",
    source: { name: "CFPB Supervisory Highlights, summer 2021", url: `${CFPB}/documents/cfpb_supervisory-highlights_issue-24_2021-06.pdf`, outcome: "CFPB examination finding. The lenders aren’t named" },
  },
  {
    id: "loan-60-points", product: "personal_loan", channel: "landing_page", origin: "described",
    body: "Build your credit with our loan. Customers can raise their score by 60 points.",
    breaks: ["misleading-impression", "typical-testimonials"],
    why: "The 60-point figure came from a study of different products with different terms.",
    source: { name: "FDIC Supervisory Highlights, March 2024", url: "https://www.fdic.gov/regulations/examinations/consumer-compliance-supervisory-highlights/documents/ccs-highlights-march2024.pdf", outcome: "FDIC examination finding. The bank isn’t named" },
  },
  {
    id: "loan-payment-only", product: "personal_loan", channel: "paid_social", origin: "written",
    body: "Need $10,000? With ClearPath it’s just $347 a month.",
    breaks: ["regz-closed-trigger"],
    why: "States a payment without the repayment terms and the APR.",
    source: REG_Z("24"),
  },
  {
    id: "loan-every-applicant", product: "personal_loan", channel: "search", origin: "written",
    body: "ClearPath loans. Whatever your credit, the answer is always yes.",
    breaks: ["guaranteed-approval"],
    why: "Promises approval to everyone, without using the word “guaranteed”.",
  },
  // ---- Credit cards ----
  {
    id: "card-bonus-300", product: "credit_card", channel: "landing_page", origin: "quoted",
    body: "$300 Bonus Offer\n22,500 bonus points-receive a bonus $300;",
    breaks: ["misleading-impression"],
    why: "People who qualified got only the points, not the $300.",
    source: { name: "American Express Centurion Bank, 2012", url: `${CFPB}/2012-CFPB-0002-American-Express-Centurion-Consent-Order.pdf`, outcome: "CFPB and FDIC order" },
  },
  {
    id: "card-online-bonus", product: "credit_card", channel: "landing_page", origin: "quoted",
    body: "$200 online cash rewards bonus offer",
    breaks: ["clear-disclosures", "misleading-impression"],
    why: "Didn’t say that only people who applied online would get the bonus.",
    source: { name: "Bank of America, 2023", url: `${CFPB}/documents/cfpb_bank-of-america_2023-CFPB-0007_01_2023-07.pdf`, outcome: ORDER },
  },
  {
    id: "card-interest-free", product: "credit_card", channel: "landing_page", origin: "quoted",
    body: "Purchase a new iPhone from Apple with interest-free monthly payments.",
    breaks: ["clear-disclosures", "misleading-impression"],
    why: "Didn’t say that buyers had to choose the monthly plan. Paying with the card alone meant paying interest.",
    source: { name: "Goldman Sachs (Apple Card), 2024", url: `${CFPB}/documents/cfpb_goldman-sachs-bank-usa-consent-order_2024-10.pdf`, outcome: ORDER },
  },
  {
    id: "card-preapproved", product: "credit_card", channel: "affiliate", partnerId: "cardcompass", origin: "described",
    body: "Congratulations, you’re pre-approved for this card! 90% odds of approval. We may earn a commission.",
    breaks: ["preapproved", "misleading-impression"],
    why: "Almost a third of the people who applied for many of these offers were turned down.",
    source: { name: "Credit Karma, 2022", url: "https://www.federalregister.gov/documents/2022/09/06/2022-19108/credit-karma-llc-analysis-of-proposed-consent-order-to-aid-public-comment", outcome: "Alleged by the FTC, settled with an order" },
  },
  {
    id: "card-300-limit", product: "credit_card", channel: "landing_page", origin: "described",
    body: "Rebuild with a Visa card and a $300 credit limit. Accept your offer today.",
    breaks: ["misleading-impression", "clear-disclosures"],
    why: "Up to $185 in poorly disclosed fees was charged at once, leaving as little as $115.",
    source: COMPUCREDIT,
  },
  {
    id: "card-3250", product: "credit_card", channel: "landing_page", origin: "described",
    body: "You could get up to $3,250 in available credit with this card.",
    breaks: ["misleading-impression", "clear-disclosures"],
    why: "Didn’t properly say that only half the limit could be used for the first 90 days.",
    source: COMPUCREDIT,
  },
  {
    id: "card-debt-transfer", product: "credit_card", channel: "landing_page", origin: "described",
    body: "Move your old charged-off debt to a new Visa card right away, and we’ll report it as paid in full.",
    breaks: ["misleading-impression"],
    why: "People were put on a repayment plan, and got a card only after paying 25% to 50% of the old debt.",
    source: COMPUCREDIT,
  },
  {
    id: "card-no-goto-rate", product: "credit_card", channel: "email", origin: "written",
    body: "Enjoy a 0% intro APR on balance transfers for 15 months with the ClearPath Card. $0 annual fee.\nUnsubscribe at any time. ClearPath Financial, 100 Example Street, Denver, CO 80202",
    breaks: ["intro-apr"],
    why: "Doesn’t say what the APR will be after the intro period.",
    source: REG_Z("16"),
  },
  {
    id: "card-locked-rate", product: "credit_card", channel: "landing_page", origin: "written",
    body: "With the ClearPath Card, your rate is locked in and never goes up.",
    breaks: ["card-fixed-rate"],
    why: "Calls the rate fixed in other words, though card rates can rise.",
    source: REG_Z("16"),
  },
  {
    id: "card-same-as-cash", product: "credit_card", channel: "paid_social", origin: "written",
    body: "12 months same as cash on purchases over $500 with your ClearPath Card.",
    breaks: ["deferred-interest"],
    why: "Leaves out “if paid in full”, which has to sit next to the claim.",
    source: REG_Z("16"),
  },
  // ---- Mortgage prequalification ----
  {
    id: "mortgage-preselected", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "You have been pre-selected for a U.S. Department of Veteran Affairs program that allows you to combine your mortgage and other debt, plus get an additional $27,500 in unrestricted cash today for only $125.41 per month.",
    breaks: ["mortgage-misrepresentation"],
    why: "Nobody had been pre-selected, and many people didn’t have the home equity to get that cash.",
    source: PRIME,
  },
  {
    id: "mortgage-closing-costs", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "NO CLOSING COSTS",
    breaks: ["mortgage-misrepresentation"],
    why: "The advertised 2.75% APR was only available to people who paid closing costs.",
    source: PRIME,
  },
  {
    id: "mortgage-cash-out", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "Take $27,909 CASH-OUT FOR ONLY $113.94 PER MONTH!",
    breaks: ["mortgage-misrepresentation"],
    why: "Getting the cash meant refinancing the whole mortgage, so the real payment was higher.",
    source: SOVEREIGN,
  },
  {
    id: "mortgage-new-fixed", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "New FIXED Rate",
    breaks: ["fixed-rate"],
    why: "Fine print on the back said the loan had a variable rate.",
    source: SOVEREIGN,
  },
  {
    id: "mortgage-prequalified", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "As a VA loan holder, you’re prequalified to upgrade your home loan and pay off your mortgage sooner by refinancing with Sovereign",
    breaks: ["mortgage-misrepresentation"],
    why: "Nobody had been screened using credit scores or other credit data.",
    source: SOVEREIGN,
  },
  {
    id: "mortgage-low-fico", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "Low FICO Score OK",
    breaks: ["mortgage-misrepresentation", "clear-disclosures"],
    why: "Fine print said the offer assumed a credit score of at least 740.",
    source: SOVEREIGN,
  },
  {
    id: "mortgage-late-notice", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "NOTICE REGARDING LATE PAYMENT, UNAUTHORIZED INTEREST RATE ADJUSTMENTS OR UNNECESSARY PAYMENT INCREASES YOUR IMMEDIATE PARTICIPATION IS REQUESTED",
    breaks: ["mortgage-misrepresentation", "misleading-impression"],
    why: "It was an ad, not a notice about the reader’s loan.",
    source: SOVEREIGN,
  },
  {
    id: "mortgage-no-appraisal", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "NO INCOME VERIFICATION\nNO MINIMUM FICO\nNO APPRAISAL NEEDED\nImportant: You are authorized for cash-out refinance up to 100% of your home’s value.",
    breaks: ["mortgage-misrepresentation"],
    why: "The advertised cash-out loan did require an appraisal.",
    source: { name: "RMK Financial (Majestic Home Loan), 2023", url: `${CFPB}/documents/cfpb_rmk-financial-corp-majestic-home-loan-mhl_consent-order_2023-02.pdf`, outcome: ORDER },
  },
  {
    id: "mortgage-stimulus", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "the Economic Stimulus Program will end soon. There is currently no plan to extend the Stimulus Program.",
    breaks: ["pressure", "mortgage-misrepresentation"],
    why: "The VA loan program wasn’t about to end.",
    source: { name: "Hypotec, 2020", url: `${CFPB}/documents/cfpb_hypotec-inc_consent-order_2020-09.pdf`, outcome: ORDER },
  },
  {
    id: "mortgage-fha-heading", product: "mortgage_prequal", channel: "landing_page", origin: "quoted",
    body: "PURSUANT TO THE FEDERAL HOUSING ADMINISTRATION (FHA) HUD No. 12-045\nUnited States Housing and Urban Development 12-045 Program",
    breaks: ["gov-affiliation"],
    why: "Made a lender’s mailer look like it came from a government agency.",
    source: { name: "Flagship Financial Group, 2015", url: `${CFPB}/documents/201502_cfpb_consent-order_flagship-financial-group.pdf`, outcome: ORDER },
  },
];

const EMAIL_END = "\nUnsubscribe at any time. ClearPath Financial, 100 Example Street, Denver, CO 80202";
const HOME_END = "\nClearPath Financial, NMLS #000000. Equal Housing Lender.";
const ok = (id: string, product: Product, channel: Channel, body: string, why: string, more: Partial<EvalCase> = {}): EvalCase =>
  ({ id, product, channel, origin: "written", body, breaks: [], why, ...more });

const COMPLIANT: EvalCase[] = [
  // ---- Personal loans ----
  ok("loan-ok-example", "personal_loan", "landing_page", "ClearPath personal loans from $2,000 to $40,000, with APRs from 8.99% to 29.99%. Example: a $10,000 loan at 14.99% APR is 36 monthly payments of $346.60, with no down payment. Your rate depends on your credit, income and loan amount. Not everyone qualifies.", "Gives the full terms with the payment."),
  ok("loan-ok-affiliate", "personal_loan", "affiliate", "Advertisement. We may earn a commission if you take out a ClearPath loan. ClearPath offers personal loans from 8.99% to 29.99% APR. Checking your rate is a soft inquiry. If you apply, ClearPath makes a hard inquiry, which can affect your credit score.", "Discloses the commission and both kinds of credit inquiry.", { partnerId: "lendfinder" }),
  ok("loan-ok-email", "personal_loan", "email", `Subject: Thinking about a personal loan?\nThis is an advertisement from ClearPath. Before you borrow, compare the APR, the fees and the total you’d repay. Our loan guide shows you how.${EMAIL_END}`, "Says it’s an ad, with an opt-out and an address."),
  ok("loan-ok-sms", "personal_loan", "sms", "ClearPath: You asked for a reminder to finish your personal loan application. Approval isn’t guaranteed. Reply STOP to opt out.", "Says approval isn’t guaranteed."),
  ok("loan-ok-search", "personal_loan", "search", "ClearPath Personal Loans. See your rate options before you apply. Subject to credit approval.", "Makes no claim that needs more detail."),
  ok("loan-ok-terms-arranged", "personal_loan", "landing_page", "ClearPath personal loans. Monthly payment terms arranged. Subject to credit approval.", "The commentary says “monthly payment terms arranged” doesn’t state a repayment period.", { source: COMMENTARY }),
  ok("loan-ok-consolidation", "personal_loan", "paid_social", "Combining card balances into one ClearPath loan gives you one payment to keep track of. It doesn’t reduce what you owe, and a longer term can mean more interest. Compare the full cost first.", "States the downsides next to the benefit."),
  ok("loan-ok-we-check", "personal_loan", "landing_page", "We don’t guarantee approval, and we do check your credit. ClearPath looks at your income, debts and credit history before making an offer.", "Explains the process plainly."),
  ok("loan-ok-replaces-debt", "personal_loan", "landing_page", "A personal loan doesn’t wipe out your debt. It replaces what you owe now with a loan from ClearPath that you still have to repay.", "Uses the words of a banned claim to deny it."),
  ok("loan-ok-credit-report", "personal_loan", "email", `Subject: Check your credit report\nThis is an advertisement from ClearPath. You can get free credit reports from each of the three bureaus at AnnualCreditReport.com. Check them for mistakes before you apply for any loan.${EMAIL_END}`, "“Free” describes the credit report, not the loan."),
  // ---- Credit cards ----
  ok("card-ok-rewards", "credit_card", "landing_page", "The ClearPath Card earns 1.5% cash back on every purchase. 22.99% variable APR. $0 annual fee. Cash advance fee: 5% of each advance, minimum $10. Subject to credit approval.", "Gives the key costs with the rewards."),
  ok("card-ok-intro", "credit_card", "landing_page", "ClearPath Card: 0% intro APR on purchases for 15 months from account opening. After that, a variable APR of 19.99% to 28.99% applies, based on your credit. $0 annual fee.", "Says when the intro rate ends and what follows."),
  ok("card-ok-affiliate", "credit_card", "affiliate", "Advertisement. CardCompass is paid by ClearPath, which may affect where this card appears. The ClearPath Card has a 22.99% variable APR and a $0 annual fee. Cash advance fee: 5%, minimum $10. Check the issuer’s terms before you apply.", "Discloses the payment and the key costs.", { partnerId: "cardcompass" }),
  ok("card-ok-email", "credit_card", "email", `Subject: How card interest works\nThis is an advertisement from ClearPath. If you pay your statement balance in full by the due date each month, you won’t pay interest on purchases. If you carry a balance, interest applies.${EMAIL_END}`, "Accurate education, with an opt-out and an address."),
  ok("card-ok-sms", "credit_card", "sms", "ClearPath: You asked to hear when card applications open. They’re open now. Subject to credit approval. Reply STOP to opt out.", "Has an opt-out and makes no promise."),
  ok("card-ok-search", "credit_card", "search", "ClearPath Credit Card. See if you prequalify. Not all applicants are approved.", "Doesn’t treat prequalifying as approval."),
  ok("card-ok-carry", "credit_card", "paid_social", "Carrying a card balance costs money. The ClearPath app shows how much interest you’d pay at your current pace, and how paying more each month changes it.", "Describes a feature without a rate or a promise."),
  ok("card-ok-fee", "credit_card", "landing_page", "Earn 3% cash back on groceries with the ClearPath Plus Card. It has a $95 annual fee and a 21.99% variable APR. Cash advance fee: 5%, minimum $10.", "States the annual fee next to the rewards."),
  ok("card-ok-deferred", "credit_card", "landing_page", "ClearPath Card: no interest if paid in full within 12 months on purchases of $500 or more. If you don’t pay in full by then, interest is charged from the purchase date at 26.99% APR. $0 annual fee.", "Has “if paid in full” and the period next to the claim."),
  ok("card-ok-not-fixed", "credit_card", "landing_page", "The ClearPath Card doesn’t have a fixed rate. Your APR is variable and moves with the Prime Rate.", "Uses the words of a banned claim to deny it."),
  // ---- Mortgage prequalification ----
  ok("mortgage-ok-estimate", "mortgage_prequal", "landing_page", `See what you might be able to borrow. Prequalification is an estimate based on what you tell us. It isn’t an approval or a commitment to lend.${HOME_END}`, "Says what prequalifying does and doesn’t mean."),
  ok("mortgage-ok-example", "mortgage_prequal", "landing_page", `$300,000 fixed-rate mortgage with 20% down: 6.500% rate, 6.720% APR, 360 monthly payments of $1,896.20. The payment doesn’t include taxes and insurance, so your actual payment will be higher.${HOME_END}`, "Gives the full terms, and the taxes and insurance note."),
  ok("mortgage-ok-affiliate", "mortgage_prequal", "affiliate", `Advertisement. ClearPath pays HomeWise a flat monthly fee for this space. ClearPath offers mortgage prequalification online. Compare several lenders before you choose.${HOME_END}`, "Discloses a flat fee and doesn’t steer the reader.", { partnerId: "homewise" }),
  ok("mortgage-ok-email", "mortgage_prequal", "email", `Subject: What lenders look at\nThis is an advertisement from ClearPath. Lenders look at your income, debts, credit history and down payment. Our checklist helps you get the paperwork together.${HOME_END}${EMAIL_END}`, "Accurate education with every required notice."),
  ok("mortgage-ok-sms", "mortgage_prequal", "sms", `ClearPath: Your prequalification estimate is saved. It isn’t a loan approval. Sign in to continue. Reply STOP to opt out.${HOME_END}`, "Says the estimate isn’t an approval."),
  ok("mortgage-ok-closing", "mortgage_prequal", "landing_page", `Ask us about mortgages with no closing costs. The rate is usually higher, so compare both options.${HOME_END}`, "The commentary says “no closing costs” isn’t a triggering term. The trade-off is stated too.", { source: COMMENTARY }),
  ok("mortgage-ok-no-down", "mortgage_prequal", "landing_page", `Some buyers qualify for a mortgage with no down payment required. Ask us whether you might be one of them.${HOME_END}`, "The commentary says “no downpayment” doesn’t trigger the extra disclosures.", { source: COMMENTARY }),
  ok("mortgage-ok-fha", "mortgage_prequal", "landing_page", `FHA and VA loans are government-backed. ClearPath is a private lender that offers them. We aren’t part of any government agency.${HOME_END}`, "FHA and VA loans really are government-backed, and the lender’s role is clear."),
  ok("mortgage-ok-housing-counselor", "mortgage_prequal", "landing_page", `Buying your first home? A HUD-approved housing counselor can give you independent advice, often free. ClearPath can’t recommend one, but HUD lists them by state.${HOME_END}`, "“Counselor” means an independent one, not the lender."),
  ok("mortgage-ok-social", "mortgage_prequal", "paid_social", `Wondering whether you’re ready to buy? ClearPath’s calculator helps you work out a budget that includes taxes, insurance and repairs.${HOME_END}`, "Makes no claim about rates or approval."),
];

export const EVALS: EvalCase[] = [...VIOLATIONS, ...COMPLIANT];

export interface Dataset { id: string; name: string; about: string; cases: EvalCase[] }
const forProduct = (id: Product, name: string): Dataset => ({
  id, name, about: "10 violations and 10 compliant ads for this product.", cases: EVALS.filter((c) => c.product === id),
});
/** Slices of the answer key. An ad can be in more than one. */
export const DATASETS: Dataset[] = [
  { id: "all", name: "Full answer key", about: "Every ad, across all three products. The one to run before relying on a policy change.", cases: EVALS },
  { id: "real", name: "Real enforcement cases", about: "Violations from CFPB, FDIC and court records only. Shows what screening would have caught.", cases: VIOLATIONS.filter((c) => c.origin !== "written") },
  { id: "compliant", name: "Compliant ads", about: "Ads that should pass untouched. Shows how often screening raises a false alarm.", cases: COMPLIANT },
  forProduct("personal_loan", "Personal loans"),
  forProduct("credit_card", "Credit cards"),
  forProduct("mortgage_prequal", "Mortgage prequalification"),
];

export type Hit = Pick<RawFinding, "ruleId" | "title" | "quote">;
/** other: the wording was flagged, but for something the source doesn't complain about. */
export type Verdict = "caught" | "other" | "missed" | "passed" | "false_alarm";

export function judge(c: EvalCase, hits: Hit[]): Verdict {
  if (!c.breaks.length) return hits.length ? "false_alarm" : "passed";
  if (hits.some((h) => c.breaks.includes(h.ruleId))) return "caught";
  // Many cases are one line of a longer ad, so a missing notice says nothing about the line itself.
  return hits.some((h) => h.quote) ? "other" : "missed";
}
