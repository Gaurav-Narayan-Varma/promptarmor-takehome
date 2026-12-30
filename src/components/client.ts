"use client";
import { useSyncExternalStore } from "react";
import useSWR, { type SWRConfiguration } from "swr";
import { USERS, type User } from "@/lib/domain";
import type * as svc from "@/server/service";

/** What a value looks like after a trip through JSON. */
type Wire<T> = T extends Date ? string : T extends (infer U)[] ? Wire<U>[] : T extends object ? { [K in keyof T]: Wire<T[K]> } : T;
type Result<F extends (...a: never[]) => unknown> = Wire<Awaited<ReturnType<F>>>;
export type ListItem = Result<typeof svc.list>[number];
export type Detail = Result<typeof svc.detail>;
export type Finding = Detail["versions"][number]["findings"][number];
export type MonitorItem = Result<typeof svc.monitoring>[number];
export type Insights = Result<typeof svc.insights>;
export type AuditItem = Result<typeof svc.auditLog>[number];

const KEY = "demo-user";
const subscribe = (cb: () => void) => {
  window.addEventListener("demo-user", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("demo-user", cb);
    window.removeEventListener("storage", cb);
  };
};
export function useUser(): User {
  const id = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => null);
  return USERS.find((u) => u.id === id) ?? USERS[0];
}
export function setUser(id: string) {
  localStorage.setItem(KEY, id);
  window.dispatchEvent(new Event("demo-user"));
}

export async function api<T = { ok: true }>(user: User, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-demo-user": user.id, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.error ?? "Couldn't reach the server. Try again.");
  return data;
}

export function useApi<T>(path: string | null, config?: SWRConfiguration<T, Error>) {
  const user = useUser();
  // Keyed by user, so switching persona never shows someone else's cached data.
  return useSWR<T, Error>(path && [path, user.id], () => api<T>(user, path!), config);
}
