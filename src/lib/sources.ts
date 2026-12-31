export const JURISDICTIONS = { federal: "Federal", california: "California" };
export type Jurisdiction = keyof typeof JURISDICTIONS;

export type Locator =
  | { from: "ecfr"; title: number; part: number; section: string }
  /** The official commentary on one section, cut out of a part's Supplement I. */
  | { from: "commentary"; title: number; part: number; section: string }
  | { from: "uscode"; title: number; section: string }
  | { from: "ca-code"; code: string; section: string }
  | { from: "ca-regs"; title: number; section: string };

export interface Source {
  id: string;
  jurisdiction: Jurisdiction;
  /** The law it belongs to, used to group the page. */
  law: string;
  citation: string;
  locator: Locator;
}

const cfr = (law: string, title: number, ...sections: string[]): Source[] =>
  sections.map((section) => ({
    id: `cfr-${title}-${section}`, jurisdiction: "federal", law, citation: `${title} CFR § ${section}`,
    locator: { from: "ecfr", title, part: Number(section.split(".")[0]), section },
  }));
const usc = (law: string, title: number, ...sections: string[]): Source[] =>
  sections.map((section) => ({ id: `usc-${title}-${section}`, jurisdiction: "federal", law, citation: `${title} U.S.C. § ${section}`, locator: { from: "uscode", title, section } }));
const CODES: Record<string, string> = { FIN: "Cal. Fin. Code", BPC: "Cal. Bus. & Prof. Code", CIV: "Cal. Civ. Code" };
const cal = (law: string, code: string, ...sections: string[]): Source[] =>
  sections.map((section) => ({ id: `ca-${code.toLowerCase()}-${section}`, jurisdiction: "california", law, citation: `${CODES[code]} § ${section}`, locator: { from: "ca-code", code, section } }));
const ccr = (law: string, title: number, ...sections: string[]): Source[] =>
  sections.map((section) => ({ id: `ccr-${title}-${section}`, jurisdiction: "california", law, citation: `${title} CCR § ${section}`, locator: { from: "ca-regs", title, section } }));

const REG_Z = "TILA and CARD Act (Regulation Z)";

/** Every law the library is built on. Adding a line here is enough for the next sync to fetch it. */
export const SOURCES: Source[] = [
  ...usc("UDAAP (Dodd-Frank and FTC Act)", 12, "5531", "5536"),
  ...usc("UDAAP (Dodd-Frank and FTC Act)", 15, "45"),
  ...cfr("FTC Endorsement Guides", 16, "255.1", "255.2", "255.5"),
  ...usc("CAN-SPAM Act", 15, "7704"),
  ...cfr("CAN-SPAM Act", 16, "316.5"),
  ...usc("Telephone Consumer Protection Act", 47, "227"),
  ...cfr("Telephone Consumer Protection Act", 47, "64.1200"),
  ...cfr(REG_Z, 12, "1026.16", "1026.24", "1026.60"),
  { id: "commentary-1026.16", jurisdiction: "federal", law: REG_Z, citation: "Official commentary on 12 CFR § 1026.16", locator: { from: "commentary", title: 12, part: 1026, section: "1026.16" } },
  { id: "commentary-1026.24", jurisdiction: "federal", law: REG_Z, citation: "Official commentary on 12 CFR § 1026.24", locator: { from: "commentary", title: 12, part: 1026, section: "1026.24" } },
  ...usc("Fair Credit Reporting Act", 15, "1681m"),
  ...cfr("Fair Credit Reporting Act", 12, "1022.54"),
  ...cfr("ECOA (Regulation B)", 12, "1002.4", "1002.6", "1002.9"),
  ...usc("Fair Housing Act", 42, "3604", "3605"),
  ...cfr("Fair Housing Act", 24, "100.75"),
  ...cfr("Mortgage Acts and Practices (Regulation N)", 12, "1014.3", "1014.5"),
  ...usc("RESPA (Regulation X)", 12, "2607"),
  ...cfr("RESPA (Regulation X)", 12, "1024.14", "1024.15"),
  ...cfr("SAFE Act (mortgage licensing)", 12, "1007.105", "1008.103"),
  ...cal("California Financing Law", "FIN", "22100", "22157", "22161", "22162", "22163", "22164", "22165", "22166", "22602"),
  ...ccr("California Financing Law", 10, "1550", "1552"),
  ...cal("California Consumer Financial Protection Law", "FIN", "90003"),
  ...cal("California unfair competition and false advertising", "BPC", "17200", "17500", "17529.5"),
  ...cal("California mortgage advertising", "BPC", "10235", "10235.5", "10236.4"),
  ...ccr("California mortgage advertising", 10, "2848"),
  ...cal("CCPA and CPRA", "CIV", "1798.100", "1798.120", "1798.135", "1798.145"),
  ...ccr("CCPA and CPRA", 11, "7025"),
  ...cal("CalFIPA (financial privacy)", "FIN", "4052.5", "4053"),
];

/** Parts watched in the Federal Register for rules that are proposed or not yet in effect. */
export const WATCHED_PARTS: [title: number, part: number][] = [
  [12, 1002], [12, 1007], [12, 1008], [12, 1014], [12, 1022], [12, 1024], [12, 1026], [16, 255], [16, 316], [24, 100],
];

const BY_ID = new Map(SOURCES.map((s) => [s.id, s]));
export const sourceOf = (id: string) => BY_ID.get(id);

/** Spacing, invisible joiners and quote style differ between publishers. The words must not. */
export const normalise = (s: string) =>
  s.replace(/[\u2060\u200B\u00AD]/g, "").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

/** Is this passage in the official text, word for word? " … " marks words left out, and the pieces must appear in order. */
export function quoteFound(text: string, quote: string) {
  const law = normalise(text);
  let at = 0;
  for (const piece of normalise(quote).split(" … ")) {
    const i = law.indexOf(piece, at);
    if (i < 0) return false;
    at = i + piece.length;
  }
  return true;
}
