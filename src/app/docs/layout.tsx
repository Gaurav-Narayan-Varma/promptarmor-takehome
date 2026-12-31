import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import { LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme";
import { docsSource } from "@/lib/docs";

/** Fumadocs centers the whole layout on wide screens, which leaves a gap left of the sidebar.
 *  Same areas as its own grid, but with the sidebar at the left edge and the article taking the rest. */
const gridTemplate = `"sidebar sidebar header toc toc"
"sidebar sidebar toc-popover toc toc"
"sidebar sidebar tabs toc toc"
"sidebar sidebar main toc toc" 1fr / 0px var(--fd-sidebar-col) minmax(0, 1fr) var(--fd-toc-width) 0px`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    // The site has its own theme switch, so Fumadocs' one stays off.
    <RootProvider theme={{ enabled: false, hotKey: false }}>
      <DocsLayout
        tree={docsSource.getPageTree()}
        nav={{ title: <LogoMark />, url: "/", children: <div className="flex justify-end"><ThemeToggle /></div> }}
        themeSwitch={{ enabled: false }}
        containerProps={{ style: { gridTemplate } }}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
