import { LawPage } from "@/components/law";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LawPage key={id} id={id} />;
}
