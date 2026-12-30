"use client";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import { useRef, useState } from "react";

/** Invented companies. Keep the "sample customers" labels for as long as that is true. */
const CUSTOMERS: [string, string][] = [
  ["ClearPath Financial", "M3 19 12 4l9 15h-5l-4-7-4 7Z"],
  ["Northgate Bank", "M4 20V10l8-6 8 6v10h-5v-7H9v7Z"],
  ["Alder Credit Union", "M12 3c5 3 7 7 7 10a7 7 0 0 1-6 7v-8h-2v8a7 7 0 0 1-6-7c0-3 2-7 7-10Z"],
  ["Harborline Lending", "M3 8c3-3 6-3 9 0s6 3 9 0v4c-3 3-6 3-9 0s-6-3-9 0Zm0 8c3-3 6-3 9 0s6 3 9 0v4c-3 3-6 3-9 0s-6-3-9 0Z"],
  ["Tessel Card", "M3 3h8v8H3Zm10 0h8v8h-8ZM3 13h8v8H3Zm14 0 4 4-4 4-4-4Z"],
  ["Meridian Mortgage", "M12 3a9 9 0 0 1 0 18Zm-2 0v18a9 9 0 0 1 0-18Z"],
  ["Fernway Capital", "M4 4h16v5H9v3h8v5H9v4H4Z"],
];

export function LogoCarousel() {
  const [paused, setPaused] = useState(false);
  return (
    <section aria-labelledby="customers-heading" className="border-y border-line py-10">
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-4 text-sm text-muted sm:px-6">
        <h2 id="customers-heading">Built for banks, lenders, and card issuers. Sample customers shown.</h2>
        <button onClick={() => setPaused(!paused)} aria-label={paused ? "Play customer logos" : "Pause customer logos"} className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-subtle hover:text-ink motion-reduce:hidden">
          {paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
        </button>
      </div>
      <div className="marquee mt-7" data-paused={paused}>
        {[0, 1].map((copy) => (
          <ul key={copy} aria-hidden={copy === 1} className="marquee-track">
            {CUSTOMERS.map(([name, d]) => (
              <li key={name} className="flex items-center gap-2.5 font-display text-xl whitespace-nowrap text-muted">
                <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden><path d={d} /></svg>{name}
              </li>
            ))}
          </ul>
        ))}
      </div>
    </section>
  );
}

const STORIES = [
  ["The simple ads stopped sitting behind the hard ones. We clear the fast lane first thing, then spend the day on copy that needs a person.", "Compliance lead", "ClearPath Financial"],
  ["Writers see the problem while they’re still writing. By the time a draft reaches us, the obvious claims are already gone.", "Head of marketing review", "Northgate Bank"],
  ["A partner changed one line after approval. We compared the page, saw the difference, and revoked it the same afternoon.", "Affiliate manager", "Harborline Lending"],
  ["When someone asks who approved an ad and why, we open the record instead of searching three inboxes.", "Risk officer", "Alder Credit Union"],
];

export function Stories() {
  const track = useRef<HTMLUListElement>(null);
  const move = (by: number) => {
    const el = track.current;
    if (el) el.scrollBy({ left: by * (el.firstElementChild as HTMLElement).offsetWidth });
  };
  return (
    <section id="customers" className="scroll-mt-16 overflow-hidden bg-night py-24 text-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 className="max-w-xl font-display text-4xl text-balance sm:text-5xl">What a clear queue sounds like</h2>
            <p className="mt-4 text-white/70">Example stories from sample customers, written for this demo.</p>
          </div>
          <div className="flex gap-2">
            {([["Previous story", -1, ArrowLeft], ["Next story", 1, ArrowRight]] as const).map(([label, by, Icon]) => (
              <button key={label} aria-label={label} onClick={() => move(by)} className="grid size-11 cursor-pointer place-items-center rounded-full border border-white/25 hover:bg-white/10 focus-visible:outline-white"><Icon className="size-5" aria-hidden /></button>
            ))}
          </div>
        </div>
        <ul ref={track} tabIndex={0} aria-label="Example stories" className="mt-12 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 motion-safe:scroll-smooth focus-visible:outline-white">
          {STORIES.map(([quote, role, company]) => (
            <li key={company} className="flex w-[85%] shrink-0 snap-start flex-col justify-between gap-12 rounded-3xl border border-white/10 bg-white/5 p-7 sm:w-[30rem] sm:p-9">
              <p className="text-xl leading-8 text-pretty">{quote}</p>
              <p><span className="block font-medium">{company}</span><span className="text-sm text-white/70">{role}, sample customer</span></p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
