/** Models an eval can run on. Kept short, because each one spends the company's credits. All support structured outputs. */
export const MODELS: { id: string; name: string; about: string; /** Dollars per million input tokens. Output costs five times that on all of these. */ price: number }[] = [
  { id: "anthropic/claude-opus-5.6", name: "Claude Opus 5.6", about: "The strongest and most expensive here", price: 4 },
  { id: "anthropic/claude-sonnet-5.6", name: "Claude Sonnet 5.6", about: "Half the price of Opus", price: 2 },
  { id: "anthropic/claude-haiku-5.5", name: "Claude Haiku 5.5", about: "The cheapest by far", price: 0.1 },
  { id: "openai/gpt-6.2-sol", name: "GPT-6.2 Sol", about: "From OpenAI", price: 2 },
  { id: "google/gemini-4-hydrogen", name: "Gemini 4 Hydrogen", about: "From Google", price: 1.5 },
];

export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? id;

/** Rough: about 7,200 tokens in and 1,000 out for each ad. Null for a model whose price isn't listed. */
export function roughCost(id: string, ads: number): string | null {
  const price = MODELS.find((m) => m.id === id)?.price;
  if (price === undefined) return null;
  const dollars = (price * ads * (7_200 + 5 * 1_000)) / 1_000_000;
  return dollars < 0.1 ? "under $0.10" : `about $${dollars.toFixed(2)}`;
}
