import { notFound } from "next/navigation";
import { DATASETS } from "@/lib/evals";
import { DatasetPage } from "./dataset";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!DATASETS.some((d) => d.id === id)) notFound();
  return <DatasetPage key={id} id={id} />;
}
