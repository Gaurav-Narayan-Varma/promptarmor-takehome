"use client";
import { Check, FileText, ListChecks } from "lucide-react";
import { useState } from "react";
import { MarkedCopy } from "./copy";
import { SeverityChip } from "./ui";

const TABS = [["submit", "Marketing", FileText], ["review", "Compliance", ListChecks]] as const;

/** The two sides of one submission: what marketing sends, and what compliance sees. */
export function HeroPanel() {
  const [tab, setTab] = useState<"submit" | "review">("review");
  return (
    <div className="aurora flex min-h-[28rem] flex-col items-center gap-8 rounded-3xl p-5 sm:p-8 lg:min-h-[31rem]">
      <div role="group" aria-label="Choose a view" className="flex rounded-full bg-panel p-1 shadow-lg">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium text-muted hover:text-ink aria-pressed:bg-brand aria-pressed:text-on-brand">
            <Icon className="size-4" aria-hidden />{label}
          </button>
        ))}
      </div>
      <div className="my-auto w-full max-w-md rounded-2xl bg-panel text-left text-sm shadow-2xl shadow-black/30">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <p className="font-medium">{tab === "submit" ? "New submission" : "Holiday loan landing page"}</p>
          <span className="text-xs text-muted">{tab === "submit" ? "Draft" : "Version 1"}</span>
        </div>
        {tab === "submit" ? (
          <div className="space-y-4 p-5">
            <dl className="grid grid-cols-2 gap-3">
              {[["Product", "Personal loan"], ["Channel", "Landing page"]].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="mt-1 rounded-lg border border-line px-3 py-2">{v}</dd></div>
              ))}
            </dl>
            <div>
              <p className="text-xs text-muted">Copy</p>
              <p className="mt-1 rounded-lg border border-line px-3 py-2 leading-6">Check your options in minutes. Approval is subject to credit review.</p>
            </div>
            <p className="flex items-center gap-2 rounded-lg bg-ok-soft px-3 py-2 text-ok"><Check className="size-4 shrink-0" aria-hidden />No policy issues found. Ready to submit.</p>
          </div>
        ) : (
          <div className="p-5">
            <MarkedCopy body="Guaranteed approval for everyone. Act now to combine your payments into one." items={[{ id: 1, quote: "Guaranteed approval", severity: "high" }, { id: 2, quote: "Act now", severity: "low" }]} />
            <ul className="mt-4 divide-y divide-line border-t border-line">
              <li className="py-3">
                <p className="flex items-center justify-between gap-2 font-medium">Guaranteed approval claim <SeverityChip value="high" /></p>
                <p className="mt-1 text-muted">Try: Approval is subject to credit review.</p>
              </li>
              <li className="pt-3">
                <p className="flex items-center justify-between gap-2 font-medium">High-pressure urgency <SeverityChip value="low" /></p>
                <p className="mt-1 text-muted">Try: Give the real end date or remove the phrase.</p>
              </li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
