import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sessionUser } from "@/server/auth";
import { AuthForm, type Invite } from "./auth-form";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme";

export async function AuthPage({ mode, title, invite, badInvite }: { mode: "login" | "signup"; title: string; invite?: Invite | null; badInvite?: boolean }) {
  // An invite is for a new account, so it opens even if this browser is signed in to another.
  if (!invite && !badInvite && await sessionUser(await headers())) redirect("/submissions");
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-page px-4 py-12">
      <div className="absolute top-4 right-4"><ThemeToggle /></div>
      <Logo href="/" />
      <h1 className="mt-6 mb-6 font-display text-xl">{title}</h1>
      {badInvite && <p role="alert" className="mb-4 w-full max-w-md rounded-lg bg-medium-soft px-3 py-2 text-sm text-medium">This invite has been used, cancelled or has expired. Ask the workspace owner for a new one.</p>}
      <AuthForm key={mode} mode={mode} invite={invite ?? undefined} />
    </main>
  );
}
