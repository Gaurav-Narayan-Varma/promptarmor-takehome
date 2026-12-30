"use client";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

const KEY = "theme";
const root = () => document.documentElement;
function subscribe(cb: () => void) {
  const observer = new MutationObserver(cb);
  observer.observe(root(), { attributeFilter: ["data-theme"] });
  // Keep other open tabs in step.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) root().dataset.theme = e.newValue === "light" ? "light" : "dark";
  };
  window.addEventListener("storage", onStorage);
  return () => {
    observer.disconnect();
    window.removeEventListener("storage", onStorage);
  };
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, () => root().dataset.theme, () => "dark");
  const next = theme === "light" ? "dark" : "light";
  const Icon = next === "light" ? Sun : Moon;
  const toggle = () => {
    root().dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {} // storage blocked: the choice still applies to this page
  };
  return (
    <button onClick={toggle} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}
      className="cursor-pointer rounded-md p-1.5 text-muted hover:bg-emphasis hover:text-ink">
      <Icon className="size-4" aria-hidden />
    </button>
  );
}
