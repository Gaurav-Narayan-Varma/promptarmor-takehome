import { inflateRawSync } from "node:zlib";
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
const iso = (d: Date) => d.toISOString().slice(0, 10);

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

// ---- California statutes: the Legislature's bulk download ----

const CA = "https://downloads.leginfo.legislature.ca.gov/";

interface Entry { offset: number; size: number }
/** Reads single files out of a large remote zip, so a sync moves about 25 MB instead of the whole archive. */
async function remoteZip(url: string) {
  const range = async (from: number, to: number) => {
    const r = await get(url, { range: `bytes=${from}-${to}` });
    if (r.status !== 206) throw new Error("The California download no longer supports partial reads");
    return { body: Buffer.from(await r.arrayBuffer()), total: Number(r.headers.get("content-range")?.split("/")[1]) };
  };
  const { total } = await range(0, 0);
  const tail = (await range(Math.max(0, total - 70_000), total - 1)).body;
  // This archive has more files than the original zip format can count, so prefer the zip64 record.
  const z64 = tail.lastIndexOf(Buffer.from("PK\x06\x06", "latin1"));
  const end = tail.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  if (end < 0) throw new Error("The California download isn't a readable zip");
  const [size, start] = z64 >= 0 ? [Number(tail.readBigUInt64LE(z64 + 40)), Number(tail.readBigUInt64LE(z64 + 48))] : [tail.readUInt32LE(end + 12), tail.readUInt32LE(end + 16)];
  const dir = (await range(start, start + size - 1)).body;
  const entries = new Map<string, Entry>();
  for (let p = 0; p + 46 <= dir.length && dir.readUInt32LE(p) === 0x02014b50; ) {
    const [name, extra, note] = [dir.readUInt16LE(p + 28), dir.readUInt16LE(p + 30), dir.readUInt16LE(p + 32)];
    entries.set(dir.toString("latin1", p + 46, p + 46 + name), { size: dir.readUInt32LE(p + 20), offset: dir.readUInt32LE(p + 42) });
    p += 46 + name + extra + note;
  }
  return async (name: string) => {
    const e = entries.get(name);
    if (!e) throw new Error(`${name} is missing from the California download`);
    const head = (await range(e.offset, e.offset + 29)).body;
    const at = e.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const data = (await range(at, at + e.size - 1)).body;
    return head.readUInt16LE(8) === 0 ? data : inflateRawSync(data);
  };
}

export interface CaRow { effective: string | null; history: string; file: string }
const MONTHS = "January February March April May June July August September October November December".split(" ");
const date = (s: string) => {
  const m = s.match(/(\w+) (\d{1,2}), (\d{4})/);
  return m && MONTHS.includes(m[1]) ? `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
};
/** When a version starts applying. Many are "effective" well before they are "operative". */
const startsOn = (r: CaRow) => {
  const operative = date(r.history.match(/[Oo]perative (\w+ \d{1,2}, \d{4})/)?.[1] ?? "");
  return [r.effective ?? "", operative ?? ""].sort().at(-1)!;
};
/** A section can have several versions on file. Pick the one in force, and name the next one. */
export function inForce(rows: CaRow[], today: string) {
  const sorted = [...rows].sort((a, b) => startsOn(a).localeCompare(startsOn(b)));
  const now = sorted.filter((r) => startsOn(r) <= today).at(-1) ?? sorted[0];
  const next = sorted.find((r) => startsOn(r) > today && r !== now);
  const bill = next?.history.match(/\((\w+ \d+)\)/)?.[1];
  return { now, amendedOn: startsOn(now) || null, upcoming: next ? `A new version${bill ? ` (${bill})` : ""} takes effect on ${startsOn(next)}.` : null };
}

async function california(ls: Source[]): Promise<Outcome[]> {
  const listing = await (await get(CA)).text();
  const latest = [...listing.matchAll(/href="pubinfo_(\d{4})\.zip"/g)].map((m) => m[1]).sort().at(-1);
  if (!latest) throw new Error("The California download page has changed layout");
  const asOf = listing.match(new RegExp(`pubinfo_${latest}\\.zip</a>[\\s\\S]{0,80}?(\\d{4}-\\d\\d-\\d\\d)`))?.[1] ?? null;
  const read = await remoteZip(`${CA}pubinfo_${latest}.zip`);

  const wanted = new Map(ls.map((s) => { const l = s.locator as Of<"ca-code">; return [`${l.code} ${l.section}`, [] as CaRow[]]; }));
  const table = await read("LAW_SECTION_TBL.dat");
  for (let from = 0, to; from < table.length; from = to + 1) {
    to = table.indexOf(10, from);
    if (to < 0) to = table.length;
    const c = table.toString("utf8", from, to).split("\t").map((x) => (x === "NULL" ? "" : x.replace(/^`|`$/g, "")));
    if (c[15] === "Y") wanted.get(`${c[1]} ${c[2]?.replace(/\.$/, "")}`)?.push({ effective: c[6]?.slice(0, 10) || null, history: c[13], file: c[14] });
  }
  return pool(ls, 6, async (source) => {
    const l = source.locator as Of<"ca-code">;
    const rows = wanted.get(`${l.code} ${l.section}`)!;
    if (!rows.length) throw new Error("This section is no longer in the California codes");
    const { now, amendedOn, upcoming } = inForce(rows, iso(new Date()));
    return {
      text: plain((await read(now.file)).toString("utf8")), amendedOn, asOf, upcoming,
      url: `https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=${l.code}&sectionNum=${l.section}`,
    };
  });
}

// ---- California regulations: Cornell's Legal Information Institute ----

export function cornell(html: string) {
  const start = html.indexOf('<div class="statereg-text">');
  const end = html.indexOf('<div class="statereg-notes">');
  if (start < 0 || end < start) throw new Error("The Cornell page has changed layout");
  return plain(html.slice(start, end));
}
async function californiaRegs(ls: Source[]): Promise<Outcome[]> {
  const out: Outcome[] = [];
  for (const source of ls) {
    if (out.length) await sleep(10_000); // the crawl delay their robots.txt asks for
    const l = source.locator as Of<"ca-regs">;
    const url = `https://www.law.cornell.edu/regulations/california/${l.title}-CCR-${l.section}`;
    out.push(await attempt(source, async () => ({ text: cornell(await (await get(url)).text()), url, amendedOn: null, asOf: null, upcoming: null })));
  }
  return out;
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
    group(of("ca-code"), () => california(of("ca-code"))),
    group(of("ca-regs"), () => californiaRegs(of("ca-regs"))),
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
