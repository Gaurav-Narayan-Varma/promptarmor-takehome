"use client";
import Link from "next/link";
import { useState } from "react";
import { DEMO_PASSWORD, USERS } from "@/lib/domain";
import { authClient, hardNavigate } from "./auth-client";
import { ErrorNote } from "./ui";

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don’t match an account.",
  USER_ALREADY_EXISTS: "That email already has an account. Sign in instead.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "That email already has an account. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use a password of at least 8 characters.",
  PASSWORD_TOO_LONG: "Use a password of up to 128 characters.",
  INVALID_EMAIL: "Enter a valid email address.",
};

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(email: string, password: string) {
    setBusy(true);
    setError("");
    const r = await (signup ? authClient.signUp.email({ name, email, password }) : authClient.signIn.email({ email, password })).catch(() => null);
    if (r && !r.error) return hardNavigate("/submissions");
    setError(
      r?.error?.status === 429 ? "Too many attempts. Wait a few seconds and try again."
      : MESSAGES[r?.error?.code ?? ""] ?? (signup ? "Couldn’t create your account. Check your details and try again." : "Couldn’t sign you in. Try again."),
    );
    setBusy(false);
  }

  return (
    <div className="w-full max-w-md">
      <form className="panel space-y-4 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); submit(email, password); }}>
        {signup && (
          <div>
            <label htmlFor="name" className="mb-1 block text-sm font-medium">Name</label>
            <input id="name" autoComplete="name" required maxLength={80} className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium">Email</label>
          <input id="email" type="email" autoComplete={signup ? "email" : "username"} required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium">Password</label>
          <input id="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : undefined} maxLength={128}
            aria-describedby={signup ? "password-hint" : undefined} className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
          {signup && <p id="password-hint" className="mt-1 text-xs text-muted">At least 8 characters</p>}
        </div>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn btn-primary w-full py-2!" disabled={busy}>{signup ? (busy ? "Creating account…" : "Create account") : busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        {signup ? "Already have an account? " : "New here? "}
        <Link href={signup ? "/login" : "/signup"} className="font-medium text-ink underline underline-offset-4">{signup ? "Sign in" : "Create an account"}</Link>
      </p>
      {signup ? (
        <p className="mt-6 text-center text-sm text-pretty text-muted">This is a public demo, so other visitors can see your name and anything you submit. New accounts can submit copy and track their own reviews. To see the reviewer’s side, <Link href="/login" className="underline underline-offset-4 hover:text-ink">use a demo account</Link>.</p>
      ) : (
      <section className="mt-8">
        <h2 className="text-sm font-medium">Try a demo account</h2>
        <p className="mt-0.5 text-sm text-muted">Each one sees a different side of the review. The password is <code className="font-medium text-ink">{DEMO_PASSWORD}</code></p>
        <ul className="panel mt-3 divide-y divide-line overflow-hidden">
          {USERS.map((u) => (
            <li key={u.id}>
              <button disabled={busy} onClick={() => submit(u.email, DEMO_PASSWORD)} className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-canvas disabled:opacity-50">
                <span><span className="block font-medium">{u.name}</span><span className="text-xs text-muted">{u.email}</span></span>
                <span className="text-right text-xs text-muted">{u.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      )}
    </div>
  );
}
