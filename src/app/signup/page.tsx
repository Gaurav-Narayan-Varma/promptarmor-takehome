import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { partnerName, roleLabel } from "@/lib/domain";
import { getDb } from "@/server/db";
import { findInvite } from "@/server/invites";

/** The address holds the invite, so it isn't passed on to other sites. */
export const metadata: Metadata = { title: "Create your Obsequio account", referrer: "no-referrer" };

export default async function Signup({ searchParams }: { searchParams: Promise<{ invite?: string | string[] }> }) {
  const { invite: token } = await searchParams;
  if (typeof token !== "string" || !token) return <AuthPage mode="signup" title="Create your account" />;
  const found = await findInvite(await getDb(), token);
  const invite = found && { token, email: found.email, joinAs: [roleLabel(found), partnerName(found.partnerId)].filter(Boolean).join(", ") };
  return <AuthPage mode="signup" title={invite ? "Join ClearPath Financial" : "Create your account"} invite={invite} badInvite={!invite} />;
}
