import { NewRun } from "./form";

export default async function Page({ searchParams }: { searchParams: Promise<{ dataset?: string | string[]; model?: string | string[] }> }) {
  const { dataset, model } = await searchParams;
  return <NewRun initial={typeof dataset === "string" ? dataset : ""} initialModel={typeof model === "string" ? model : ""} />;
}
