/** Small words that match everything. */
const STOP = new Set("a an and are as at be been but by can do does for from has have how i if in into is it its me my no not of on or our should so that the their them there these they this to us was we were what when where which who why will with would you your".split(" "));
/** Light stemming, so "approvals", "approved" and "approve" meet. */
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ments?|ations?|ings?|als?|ies|ed|es|s|e|y)$/, "") : w);
export const words = (text: string) =>
  (text.toLowerCase().replace(/[’']/g, "").match(/[a-z0-9]+(?:\.[0-9]+)*/g) ?? []).filter((w) => !STOP.has(w)).map(stem);

/** Ranks texts against a query (BM25), best first. Texts sharing no words with it are left out. */
export function rank<T>(items: T[], textOf: (x: T) => string, query: string): T[] {
  const terms = [...new Set(words(query))];
  if (!terms.length || !items.length) return [];
  const docs = items.map((item) => {
    const counts = new Map<string, number>();
    const all = words(textOf(item));
    for (const w of all) counts.set(w, (counts.get(w) ?? 0) + 1);
    return { item, counts, length: all.length };
  });
  const average = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  const weight = new Map(terms.map((t) => {
    const n = docs.filter((d) => d.counts.has(t)).length;
    return [t, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))];
  }));
  return docs
    .map((d) => ({ item: d.item, score: terms.reduce((sum, t) => {
      const f = d.counts.get(t) ?? 0;
      return sum + (weight.get(t)! * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * d.length) / average));
    }, 0) }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((d) => d.item);
}

/** Splits long text at line breaks into passages of about this size. */
export function passages(text: string, size = 1200): string[] {
  const out: string[] = [];
  let now = "";
  for (const line of text.split("\n").flatMap((l) => l.match(new RegExp(`[\\s\\S]{1,${size}}(?:\\s|$)|[\\s\\S]{1,${size}}`, "g")) ?? [])) {
    if (now && now.length + line.length > size) {
      out.push(now.trim());
      now = "";
    }
    now += `${line}\n`;
  }
  if (now.trim()) out.push(now.trim());
  return out;
}
