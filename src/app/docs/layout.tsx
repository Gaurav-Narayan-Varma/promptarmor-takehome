import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import { LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme";
import { docsSource } from "@/lib/docs";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    // The site has its own theme switch, so Fumadocs' one stays off.
    <RootProvider theme={{ enabled: false, hotKey: false }}>
      <DocsLayout
        tree={docsSource.getPageTree()}
        nav={{ title: <LogoMark />, url: "/" }}
        links={[{ text: "Home", url: "/" }, { text: "Log in", url: "/login" }]}
        slots={{ themeSwitch: ThemeToggle }}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
