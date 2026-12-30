"use client";
import useSWR from "swr";

/** Asks the real health endpoint, which checks the database. */
export function Status() {
  const { data, error } = useSWR("/api/health", (u: string) => fetch(u).then((r) => (r.ok ? true : Promise.reject(new Error()))), { revalidateOnFocus: false });
  const [dot, text] = error ? ["bg-high", "Service disruption"] : data ? ["bg-accent", "All systems operational"] : ["bg-muted", "Checking status"];
  return <span className="inline-flex items-center gap-2" role="status"><span className={`size-2 rounded-full ${dot}`} aria-hidden />{text}</span>;
}
