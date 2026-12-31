import { NewRun } from "./form";

export default async function Page({ searchParams }: { searchParams: Promise<{ dataset?: string | string[] }> }) {
  const { dataset } = await searchParams;
  return <NewRun initial={typeof dataset === "string" ? dataset : ""} />;
}
