import { createFromSource } from "fumadocs-core/search/server";
import { docsSource } from "@/lib/docs";

/** Searches the public docs only. Everything else under /api is the Hono app. */
export const { GET } = createFromSource(docsSource);
