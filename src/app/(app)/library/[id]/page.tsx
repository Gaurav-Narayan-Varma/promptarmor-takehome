import { PolicyPage } from "@/components/policy-editor";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PolicyPage key={id} id={id} />;
}
