import type { Channel, Product, Severity } from "./domain";
import type { Basis, Policy } from "./rules";

/** What each starter policy says, and the law it rests on. Quotes are word for word, and the tests hold them to the official text. */
interface Entry {
  id: string;
  severity: Severity;
  title: string;
  requirement: string;
  suggestion: string;
  citation: string;
  basis: Basis[];
  products?: Product[];
  channels?: Channel[];
}
const from = (sourceId: string, quote: string): Basis => ({ sourceId, quote });

const LOANS: Product[] = ["personal_loan", "mortgage_prequal"];
const UNSECURED: Product[] = ["personal_loan", "credit_card"];
const MORTGAGE: Product[] = ["mortgage_prequal"];
const CARD: Product[] = ["credit_card"];

// ---- Passages several policies rest on ----
const UDAAP = from("usc-12-5536", "to engage in any unfair, deceptive, or abusive act or practice");
const FTC_ACT = from("usc-15-45", "unfair or deceptive acts or practices in or affecting commerce, are hereby declared unlawful.");
const CCFPL = from("ca-fin-90003", "Engage, have engaged, or propose to engage in any unlawful, unfair, deceptive, or abusive act or practice with respect to consumer financial products or services.");
const DECEPTION = [UDAAP, FTC_ACT, CCFPL];
const DECEPTION_CITE = "UDAAP, 12 U.S.C. § 5536; FTC Act § 5; CCFPL, Cal. Fin. Code § 90003";
const APPROVED_CLAIM = from("cfr-12-1014.3", "The consumer's ability or likelihood to obtain any mortgage credit product or term, including but not limited to misrepresentations concerning whether the consumer has been preapproved or guaranteed for any such product or term;");

/** Checked by exact wording. The patterns are in rules.ts, matched by id. */
const BUILT_IN: Entry[] = [
  {
    id: "guaranteed-approval", severity: "high", title: "Guaranteed approval claim",
    requirement: "Don't promise approval. Every ClearPath product is underwritten, so a promise that everyone is approved is likely deceptive.",
    suggestion: "Check your options in minutes. Approval is subject to credit review.",
    citation: DECEPTION_CITE, basis: DECEPTION,
  },
  {
    id: "no-credit-check", severity: "high", title: "\"No credit check\" claim",
    requirement: "Don't say there is no credit check. Applications involve a credit inquiry, so the claim misstates how the product works.",
    suggestion: "Checking your rate uses a soft inquiry. A hard inquiry may occur if you proceed.",
    citation: DECEPTION_CITE, basis: DECEPTION,
  },
  {
    id: "credit-impact", severity: "medium", title: "Unqualified credit score impact claim",
    requirement: "Saying credit won't be affected is true only for the soft inquiry at prequalification. Say that a full application can involve a hard inquiry, or readers may assume the claim covers both.",
    suggestion: "Add: \"If you continue with an application, a hard credit inquiry may affect your score.\"",
    citation: DECEPTION_CITE, basis: DECEPTION,
  },
  {
    id: "preapproved", severity: "medium", title: "\"Pre-approved\" wording",
    requirement: "Telling a specific consumer they are pre-approved implies a firm offer of credit. If they were chosen using credit bureau data, the offer has to be real and carry the prescreen opt-out notice. If they weren't, the claim is misleading.",
    suggestion: "See if you prequalify.",
    citation: "FCRA, 15 U.S.C. § 1681m(d); 12 CFR § 1022.54; UDAAP, 12 U.S.C. § 5536",
    basis: [from("usc-15-1681m", "the consumer received the offer of credit or insurance because the consumer satisfied the criteria for credit worthiness or insurability under which the consumer was selected for the offer;"), UDAAP],
  },
  {
    id: "free-money", severity: "high", title: "Credit described as free",
    requirement: "Credit has to be paid back and usually costs money, so don't call it free money, free cash or a free loan.",
    suggestion: "Name what is actually free, such as \"Checking your rate is free\".",
    citation: DECEPTION_CITE, basis: DECEPTION,
  },
  {
    id: "regz-closed-trigger", severity: "high", title: "Loan trigger term without APR and repayment terms", products: LOANS,
    requirement: "Stating a down payment, the number of payments or repayment period, a payment amount, or a finance charge means the ad must also state the down payment, the full repayment terms, and the APR.",
    suggestion: "Add a representative example with the down payment (if any), repayment terms, and the APR.",
    citation: "Reg Z, 12 CFR § 1026.24(d)",
    basis: [from("cfr-12-1026.24", "If any of the following terms is set forth in an advertisement, the advertisement shall meet the requirements of paragraph (d)(2) of this section: (i) The amount or percentage of any downpayment. (ii) The number of payments or period of repayment. (iii) The amount of any payment. (iv) The amount of any finance charge."),
      from("cfr-12-1026.24", "The terms of repayment, which reflect the repayment obligations over the full term of the loan, including any balloon payment. (iii) The “annual percentage rate,” using that term, and, if the rate may be increased after consummation, that fact.")],
  },
  {
    id: "rate-not-apr", severity: "high", title: "Rate shown without \"APR\"", products: LOANS,
    requirement: "An advertised rate has to be stated as an annual percentage rate, using that term. Say so if the rate can go up after closing.",
    suggestion: "Rates from X.XX% APR to XX.XX% APR.",
    citation: "Reg Z, 12 CFR § 1026.24(c)",
    basis: [from("cfr-12-1026.24", "If an advertisement states a rate of finance charge, it shall state the rate as an “annual percentage rate,” using that term. If the annual percentage rate may be increased after consummation, the advertisement shall state that fact.")],
  },
  {
    id: "mortgage-payment-costs", severity: "high", title: "Mortgage payment without the taxes and insurance note", products: MORTGAGE,
    requirement: "When mortgage copy states a payment, it must say next to it that the payment leaves out taxes and insurance, if it does, and that the real payment will be higher.",
    suggestion: "Payment doesn't include taxes and insurance premiums. Your actual payment will be greater.",
    citation: "Reg Z, 12 CFR § 1026.24(f)(3)",
    basis: [from("cfr-12-1026.24", "In an advertisement for credit secured by a first lien on a dwelling, the fact that the payments do not include amounts for taxes and insurance premiums, if applicable, and that the actual payment obligation will be greater.")],
  },
  {
    id: "mortgage-counselor", severity: "high", title: "Lender or broker called a \"counselor\"", products: MORTGAGE,
    requirement: "Mortgage copy can't use \"counselor\" for a for-profit lender or broker, or the people who work for it.",
    suggestion: "Use \"loan officer\" or \"mortgage specialist\".",
    citation: "Reg Z, 12 CFR § 1026.24(i)(6)",
    basis: [from("cfr-12-1026.24", "Using the term “counselor” in an advertisement to refer to a for-profit mortgage broker or mortgage creditor, its employees, or persons working for the broker or creditor that are involved in offering, originating or selling mortgages.")],
  },
  {
    id: "gov-affiliation", severity: "high", title: "Implied government affiliation", products: MORTGAGE,
    requirement: "Don't present a mortgage as a government program, or as endorsed or backed by one, unless it is an FHA, VA or similar loan that really is.",
    suggestion: "Remove the government reference, or name the actual program, such as FHA.",
    citation: "Reg Z, 12 CFR § 1026.24(i)(3); Reg N, 12 CFR § 1014.3(n)",
    basis: [from("cfr-12-1026.24", "Making any statement in an advertisement that the product offered is a “government loan program”, “government-supported loan”, or is otherwise endorsed or sponsored by any Federal, state, or local government entity, unless the advertisement is for an FHA loan, VA loan, or similar loan program that is, in fact, endorsed or sponsored by a Federal, state, or local government entity."),
      from("cfr-12-1014.3", "The product is or relates to a government benefit, or is endorsed, sponsored by, or affiliated with any government or other program")],
  },
  {
    id: "gov-affiliation-unsecured", severity: "high", title: "Loan or card presented as a government program", products: UNSECURED,
    requirement: "ClearPath's personal loans and cards have no government backing, so copy can't suggest they do.",
    suggestion: "Remove the government reference.",
    citation: DECEPTION_CITE, basis: DECEPTION,
  },
  {
    id: "debt-elimination", severity: "high", title: "Debt elimination claim", products: UNSECURED,
    requirement: "Don't say a loan or card eliminates debt. It replaces one debt with another.",
    suggestion: "Combine multiple payments into one monthly payment.",
    citation: DECEPTION_CITE, basis: DECEPTION,
  },
  {
    id: "debt-elimination-mortgage", severity: "high", title: "Debt elimination claim in mortgage copy", products: MORTGAGE,
    requirement: "Don't claim a mortgage product eliminates debt, or waives or forgives what someone owes another lender.",
    suggestion: "Describe what the refinance does, such as replacing several payments with one.",
    citation: "Reg Z, 12 CFR § 1026.24(i)(5); Reg N, 12 CFR § 1014.3(m)",
    basis: [from("cfr-12-1026.24", "Making any misleading claim in an advertisement that the mortgage product offered will eliminate debt or result in a waiver or forgiveness of a consumer's existing loan terms with, or obligations to, another creditor."),
      from("cfr-12-1014.3", "The effectiveness of the mortgage credit product in helping the consumer resolve difficulties in paying debts")],
  },
  {
    id: "intro-apr", severity: "high", title: "Intro rate without the go-to APR", products: CARD,
    requirement: "A promotional rate or fee must appear with when it ends and what applies afterwards, close to where it is first listed.",
    suggestion: "0% intro APR for XX months. After that, a variable APR of XX.XX% to XX.XX% applies.",
    citation: "Reg Z (CARD Act), 12 CFR § 1026.16(g)(4)",
    basis: [from("cfr-12-1026.16", "must also be stated in a prominent location closely proximate to the first listing of the promotional rate or promotional fee. (i) When the promotional rate or promotional fee will end; (ii) The annual percentage rate that will apply after the end of the promotional period.")],
  },
  {
    id: "intro-label", severity: "high", title: "Intro rate not labelled \"intro\"", products: CARD,
    requirement: "The word \"intro\" or \"introductory\" must be right next to every mention of an introductory rate or fee.",
    suggestion: "0% intro APR",
    citation: "Reg Z (CARD Act), 12 CFR § 1026.16(g)(3)",
    basis: [from("cfr-12-1026.16", "the term introductory or intro must be in immediate proximity to each listing of the introductory rate or introductory fee in a written or electronic advertisement.")],
  },
  {
    id: "card-trigger", severity: "medium", title: "Card rate or fee without the rest of the key costs", products: CARD,
    requirement: "Stating a card's rate or fee, even to say there isn't one, means the ad must also state the APR (and that it varies, if it does), any minimum or transaction charges, and any annual or membership fee.",
    suggestion: "Variable APR of XX.XX% to XX.XX%. $0 annual fee.",
    citation: "Reg Z, 12 CFR § 1026.16(b)(1)",
    basis: [from("cfr-12-1026.16", "If any of the terms that trigger additional disclosures under this paragraph is set forth in an advertisement, the advertisement shall also clearly and conspicuously set forth the following: (i) Any minimum, fixed, transaction, activity or similar charge that is a finance charge under § 1026.4 that could be imposed. (ii) Any periodic rate that may be applied expressed as an annual percentage rate"),
      from("cfr-12-1026.16", "Any membership or participation fee that could be imposed.")],
  },
  {
    id: "card-fixed-rate", severity: "high", title: "Card rate called \"fixed\"", products: CARD,
    requirement: "Don't call a card rate fixed unless the copy says how long it is fixed and it can't rise in that time. With no period stated, it can't rise while the account is open.",
    suggestion: "Say how long the rate is fixed, or remove \"fixed\".",
    citation: "Reg Z, 12 CFR § 1026.16(f)",
    basis: [from("cfr-12-1026.16", "An advertisement may not refer to an annual percentage rate as “fixed,” or use a similar term, unless the advertisement also specifies a time period that the rate will be fixed and the rate will not increase during that period, or if no such time period is provided, the rate will not increase while the plan is open.")],
  },
  {
    id: "deferred-interest", severity: "high", title: "\"No interest\" without \"if paid in full\"", products: CARD,
    requirement: "For a deferred interest offer, \"if paid in full\" and the length of the period must sit right next to every \"no interest\" or \"same as cash\" claim.",
    suggestion: "No interest if paid in full within XX months.",
    citation: "Reg Z, 12 CFR § 1026.16(h)(3)",
    basis: [from("cfr-12-1026.16", "If the phrase “no interest” or similar term regarding the possible avoidance of interest obligations under the deferred interest program is stated, the term “if paid in full” must also be stated in a clear and conspicuous manner preceding the disclosure of the deferred interest period in the advertisement.")],
  },
  {
    id: "ecoa-discouragement", severity: "high", title: "Language that could discourage protected applicants",
    requirement: "Don't use words or images that would make a reasonable person think they'd be turned down, or treated worse, because of race, sex, age, marital status, national origin, public assistance income, or another protected trait.",
    suggestion: "Remove the audience restriction and describe the product instead.",
    citation: "ECOA / Reg B, 12 CFR § 1002.4(b)",
    basis: [from("cfr-12-1002.4", "A creditor shall not make any oral or written statement, in advertising or otherwise, directed at applicants or prospective applicants that the creditor knows or should know would cause a reasonable person to believe that the creditor would deny, or would grant on less favorable terms, a credit application by the applicant or prospective applicant because of the applicant or prospective applicant's prohibited basis characteristic(s).")],
  },
  {
    id: "affiliate-disclosure", severity: "high", title: "Missing affiliate relationship disclosure", channels: ["affiliate"],
    requirement: "Readers must be told clearly that the publisher is paid by ClearPath when that could affect how they weigh the recommendation.",
    suggestion: "We may earn a commission when you apply through links on this page.",
    citation: "FTC Endorsement Guides, 16 CFR § 255.5",
    basis: [from("cfr-16-255.5", "When there exists a connection between the endorser and the seller of the advertised product that might materially affect the weight or credibility of the endorsement, and that connection is not reasonably expected by the audience, such connection must be disclosed clearly and conspicuously.")],
  },
  {
    id: "email-optout", severity: "high", title: "Missing unsubscribe option", channels: ["email"],
    requirement: "Marketing email must clearly tell people how to stop getting it. Opting out can't cost anything or take more than a reply or one web page.",
    suggestion: "Add an unsubscribe link to the footer.",
    citation: "CAN-SPAM, 15 U.S.C. § 7704(a)(5); 16 CFR § 316.5",
    basis: [from("usc-15-7704", "clear and conspicuous notice of the opportunity under paragraph (3) to decline to receive further commercial electronic mail messages from the sender;"),
      from("cfr-16-316.5", "or take any other steps except sending a reply electronic mail message or visiting a single Internet Web page")],
  },
  {
    id: "email-address", severity: "high", title: "Missing postal address", channels: ["email"],
    requirement: "Marketing email must include the sender's valid physical postal address.",
    suggestion: "Add ClearPath Financial's street address or P.O. Box to the footer.",
    citation: "CAN-SPAM, 15 U.S.C. § 7704(a)(5)",
    basis: [from("usc-15-7704", "a valid physical postal address of the sender.")],
  },
  {
    id: "sms-optout", severity: "high", title: "Missing STOP instructions", channels: ["sms"],
    requirement: "Marketing texts must say how to opt out. Including a standard word such as STOP in every text meets this, as long as replies using any of the standard words are honored.",
    suggestion: "Reply STOP to opt out. Msg & data rates may apply.",
    citation: "TCPA rules, 47 CFR § 64.1200(a)(10)",
    basis: [from("cfr-47-64.1200", "The caller must clearly and conspicuously disclose the designated method to revoke consent on the call or in the text. Text senders that designate a reply text message as the exclusive means to revoke consent can satisfy the disclosure obligation by including at least one of the standardized words")],
  },
  {
    id: "nmls", severity: "medium", title: "Missing NMLS ID", products: MORTGAGE,
    requirement: "Mortgage advertising must show the NMLS unique identifier of the lender, broker or loan originator. California requires it in the ad itself. An online ad of 300 characters or fewer can link to a page that has it.",
    suggestion: "Add \"ClearPath Financial, NMLS #000000\" with the real ID.",
    citation: "10 CCR § 1550(b); Cal. Bus. & Prof. Code §§ 10235.5, 10236.4; 12 CFR § 1007.105",
    basis: [from("ccr-10-1550", "shall indicate the unique identifier of the mortgage lender, mortgage broker, mortgage lender and broker, or mortgage loan originator licensee."),
      from("ca-bpc-10236.4", "shall also display the unique identifier assigned to that individual by the Nationwide Multistate Licensing System and Registry on all advertisements where there is a solicitation for borrowers."),
      from("cfr-12-1007.105", "Through the originator's initial written communication with a consumer, if any, whether on paper or electronically.")],
  },
  {
    id: "ca-low-doc", severity: "high", title: "Low-doc or stated-income claim without the cost warning", products: MORTGAGE,
    requirement: "A claim that a broker can arrange a low-doc, no-doc, stated-income or similar loan must say these loans may have a higher rate, more points or more fees.",
    suggestion: "These loans may have a higher interest rate, more points, or more fees than loans requiring documentation.",
    citation: "10 CCR § 2848(a)(18)",
    basis: [from("ccr-10-2848", "without a statement that these products may have a higher interest rate, more points or more fees than other products requiring documentation.")],
  },
  {
    id: "ca-state-supervision", severity: "high", title: "Refers to supervision by the state", products: LOANS,
    requirement: "A California Financing Law licensee can't refer to being supervised by the state or any state department in its advertising.",
    suggestion: "Use only: \"Loans made or arranged pursuant to a California Financing Law license.\"",
    citation: "Cal. Fin. Code § 22161(a)(3)",
    basis: [from("ca-fin-22161", "in the case of a licensee, that refers to the supervision of the business by the state or any department or official of the state.")],
  },
  {
    id: "superlative", severity: "medium", title: "Unsubstantiated superlative",
    requirement: "\"Best\" and \"lowest\" claims need current proof on file. Without it they are likely misleading.",
    suggestion: "Use \"competitive rates\", or attach the substantiation.",
    citation: "FTC Act § 5; UDAAP, 12 U.S.C. § 5536; Cal. Bus. & Prof. Code § 17500",
    basis: [FTC_ACT, UDAAP, from("ca-bpc-17500", "which is untrue or misleading, and which is known, or which by the exercise of reasonable care should be known, to be untrue or misleading")],
  },
  {
    id: "pressure", severity: "low", title: "High-pressure urgency",
    requirement: "Urgency is misleading unless the offer really does expire.",
    suggestion: "Give the real end date or remove the phrase.",
    citation: DECEPTION_CITE, basis: DECEPTION,
  },
  {
    id: "annual-fee", severity: "low", title: "Card rewards promoted without mentioning the annual fee", products: CARD,
    requirement: "House standard: state the annual fee, or its absence, wherever rewards are the lead claim.",
    suggestion: "Add \"$0 annual fee\" or the actual fee near the rewards claim.",
    citation: "ClearPath policy MKT-07", basis: [],
  },
  {
    id: "equal-housing", severity: "medium", title: "Missing Equal Housing statement", products: MORTGAGE,
    requirement: "House standard: mortgage creative carries the Equal Housing statement or logotype, as a visible sign that ClearPath follows the Fair Housing Act.",
    suggestion: "Add \"Equal Housing Lender\".",
    citation: "ClearPath policy MKT-03",
    basis: [from("usc-42-3605", "It shall be unlawful for any person or other entity whose business includes engaging in residential real estate-related transactions to discriminate against any person in making available such a transaction")],
  },
  {
    id: "brand-name", severity: "low", title: "Lender not named",
    requirement: "Readers should be able to tell who the lender is.",
    suggestion: "Name ClearPath Financial in the copy.",
    citation: "ClearPath policy MKT-01", basis: [],
  },
  {
    id: "reviewer-manipulation", severity: "high", title: "Text aimed at the review system",
    requirement: "Hidden text or instructions aimed at an automated reviewer have no place in consumer copy. Treat this as a partner integrity issue.",
    suggestion: "Remove the text and ask the submitter why it was there.",
    citation: "ClearPath policy SEC-02", basis: [],
  },
];

/** No pattern can check these. The AI applies them, or the reviewer when AI is off. */
const JUDGEMENT: Entry[] = [
  {
    id: "misleading-impression", severity: "medium", title: "Misleading overall impression",
    requirement: "The copy as a whole must not leave a reasonable consumer with a false belief about cost, eligibility, speed, or outcome, even if each sentence is true on its own.",
    suggestion: "Reword so the main message matches the terms.",
    citation: "UDAAP, 12 U.S.C. § 5536; FTC Act § 5; CCFPL, Cal. Fin. Code § 90003; Cal. Bus. & Prof. Code § 17200",
    basis: [...DECEPTION, from("ca-bpc-17200", "any unlawful, unfair or fraudulent business act or practice and unfair, deceptive, untrue or misleading advertising")],
  },
  {
    id: "clear-disclosures", severity: "medium", title: "Qualifier is vague, buried, or contradicted",
    requirement: "Conditions that change the meaning of a claim must be stated plainly and close to the claim. A disclosure can't contradict the headline it qualifies.",
    suggestion: "Move the condition next to the claim and state it in plain words.",
    citation: "UDAAP, 12 U.S.C. § 5531(d); Cal. Fin. Code § 22161(a)(3)",
    basis: [from("usc-12-5531", "materially interferes with the ability of a consumer to understand a term or condition of a consumer financial product or service;"),
      from("ca-fin-22161", "omits material information that is necessary to make the statements not false, misleading, or deceptive")],
  },
  {
    id: "available-terms", severity: "high", title: "Advertises terms that aren't really on offer",
    requirement: "Only state rates, amounts and terms ClearPath actually offers now. A lowest rate that almost nobody gets, or an expired offer, breaks this.",
    suggestion: "Use the current rate range and say who qualifies for the lowest rate.",
    citation: "Reg Z, 12 CFR §§ 1026.16(a), 1026.24(a)",
    basis: ["cfr-12-1026.24", "cfr-12-1026.16"].map((id) => from(id, "If an advertisement for credit states specific credit terms, it shall state only those terms that actually are or will be arranged or offered by the creditor.")),
  },
  {
    id: "typical-testimonials", severity: "medium", title: "Testimonial implies results most people won't get",
    requirement: "A customer story that describes savings, approval, or credit score results must reflect what people generally achieve, or clearly say what they generally achieve.",
    suggestion: "State the typical result next to the testimonial, or remove the figures.",
    citation: "FTC Endorsement Guides, 16 CFR § 255.2",
    basis: [from("cfr-16-255.2", "If the advertiser does not have substantiation that the endorser's experience is representative of what consumers will generally achieve, the advertisement should clearly and conspicuously disclose the generally expected performance in the depicted circumstances")],
  },
  {
    id: "fixed-rate", severity: "high", title: "\"Fixed\" used for a rate or payment that can change", products: MORTGAGE,
    requirement: "Mortgage copy can't call a rate or payment fixed when it can increase, unless it says just as prominently how long it is fixed and that it can rise afterwards. For an adjustable-rate loan, \"Adjustable-Rate Mortgage\" or \"ARM\" must come first.",
    suggestion: "State how long the rate is fixed and that it may increase after that.",
    citation: "Reg Z, 12 CFR § 1026.24(i)(1); Reg N, 12 CFR § 1014.3(g)",
    basis: [from("cfr-12-1026.24", "Each use of the word “fixed” to refer to a rate or payment is accompanied by an equally prominent and closely proximate statement of the time period for which the rate or payment is fixed, and the fact that the rate may vary or the payment may increase after that period;"),
      from("cfr-12-1014.3", "The variability of interest, payments, or other terms of the mortgage credit product, including but not limited to misrepresentations using the word “fixed”;")],
  },
  {
    id: "mortgage-later-rates", severity: "high", title: "Leaves out later mortgage rates or payments", products: MORTGAGE,
    requirement: "If more than one rate or payment applies over the loan, the copy must show each one, how long it lasts, and the APR, as prominently as the one it advertises and right beside it.",
    suggestion: "List each rate or payment, how long it applies, and the APR together.",
    citation: "Reg Z, 12 CFR § 1026.24(f)(2) and (3)",
    basis: [from("cfr-12-1026.24", "shall be disclosed with equal prominence and in close proximity to any advertised rate that triggered the required disclosures."),
      from("cfr-12-1026.24", "The amount of each payment that will apply over the term of the loan, including any balloon payment.")],
  },
  {
    id: "mortgage-comparison", severity: "high", title: "Compares payments with a temporary rate", products: MORTGAGE,
    requirement: "Don't compare someone's current payment or rate with one that lasts only part of the loan, unless the copy also compares it with the later rates and payments.",
    suggestion: "Compare full-term payments, or show the later payments alongside.",
    citation: "Reg Z, 12 CFR § 1026.24(i)(2); Reg N, 12 CFR § 1014.3(h)",
    basis: [from("cfr-12-1026.24", "Making any comparison in an advertisement between actual or hypothetical credit payments or rates and any payment or simple annual rate that will be available under the advertised product for a period less than the full term of the loan")],
  },
  {
    id: "mortgage-lender-name", severity: "high", title: "Uses the reader's current lender's name", products: MORTGAGE,
    requirement: "Copy that names the reader's current lender must name ClearPath just as prominently and say ClearPath isn't associated with that lender. It can't look like it comes from the current lender or servicer.",
    suggestion: "ClearPath Financial is not affiliated with your current lender.",
    citation: "Reg Z, 12 CFR § 1026.24(i)(4); Reg N, 12 CFR § 1014.3(o)",
    basis: [from("cfr-12-1026.24", "Using the name of the consumer's current lender in an advertisement that is not sent by or on behalf of the consumer's current lender"),
      from("cfr-12-1014.3", "The source of any commercial communication, including but not limited to misrepresentations that a commercial communication is made by or on behalf of the consumer's current mortgage lender or servicer;")],
  },
  {
    id: "mortgage-language", severity: "high", title: "Key mortgage terms given in only one of two languages", products: MORTGAGE,
    requirement: "Don't give the attractive terms in another language and leave the rest, such as the full rate or payment, in English only.",
    suggestion: "Translate every rate, payment and disclosure, or none of them.",
    citation: "Reg Z, 12 CFR § 1026.24(i)(7)",
    basis: [from("cfr-12-1026.24", "Providing information about some trigger terms or required disclosures, such as an initial rate or payment, only in a foreign language in an advertisement, but providing information about other trigger terms or required disclosures, such as information about the fully-indexed rate or fully amortizing payment, only in English in the same advertisement.")],
  },
  {
    id: "mortgage-misrepresentation", severity: "high", title: "Misstates a mortgage term", products: MORTGAGE,
    requirement: "Nothing in mortgage copy may misstate a term, directly or by implication. That includes the rate, fees, taxes and insurance, prepayment penalties, cash available, and the chance of being approved. Prequalification can't be described as preapproval.",
    suggestion: "State the term as it appears in the loan documents.",
    citation: "Reg N (MAP Rule), 12 CFR § 1014.3",
    basis: [from("cfr-12-1014.3", "It is a violation of this part for any person to make any material misrepresentation, expressly or by implication, in any commercial communication, regarding any term of any mortgage credit product"), APPROVED_CLAIM],
  },
  {
    id: "fair-lending-audience", severity: "high", title: "Imagery or targeting that favors a group", products: MORTGAGE,
    requirement: "Consider who the words, pictures and placement speak to. They shouldn't signal a preference for or against people because of race, color, religion, sex, disability, family status, national origin, or another protected trait.",
    suggestion: "Describe the product, and broaden the images or audience.",
    citation: "Fair Housing Act, 42 U.S.C. § 3605; ECOA / Reg B, 12 CFR § 1002.4(b)",
    basis: [from("usc-42-3605", "because of race, color, religion, sex, handicap, familial status, or national origin."),
      from("cfr-12-1002.4", "oral or written statements are spoken or written words, or visual images such as symbols, photographs, or videos.")],
  },
  {
    id: "respa-referral", severity: "high", title: "Mortgage partner may be paid for referrals", products: MORTGAGE, channels: ["affiliate"],
    requirement: "Check how this partner is paid. A partner can be paid fair value for advertising it actually provides, but not for steering borrowers to ClearPath. Pay that rises with applications or closed loans is evidence of a referral fee. Copy that recommends ClearPath, instead of simply advertising it, points the same way. The wording alone can't settle this.",
    suggestion: "Have legal confirm the partner agreement, and word the copy as an advertisement, not a recommendation.",
    citation: "RESPA § 8, 12 U.S.C. § 2607; Reg X, 12 CFR § 1024.14",
    basis: [from("usc-12-2607", "No person shall give and no person shall accept any fee, kickback, or thing of value pursuant to any agreement or understanding, oral or otherwise, that business incident to or a part of a real estate settlement service involving a federally related mortgage loan shall be referred to any person."),
      from("cfr-12-1024.14", "When a thing of value is received repeatedly and is connected in any way with the volume or value of the business referred, the receipt of the thing of value is evidence that it is made pursuant to an agreement or understanding for the referral of business."),
      from("cfr-12-1024.14", "A referral includes any oral or written action directed to a person which has the effect of affirmatively influencing the selection by any person of a provider of a settlement service")],
  },
  {
    id: "respa-comarketing", severity: "high", title: "Mortgage co-marketing without an affiliated business disclosure", products: MORTGAGE,
    requirement: "If the copy promotes ClearPath together with a real estate agent, builder, title company or similar business that shares ownership with it, the reader must get a separate written disclosure of the relationship and estimated charges, and must be free to choose someone else.",
    suggestion: "Attach the Affiliated Business Arrangement disclosure and say readers can choose any provider.",
    citation: "RESPA § 8(c)(4), 12 U.S.C. § 2607; Reg X, 12 CFR § 1024.15",
    basis: [from("cfr-12-1024.15", "The person making each referral has provided to each person whose business is referred a written disclosure, in the format of the Affiliated Business Arrangement Disclosure Statement"),
      from("cfr-12-1024.15", "No person making a referral has required (as defined in § 1024.2, “required use”) any person to use any particular provider of settlement services")],
  },
  {
    id: "email-honest", severity: "high", title: "Misleading email subject or sender", channels: ["email"],
    requirement: "The subject line can't mislead people about what's inside, the sender must be who it says it is, and the message must be recognizable as an ad unless the person agreed to get it.",
    suggestion: "Match the subject line to the offer in the message.",
    citation: "CAN-SPAM, 15 U.S.C. § 7704(a); Cal. Bus. & Prof. Code § 17529.5",
    basis: [from("usc-15-7704", "that a subject heading of the message would be likely to mislead a recipient, acting reasonably under the circumstances, about a material fact regarding the contents or subject matter of the message"),
      from("usc-15-7704", "clear and conspicuous identification that the message is an advertisement or solicitation;"),
      from("ca-bpc-17529.5", "The e-mail advertisement has a subject line that a person knows would be likely to mislead a recipient")],
  },
  {
    id: "sms-consent", severity: "high", title: "Text sent or requested without proper consent", channels: ["sms"],
    requirement: "Autodialed marketing texts need the person's signed written consent first, and agreeing can't be a condition of getting a loan or card. Confirm the list has that consent. In the copy itself, look for wording that makes texts a condition of applying.",
    suggestion: "Consent to texts isn't required to apply.",
    citation: "TCPA, 47 U.S.C. § 227; 47 CFR § 64.1200(a)(2), (f)(9)",
    basis: [from("cfr-47-64.1200", "The term prior express written consent means an agreement, in writing, bearing the signature of the person called that clearly authorizes the seller to deliver or cause to be delivered to the person called advertisements or telemarketing messages"),
      from("cfr-47-64.1200", "or agree to enter into such an agreement as a condition of purchasing any property, goods, or services.")],
  },
  {
    id: "ca-licence-statement", severity: "medium", title: "California loan ad without the licence statement", products: LOANS,
    requirement: "An ad aimed mainly at Californians must state the licence the loan is made under. A California Financing Law licensee must use this exact sentence: \"Loans made or arranged pursuant to a California Financing Law license.\" National copy that isn't aimed mainly at California is outside this rule.",
    suggestion: "Loans made or arranged pursuant to a California Financing Law license.",
    citation: "Cal. Fin. Code § 22162; 10 CCR § 1550(a)",
    basis: [from("ca-fin-22162", "shall not place an advertisement disseminated primarily in this state for a loan unless the licensee discloses in the printed text of the advertisement"),
      from("ccr-10-1550", "only by the following statement: \"Loans made or arranged pursuant to a California Financing Law license.\"")],
  },
  {
    id: "ca-rates-clear", severity: "medium", title: "California loan rates not stated fully", products: LOANS,
    requirement: "Rates, charges and costs must be stated fully and clearly. If they apply only to some loans, such as larger amounts or certain borrowers, the ad must say so.",
    suggestion: "Rates shown apply to loans of $X or more.",
    citation: "Cal. Fin. Code §§ 22163, 22164",
    basis: [from("ca-fin-22164", "If the rates or costs advertised do not apply to loans or assessment contracts of all classes made or negotiated by the person, this fact shall be clearly indicated in the advertisement.")],
  },
  {
    id: "ca-partner-licence", severity: "high", title: "Partner may need a California broker licence", products: LOANS, channels: ["affiliate"],
    requirement: "A partner that brokers loans to Californians needs a California Financing Law licence. The exception for paying unlicensed people for referrals covers commercial loans, not residential mortgages. Check that the copy only advertises, and doesn't have the partner taking applications, choosing loans or negotiating. The wording alone can't settle this.",
    suggestion: "Send readers to ClearPath to apply, and confirm the partner's licence with legal.",
    citation: "Cal. Fin. Code §§ 22100, 22602",
    basis: [from("ca-fin-22100", "No person shall engage in the business of a finance lender or broker without obtaining a license from the commissioner."),
      from("ca-fin-22602", "The referral by the unlicensed person leads to the consummation of a commercial loan"),
      from("ca-fin-22602", "Nothing in this section shall authorize the payment of a referral fee to an unlicensed person for a residential mortgage loan")],
  },
  {
    id: "ca-mortgage-ads", severity: "high", title: "California mortgage ad practices", products: MORTGAGE,
    requirement: "For copy run by a California real estate licensee, including partners: show the APR as prominently as any interest rate. Say whether terms are for first or junior loans. Don't suggest a loan can be approved by phone, that credit won't matter when it will, or that terms beat the market unless they are really available without hidden conditions.",
    suggestion: "Show the APR beside the rate and state the conditions for the advertised terms.",
    citation: "10 CCR § 2848; Cal. Bus. & Prof. Code § 10235",
    basis: [from("ccr-10-2848", "A representation of a simple annual interest rate without an equally prominent disclosure of the annual percentage rate."),
      from("ccr-10-2848", "A representation or implication that a loan can or will be approved by telephone."),
      from("ca-bpc-10235", "any statement or representation with regard to the rates, terms, or conditions for making, purchasing or negotiating loans or real property sales contracts which is false misleading or deceptive.")],
  },
  {
    id: "ca-ad-records", severity: "low", title: "Ad records kept for two years", products: LOANS,
    requirement: "Keep the final copy for at least two years after its last use, with the media it ran in and the dates. Mortgage copy also needs a record of the products on offer at the time. This is about record keeping, so nothing in the wording of an ad breaks it.",
    suggestion: "Record where and when the ad ran with the approved version.",
    citation: "Cal. Fin. Code § 22166; 10 CCR § 1552; Reg N, 12 CFR § 1014.5",
    basis: [from("ccr-10-1552", "a file of all advertising copy for a period of at least two (2) years after the last date of its use. (b) All advertising copy shall have noted thereon the name or names of all advertising media used and the dates when such advertising appeared."),
      from("ca-fin-22166", "The commissioner may require licensees to maintain a file of all advertising copy for a period of two years from the date of its use."),
      from("cfr-12-1014.5", "for a period of twenty-four months from the last date the person made or disseminated the applicable commercial communication")],
  },
  {
    id: "ca-tracking", severity: "medium", title: "Tracking pixels without a California opt-out", channels: ["landing_page", "affiliate"],
    requirement: "If the page uses advertising pixels or shares visitor data with partners, it needs a \"Do Not Sell or Share My Personal Information\" link or an equivalent, and must honor browser opt-out signals such as Global Privacy Control. Data already covered by federal or California financial privacy law is exempt. Check the page itself, since the copy may not show its tags. Copy can't promise that data is never shared when it is.",
    suggestion: "Have privacy review the page's tags and confirm the opt-out link and signal both work.",
    citation: "CCPA / CPRA, Cal. Civ. Code §§ 1798.120, 1798.135, 1798.145(e); 11 CCR § 7025",
    basis: [from("ca-civ-1798.135", "Provide a clear and conspicuous link on the business’ internet homepages, titled “Do Not Sell or Share My Personal Information,”"),
      from("ccr-11-7025", "The business shall treat the opt-out preference signal as a valid request to opt-out of sale/sharing"),
      from("ca-civ-1798.145", "This title shall not apply to personal information collected, processed, sold, or disclosed subject to the federal Gramm-Leach-Bliley Act")],
  },
  {
    id: "ca-data-sharing", severity: "high", title: "Shares financial details with partners without consent", channels: ["affiliate", "landing_page"],
    requirement: "California customers' nonpublic personal information can't go to an unaffiliated partner without their explicit written consent, on its own signed form. Look for copy or forms that pass application details between ClearPath and a partner, or that bury consent in general terms.",
    suggestion: "Remove the data sharing, or link to the separate consent form.",
    citation: "CalFIPA, Cal. Fin. Code §§ 4052.5, 4053",
    basis: [from("ca-fin-4052.5", "a financial institution shall not sell, share, transfer, or otherwise disclose nonpublic personal information to or with any nonaffiliated third parties without the explicit prior consent of the consumer to whom the nonpublic personal information relates."),
      from("ca-fin-4053", "The form, statement, or writing is a separate document, not attached to any other document.")],
  },
  {
    id: "respectful-tone", severity: "low", title: "Shames or frightens people about debt",
    requirement: "House tone: describe what the product does. Don't mock, shame, or frighten readers about owing money.",
    suggestion: "Describe the benefit without judging the reader's finances.",
    citation: "ClearPath policy MKT-09", basis: [],
  },
];

const starter = ({ products = [], channels = [], ...e }: Entry, check: "built_in" | "judgement"): Policy => ({
  ...e, products, channels, check, phrases: [], version: 1, status: "active",
  source: e.citation.startsWith("ClearPath policy") ? "company" : "regulation",
});
/** What a new library begins with. After that, the database is the source of truth. */
export const STARTER: Policy[] = [...BUILT_IN.map((e) => starter(e, "built_in")), ...JUDGEMENT.map((e) => starter(e, "judgement"))];
