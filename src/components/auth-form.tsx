"use client";
import Link from "next/link";
import { useState } from "react";
import { authClient, hardNavigate } from "./auth-client";
import { ErrorNote } from "./ui";

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don’t match an account.",
  USER_ALREADY_EXISTS: "That email already has an account. Sign in instead.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "That email already has an account. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use a password of at least 8 characters.",
  PASSWORD_TOO_LONG: "Use a password of up to 128 characters.",
  INVALID_SIGNUP_CODE: "That sign-up code isn’t right. Check it with whoever invited you.",
  INVALID_INVITE: "This invite doesn’t work any more. Ask for a new one.",
  INVALID_EMAIL: "Enter a valid email address.",
};

export interface Invite { token: string; email: string; joinAs: string }

export function AuthForm({ mode, invite }: { mode: "login" | "signup"; invite?: Invite }) {
  const signup = mode === "signup";
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState(invite?.email ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError("");
    const r = await (signup ? authClient.signUp.email({ name, email, password, ...(invite ? { invite: invite.token } : { code }) }) : authClient.signIn.email({ email, password })).catch(() => null);
    if (r && !r.error) return hardNavigate("/submissions");
    setError(
      r?.error?.status === 429 ? "Too many attempts. Wait a few seconds and try again."
      : MESSAGES[r?.error?.code ?? ""] ?? (signup ? "Couldn’t create your account. Check your details and try again." : "Couldn’t sign you in. Try again."),
    );
    setBusy(false);
  }

  return (
    <div className="w-full max-w-md">
      <form className="panel space-y-4 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {signup && (
          <div>
            <label htmlFor="name" className="mb-1 block text-sm font-medium">Name</label>
            <input id="name" autoComplete="name" required maxLength={80} className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium">Email</label>
          <input id="email" type="email" autoComplete={signup ? "email" : "username"} required readOnly={!!invite} className="field read-only:text-muted" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium">Password</label>
          <input id="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : undefined} maxLength={128}
            aria-describedby={signup ? "password-hint" : undefined} className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
          {signup && <p id="password-hint" className="mt-1 text-xs text-muted">At least 8 characters</p>}
        </div>
        {signup && !invite && (
          <div>
            <label htmlFor="code" className="mb-1 block text-sm font-medium">Sign-up code</label>
            <input id="code" required maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="code-hint" className="field" value={code} onChange={(e) => setCode(e.target.value)} />
            <p id="code-hint" className="mt-1 text-xs text-muted">You need a code from ClearPath Financial to join.</p>
          </div>
        )}
        <ErrorNote>{error}</ErrorNote>
        <button className="btn btn-primary w-full py-2!" disabled={busy}>{signup ? (busy ? "Creating account…" : "Create account") : busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        {signup ? "Already have an account? " : "New here? "}
        <Link href={signup ? "/login" : "/signup"} className="font-medium text-ink underline underline-offset-4">{signup ? "Sign in" : "Create an account"}</Link>
      </p>
      {signup && <p className="mt-6 text-center text-sm text-pretty text-muted">You’ll join the ClearPath Financial workspace as: {invite?.joinAs ?? "Independent affiliate"}. The compliance team sees what you submit, and ClearPath’s own marketers can see your name and email.</p>}
    </div>
  );
}
