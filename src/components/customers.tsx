"use client";
import { Pause, Play } from "lucide-react";
import { useState } from "react";

/** Invented companies. A line under the landing page's features says so; keep it for as long as that's true. */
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
    <section aria-label="Sample customers" className="relative border-y border-line py-10">
      {/* Hovering pauses the logos. This does the same for keyboard users, and shows only on focus. */}
      <button onClick={() => setPaused(!paused)} aria-label={paused ? "Play customer logos" : "Pause customer logos"} className="sr-only top-1 right-4 z-10 rounded-full bg-panel p-2 focus-visible:not-sr-only focus-visible:absolute! focus-visible:p-2! motion-reduce:hidden">
        {paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
      </button>
      <div className="marquee" data-paused={paused}>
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
