import Link from "next/link";
import { Diff } from "@/components/copy";
import { LiveDemo } from "@/components/live-demo";
import { ThemeToggle } from "@/components/theme";
import { LaneChip } from "@/components/ui";
import type { Lane } from "@/lib/domain";

const LANES: [string, string, Lane][] = [
  ["Holiday debt payoff listicle", "7 findings", "priority"],
  ["0% intro card paid social", "1 finding", "standard"],
  ["Everyday Card search ad", "No findings", "fast"],
  ["Prequal reminder banner", "No findings", "fast"],
];

const Card = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => (
  <section className="panel flex flex-col p-6 sm:p-8">
    <h3 className="font-cal text-xl tracking-wide">{title}</h3>
    <p className="mt-2 text-[15px] leading-6 text-muted">{text}</p>
    <div className="mt-6 rounded-xl border border-line bg-canvas p-4">{children}</div>
  </section>
);

export default function Landing() {
  return (
    <div className="bg-page">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" className="font-cal text-xl tracking-wide">ClearPath Review</Link>
        <nav className="flex items-center gap-5 text-sm font-medium" aria-label="Site">
          <a href="#how" className="hidden text-muted hover:text-ink sm:inline">How it works</a>
          <a href="#control" className="hidden text-muted hover:text-ink sm:inline">Control</a>
          <ThemeToggle />
          <Link href="/login" className="btn btn-primary">Sign in</Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="pt-14 pb-16 text-center sm:pt-20">
          <h1 className="mx-auto max-w-3xl font-cal text-4xl leading-[1.1] text-balance sm:text-6xl">Compliance review that keeps up with marketing</h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-pretty text-muted">Catch risky claims before they reach a reviewer, clear the simple ones in batches, and keep a record of every decision.</p>
          <div className="mt-7 flex justify-center gap-3">
            <Link href="/login" className="btn btn-primary px-5! py-2.5!">Try the demo</Link>
            <a href="#how" className="btn px-5! py-2.5!">See how it works</a>
          </div>
          <div className="mt-14"><LiveDemo /></div>
          <p className="mt-4 text-sm text-muted">These are the product’s real checks. Edit the copy and watch the list change.</p>
        </section>

        <section id="how" className="scroll-mt-6 py-12">
          <h2 className="mx-auto max-w-2xl text-center font-cal text-3xl text-balance sm:text-4xl">Less time per review, fewer rounds</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <Card title="Clear the easy ones together" text="Every submission gets a risk score and a due date. Copy with nothing left to judge goes to a fast lane you can approve in one pass.">
              <ul className="divide-y divide-line text-sm">
                {LANES.map(([name, note, lane]) => (
                  <li key={name} className="flex items-center justify-between gap-3 py-2.5"><span><span className="block font-medium">{name}</span><span className="text-xs text-muted">{note}</span></span><LaneChip value={lane} /></li>
                ))}
              </ul>
            </Card>
            <Card title="Read the change, not the whole page" text="See exactly what was edited in resubmitted copy. Rule findings you already dismissed stay dismissed.">
              <Diff before="ClearPath has the best rates around, and everyone gets approved. See your options today." after="ClearPath offers personal loans, subject to credit review. See your options today." />
            </Card>
            <Card title="Feedback that writes itself" text="Confirm the issues you agree with and turn them into a note, with suggested wording for each one.">
              <p className="text-sm leading-6 whitespace-pre-line">{"1. Guaranteed approval claim (\"everyone gets approved\"). Suggested: Check your options in minutes. Approval is subject to credit review.\n2. Unsubstantiated superlative (\"best rates\"). Suggested: Use \"competitive rates\", or attach the substantiation."}</p>
            </Card>
            <Card title="Know when an approved page changes" text="Compare a partner’s live copy with what you approved. New violations are flagged, and approval can be revoked on the spot.">
              <Diff before="Approval is subject to credit review." after="Guaranteed approval for every reader!" />
            </Card>
          </div>
        </section>

        <section id="control" className="scroll-mt-6 py-12">
          <div className="rounded-2xl border border-line bg-panel px-6 py-10 sm:px-12 sm:py-14">
            <h2 className="max-w-xl font-cal text-3xl text-balance sm:text-4xl">Automation finds problems. People make the call.</h2>
            <dl className="mt-10 grid gap-8 sm:grid-cols-3">
              {[
                ["Nothing approves itself", "Screening can flag copy or slow it down. Only a compliance reviewer can approve it."],
                ["Affiliate copy isn’t trusted", "Hidden text and instructions aimed at an automated reviewer are flagged as high severity."],
                ["The record can’t be rewritten", "Each decision is logged with who, when, and which version, and exports to CSV."],
              ].map(([t, d]) => (
                <div key={t}><dt className="font-medium">{t}</dt><dd className="mt-1.5 text-sm leading-6 text-muted">{d}</dd></div>
              ))}
            </dl>
          </div>
        </section>

        <section className="py-16 text-center">
          <h2 className="font-cal text-3xl sm:text-4xl">See it from both sides</h2>
          <p className="mx-auto mt-3 max-w-md text-muted">Sign in as a reviewer, a marketer, or an affiliate. The sample queue is ready.</p>
          <Link href="/login" className="btn btn-primary mt-6 px-5! py-2.5!">Try the demo</Link>
        </section>
      </main>
      <footer className="border-t border-line px-4 py-6 text-center text-sm text-muted">ClearPath Financial is a fictional company. This is a demo project.</footer>
    </div>
  );
}
