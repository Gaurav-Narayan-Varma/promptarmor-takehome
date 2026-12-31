"use client";
import { createContext, useContext } from "react";
import useSWR, { type SWRConfiguration } from "swr";
import type { User } from "@/lib/domain";
import { hardNavigate } from "./auth-client";
import type * as ai from "@/server/ask";
import type * as evals from "@/server/evals";
import type * as learn from "@/server/learn";
import type * as suggest from "@/server/regulations/suggest";
import type * as sync from "@/server/regulations/sync";
import type * as config from "@/server/settings";
import type * as svc from "@/server/service";
import type * as members from "@/server/team";

/** What a value looks like after a trip through JSON. */
type Wire<T> = T extends Date ? string : T extends (infer U)[] ? Wire<U>[] : T extends object ? { [K in keyof T]: Wire<T[K]> } : T;
type Result<F extends (...a: never[]) => unknown> = Wire<Awaited<ReturnType<F>>>;
export type ListItem = Result<typeof svc.list>[number];
export type Detail = Result<typeof svc.detail>;
export type Finding = Detail["versions"][number]["findings"][number];
export type Insights = Result<typeof svc.insights>;
export type Answer = Result<typeof ai.ask>;
export type Settings = Result<typeof config.settings>;
export type Team = Result<typeof members.team>;
export type Reviewers = Result<typeof members.reviewers>;
export type PolicyList = Result<typeof svc.listPolicies>;
export type PolicyDetail = Result<typeof svc.policyDetail>;
export type LawList = Result<typeof sync.listLaws>;
export type LawDetail = Result<typeof sync.lawDetail>;
export type Lesson = Result<typeof learn.lesson>;
export type Suggestions = Result<typeof suggest.listSuggestions>;
export type ActivePolicies = Result<typeof svc.activePolicies>;
export type EvalRun = Omit<Result<typeof evals.listRuns>[number], "caseIds">;
export type EvalRunList = { aiEnabled: boolean; /** The one submissions use is first. */ models: string[]; runs: EvalRun[] };
export type EvalRunDetail = Result<typeof evals.runDetail>;
export type AuditItem = Result<typeof svc.auditLog>[number];

const UserContext = createContext<User | null>(null);
export const UserProvider = UserContext.Provider;
/** The signed-in user, read from the session by the app layout. */
export function useUser(): User {
  const user = useContext(UserContext);
  if (!user) throw new Error("useUser needs the signed-in app layout");
  return user;
}

export async function api<T = { ok: true }>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 401) hardNavigate("/login"); // session expired
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.error ?? "Couldn't reach the server. Try again.");
  return data;
}

export function useApi<T>(path: string | null, config?: SWRConfiguration<T, Error>) {
  const user = useUser();
  // Keyed by user, so a new sign-in never shows someone else's cached data.
  return useSWR<T, Error>(path && [path, user.id], () => api<T>(path!), config);
}

/** Every reviewer page uses this through the sidebar, so it only polls while something is running. */
export const useRuns = (enabled = true) =>
  useApi<EvalRunList>(enabled ? "/evals/runs" : null, { refreshInterval: (d) => (d?.runs.some((r) => r.status === "running") ? 3000 : 0) });
