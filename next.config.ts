import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite loads its WASM from disk, so it has to stay outside the bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  outputFileTracingIncludes: { "/api/**": ["./node_modules/@electric-sql/pglite/dist/*"] },
  // Pages the docs used to have.
  redirects: async () => [
    { source: "/docs/:page(ask-ai|audit-log-and-insights|compliance-library|evals|laws-and-policies|pre-screening|review-queue|review-workspace|structured-intake|versions|workspace-and-team)", destination: "/docs/quickstart", permanent: false },
  ],
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default createMDX()(nextConfig);
