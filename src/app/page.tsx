import { BellRing, BookOpenText, FileText, FlaskConical, GitCompareArrows, ImageUp, ListOrdered, RefreshCw, ScanSearch, ScrollText, SlidersHorizontal, Sparkles, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { LogoCarousel } from "@/components/customers";
import { HeroPanel } from "@/components/hero-panel";
import { SiteHeader } from "@/components/site";

/** The quickstart page that shows it, icon, title, text. */
const FEATURES: [string, LucideIcon, string, string][] = [
  ["compliance-reviewer", Sparkles, "ObsequioGPT", "Ask about any policy, law or submission and get an answer with links to its sources. It only sees what you’re allowed to."],
  ["compliance-reviewer#self-healing", RefreshCw, "Self-healing policies", "When an ad is approved after some back and forth, AI spots what your policies missed and drafts a new one for you to approve."],
  ["corporate-affiliate", BookOpenText, "Compliance library", "Your policies next to the federal law they rest on, quoted word for word."],
  ["compliance-reviewer", BellRing, "Law change alerts", "The law is checked every week. When it changes, AI suggests policy updates for a reviewer to approve."],
  ["internal-marketer", FileText, "Structured intake", "One form for every product, channel and partner. Copy is checked as it’s written, so fewer drafts bounce."],
  ["independent-affiliate", ImageUp, "Poster reading", "Drop in a poster and AI pulls out the text, small print included, ready to check and submit."],
  ["internal-marketer", ScanSearch, "Automated pre-screening", "Flags the exact words, cites the rule and suggests a fix. AI covers the policies that take judgement."],
  ["compliance-reviewer#look-around", FlaskConical, "Evals", "Test screening on 60 ads with known answers, 25 of them from real enforcement cases, and see what it catches and misses."],
  ["compliance-reviewer#look-around", SlidersHorizontal, "Choose your model", "Compare how AI models from Anthropic, OpenAI and Google score in your evals, then pick the best one for screening."],
  ["compliance-reviewer", ListOrdered, "Risk-scored queue", "Risk scores and due dates show what needs attention. Clean, low-risk copy can be approved in one pass."],
  ["compliance-reviewer", GitCompareArrows, "Version comparison", "Read only what changed. Wording issues you already dismissed stay dismissed."],
  ["compliance-reviewer", ScrollText, "Audit log and insights", "Every decision, with who, when and which version. Export it, or see where the time goes."],
  ["compliance-reviewer", Users, "Workspace management", "Invite reviewers, internal marketers, and corporate or independent affiliates. Each role sees only the work it should, and the owner can change roles at any time."],
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-page">
      <SiteHeader />
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-12">
          <div>
            <h1 className="font-display text-5xl leading-[1.04] text-balance sm:text-6xl">Move marketing through compliance, not around it</h1>
            <p className="mt-6 max-w-lg text-lg text-pretty text-muted">Obsequio screens loan, card, and mortgage copy against your policies, ranks what’s risky, and gives reviewers one place to decide.</p>
            <p className="mt-5 max-w-lg border-l-2 border-accent pl-4 text-pretty"><i lang="la" className="font-medium">Obsequio</i> is Latin for “with compliance”.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login" className="btn btn-primary rounded-full! px-6! py-3! text-base!">Sign in</Link>
              <a href="#features" className="btn rounded-full! px-6! py-3! text-base!">See key features</a>
            </div>
          </div>
          <HeroPanel />
        </section>

        <LogoCarousel />

        <section id="features" className="mx-auto max-w-6xl scroll-mt-16 px-4 pt-20 pb-10 sm:px-6">
          <h2 className="font-display text-4xl sm:text-5xl">Key features</h2>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([page, Icon, title, text]) => (
              <li key={title} className="sm:last:col-span-2 lg:last:col-span-3">
                <Link href={`/docs/quickstart/${page}`} className="block h-full rounded-2xl border border-line bg-panel p-6 hover:border-line-strong">
                  <Icon className="size-5 text-accent" aria-hidden />
                  <h3 className="mt-5 font-display text-lg">{title}</h3>
                  <p className="mt-2 text-[15px] leading-6 text-pretty text-muted">{text}</p>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-10 text-xs text-muted">Product demo. The companies shown are fictional. <Link href="/privacy" className="underline hover:text-ink">Privacy</Link> and <Link href="/terms" className="underline hover:text-ink">terms</Link></p>
        </section>
      </main>
    </div>
  );
}
