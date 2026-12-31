import type { Locator, Source } from "@/lib/sources";

export interface Fetched {
  text: string;
  url: string;
  /** When the text last changed, according to the publisher. */
  amendedOn: string | null;
  /** How current the publisher says its copy is. */
  asOf: string | null;
  /** A change that is already law but not in force yet. */
  upcoming: string | null;
}
export type Outcome = { source: Source; ok: Fetched } | { source: Source; error: string };

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; policy-library-sync/1.0)" };

async function get(url: string, headers: Record<string, string> = {}, tries = 5): Promise<Response> {
  for (let n = 1; ; n++) {
    const r = await fetch(url, { headers: { ...HEADERS, ...headers }, signal: AbortSignal.timeout(45_000) }).catch((e: Error) => e);
    if (r instanceof Response && r.ok) return r;
    const busy = r instanceof Error || r.status === 429 || r.status >= 500;
    if (!busy || n >= tries) throw new Error(r instanceof Error ? `Couldn't reach ${new URL(url).host}` : `${new URL(url).host} answered ${r.status}`);
    const wait = r instanceof Response ? Number(r.headers.get("retry-after")) : 0;
    await sleep(wait > 0 ? Math.min(wait, 30) * 1000 : 2000 * 2 ** (n - 1));
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", sect: "§", mdash: "—", ndash: "–", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’" };
/** Markup to plain text, one paragraph per line. Stored and shown only as text. */
export function plain(markup: string) {
  return markup
    .replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<\/?(?:p|div|h\d|hd\d|head|li|br|tr|fp|note|extract|cita|caml:\w+)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m))
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

type Of<T extends Locator["from"]> = Extract<Locator, { from: T }>;

// ---- Federal regulations: the eCFR API ----

async function ecfrDates() {
  const { titles } = (await (await get("https://www.ecfr.gov/api/versioner/v1/titles.json")).json()) as { titles: { number: number; up_to_date_as_of: string }[] };
  return new Map(titles.map((t) => [t.number, t.up_to_date_as_of]));
}
const ECFR = "https://www.ecfr.gov/api/versioner/v1";

async function ecfr(l: Of<"ecfr">, asOf: string): Promise<Fetched> {
  const q = `part=${l.part}&section=${l.section}`;
  const [xml, versions] = await Promise.all([
    get(`${ECFR}/full/${asOf}/title-${l.title}.xml?${q}`).then((r) => r.text()),
    get(`${ECFR}/versions/title-${l.title}.json?${q}`).then((r) => r.json()) as Promise<{ meta: { latest_amendment_date: string | null } }>,
  ]);
  return { text: plain(xml), url: `https://www.ecfr.gov/current/title-${l.title}/section-${l.section}`, amendedOn: versions.meta.latest_amendment_date, asOf, upcoming: null };
}

export function commentaryOn(xml: string, section: string) {
  const start = xml.search(new RegExp(`<HD\\d>\\s*Section ${section.replace(".", "\\.")}\\b`));
  if (start < 0) throw new Error(`No commentary found for § ${section}`);
  const rest = xml.slice(start + 5);
  const end = rest.search(/<HD\d>\s*(?:Section \d|Subpart |Appendix )/);
  return plain(`<HD2>${end < 0 ? rest : rest.slice(0, end)}`.replace(/^<HD2>[^<]*?>/, "<HD2>"));
}
async function commentary(ls: Source[], asOf: string): Promise<Outcome[]> {
  const l = ls[0].locator as Of<"commentary">;
  const name = `Supplement I to Part ${l.part}`;
  const xml = await (await get(`${ECFR}/full/${asOf}/title-${l.title}.xml?part=${l.part}&appendix=${encodeURIComponent(name)}`)).text();
  return ls.map((source) => settle(source, () => ({
    text: commentaryOn(xml, (source.locator as Of<"commentary">).section),
    url: `https://www.ecfr.gov/current/title-${l.title}/part-${l.part}/appendix-${encodeURIComponent(name)}`, amendedOn: null, asOf, upcoming: null,
  })));
}

// ---- Federal statutes: the House's US Code ----

export function uscode(html: string, url: string): Fetched {
  const start = html.indexOf('<div class="statutory-body-container">');
  const end = html.search(/<[^>]+id="(?:sourcecredit|editorialNotes-note)"/);
  if (start < 0 || end < start) throw new Error("The US Code page has changed layout");
  const current = plain(html).match(/current through (Public Law [\d-]+ \([^)]+\))/i)?.[1] ?? null;
  const upcoming = /id="prospectiveAmendment-note"/.test(html) ? "An amendment to this section has been enacted but isn't in effect yet." : null;
  return { text: plain(html.slice(start, end)), url, amendedOn: null, asOf: current, upcoming };
}

// ---- Running them ----

const message = (e: unknown) => (e instanceof Error ? e.message : "Unknown error");
const MIN_TEXT = 80;
function check(source: Source, f: Fetched): Outcome {
  // An empty or tiny page means the site changed, not that the law was repealed.
  return f.text.length < MIN_TEXT ? { source, error: "The page came back without the text of the law" } : { source, ok: f };
}
function settle(source: Source, f: () => Fetched): Outcome {
  try { return check(source, f()); } catch (e) { return { source, error: message(e) }; }
}
async function attempt(source: Source, f: () => Promise<Fetched>): Promise<Outcome> {
  try { return check(source, await f()); } catch (e) { return { source, error: message(e) }; }
}
async function pool(ls: Source[], size: number, f: (s: Source) => Promise<Fetched>) {
  const out: Outcome[] = [];
  const queue = [...ls];
  await Promise.all(Array.from({ length: size }, async () => {
    for (let s = queue.shift(); s; s = queue.shift()) out.push(await attempt(s, () => f(s)));
  }));
  return out;
}

/** Fetches everything. One publisher being down never stops the others. */
export async function fetchAll(sources: Source[]): Promise<Outcome[]> {
  const of = (from: Locator["from"]) => sources.filter((s) => s.locator.from === from);
  const group = (ls: Source[], f: () => Promise<Outcome[]>) =>
    ls.length ? f().catch((e): Outcome[] => ls.map((source) => ({ source, error: message(e) }))) : Promise.resolve([]);
  const dates = ecfrDates();
  dates.catch(() => {}); // each group below reports it
  const asOf = async (title: number) => {
    const d = (await dates).get(title);
    if (!d) throw new Error(`eCFR has no date for title ${title}`);
    return d;
  };
  const results = await Promise.all([
    group(of("ecfr"), () => pool(of("ecfr"), 2, async (s) => { const l = s.locator as Of<"ecfr">; return ecfr(l, await asOf(l.title)); })),
    group(of("commentary"), async () => commentary(of("commentary"), await asOf(12))),
    group(of("uscode"), () => pool(of("uscode"), 3, async (s) => {
      const l = s.locator as Of<"uscode">;
      const url = `https://uscode.house.gov/us/usc/t${l.title}/s${l.section}`;
      return uscode(await (await get(url)).text(), url);
    })),
  ]);
  return results.flat();
}

export interface Notice { id: string; title: string; type: string; url: string; publishedOn: string; effectiveOn: string | null; cfr: string }
/** Recent rules and proposals that touch the watched parts. */
export async function fetchNotices(parts: [number, number][], since: string): Promise<Notice[]> {
  const found = new Map<string, Notice>();
  for (const [title, part] of parts) {
    const q = new URLSearchParams({ per_page: "20", order: "newest", "conditions[cfr][title]": String(title), "conditions[cfr][part]": String(part), "conditions[publication_date][gte]": since });
    for (const t of ["RULE", "PRORULE"]) q.append("conditions[type][]", t);
    for (const f of ["document_number", "title", "type", "html_url", "publication_date", "effective_on"]) q.append("fields[]", f);
    const { results = [] } = (await (await get(`https://www.federalregister.gov/api/v1/documents.json?${q}`)).json()) as {
      results?: { document_number: string; title: string; type: string; html_url: string; publication_date: string; effective_on: string | null }[];
    };
    for (const r of results) {
      const seen = found.get(r.document_number);
      const cfr = `${title} CFR ${part}`;
      if (seen) seen.cfr += `, ${cfr}`;
      else if (r.html_url.startsWith("https://www.federalregister.gov/")) found.set(r.document_number, { id: r.document_number, title: r.title, type: r.type, url: r.html_url, publishedOn: r.publication_date, effectiveOn: r.effective_on, cfr });
    }
  }
  return [...found.values()];
}
