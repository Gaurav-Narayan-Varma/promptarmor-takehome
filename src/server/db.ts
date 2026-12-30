import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import { seed } from "./seed";

export type Db = NodePgDatabase<typeof schema>;

/** Hosted Postgres when DATABASE_URL is set, otherwise embedded Postgres (PGlite). */
export const isEphemeral = () => !process.env.DATABASE_URL && !!process.env.VERCEL;

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const db = drizzle(new Pool({ connectionString: url, max: 5 }), { schema });
    await db.transaction(async (tx) => {
      // Cold starts can race: only one instance creates and seeds.
      await tx.execute(sql`select pg_advisory_xact_lock(727401)`);
      await tx.execute(sql.raw(schema.DDL));
      await seed(tx as unknown as Db);
    });
    return db;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const memory = process.env.VERCEL || process.env.NODE_ENV === "test";
  const client = new PGlite(memory ? undefined : "./.data");
  await client.exec(schema.DDL);
  // Both drivers share drizzle's Postgres query API; only the raw result type differs.
  const db = drizzle(client, { schema }) as unknown as Db;
  await seed(db);
  return db;
}

const g = globalThis as unknown as { __db?: Promise<Db> };
export function getDb(): Promise<Db> {
  g.__db ??= connect().catch((e) => {
    g.__db = undefined;
    throw e;
  });
  return g.__db;
}
