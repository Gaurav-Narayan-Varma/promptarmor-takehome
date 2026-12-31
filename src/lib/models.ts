/** Models people can choose for screening, evals and ObsequioGPT. Kept short, because each one spends the company's credits. All support structured outputs. */
export const MODELS = [
  { id: "anthropic/claude-opus-5.6", name: "Claude Opus 5.6" },
  { id: "anthropic/claude-sonnet-5.6", name: "Claude Sonnet 5.6" },
  { id: "anthropic/claude-haiku-5.5", name: "Claude Haiku 5.5" },
  { id: "openai/gpt-6.2-sol", name: "GPT-6.2 Sol" },
  { id: "google/gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
];

export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? id;
