import { SiteFooter, SiteHeader } from "@/components/site";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-16 leading-7 sm:px-6 [&_h1]:font-display [&_h1]:text-4xl [&_h2]:mt-8 [&_h2]:font-medium [&_p]:mt-2 [&_p]:text-muted">{children}</main>
      <SiteFooter />
    </div>
  );
}
