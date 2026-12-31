import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import defaultComponents from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { docsSource } from "@/lib/docs";

type Props = { params: Promise<{ slug?: string[] }> };
const find = async ({ params }: Props) => docsSource.getPage((await params).slug) ?? notFound();

export default async function Page(props: Props) {
  const { title, description, load } = (await find(props)).data;
  const { body: Content, toc } = await load();
  return (
    <DocsPage toc={toc}>
      <DocsTitle>{title}</DocsTitle>
      <DocsDescription>{description}</DocsDescription>
      <DocsBody><Content components={defaultComponents} /></DocsBody>
    </DocsPage>
  );
}

export const dynamicParams = false;
export const generateStaticParams = () => docsSource.generateParams();
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { title, description } = (await find(props)).data;
  return { title: `${title} | Obsequio docs`, description };
}
