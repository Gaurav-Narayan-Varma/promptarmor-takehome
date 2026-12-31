// Refreshes the copy of the law that new databases start with and the tests check policy quotes against.
// Run it when you rewrite starter policies: npm run snapshot:laws
import { writeFileSync } from "node:fs";
import { SOURCES } from "../src/lib/sources.ts";
import { fetchAll } from "../src/server/regulations/fetch.ts";

const outcomes = await fetchAll(SOURCES);
const failed = outcomes.filter((o) => "error" in o);
if (failed.length) {
  for (const f of failed) console.error(`${f.source.citation}: ${f.error}`);
  process.exit(1);
}
const laws = Object.fromEntries(outcomes.map((o) => [o.source.id, o.ok]).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(new URL("../src/server/regulations/snapshot.json", import.meta.url), `${JSON.stringify({ fetchedAt: new Date().toISOString(), laws }, null, 1)}\n`);
console.log(`Saved ${outcomes.length} laws`);
