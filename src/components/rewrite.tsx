"use client";
import { useEffect, useState } from "react";

const PAIRS = [
  ["Guaranteed approval", "Approval subject to credit review"],
  ["Wipe out your debt", "Combine payments into one"],
  ["You’re pre-approved", "See if you prequalify"],
  ["The lowest rates", "Competitive rates"],
];

/** Risky claims, struck out and replaced. Plays through once, then rests. */
export function Rewrite() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step >= PAIRS.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setStep(step + 1), 3400);
    return () => clearTimeout(t);
  }, [step]);
  const [bad, good] = PAIRS[step % PAIRS.length];
  return (
    <p key={step} className="flex min-h-20 flex-col items-center justify-center gap-x-4 gap-y-1 text-lg sm:min-h-0 sm:flex-row sm:text-xl">
      <del className="rewrite-bad text-high no-underline">{bad}</del>
      <ins className="rewrite-good rounded-md bg-ok-soft px-2.5 py-0.5 text-ok no-underline">{good}</ins>
    </p>
  );
}
