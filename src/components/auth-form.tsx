"use client";
import { useState } from "react";
import { authClient, hardNavigate } from "./auth-client";
import { ErrorNote } from "./ui";

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don’t match an account.",
  INVALID_EMAIL: "Enter a valid email address.",
};

export function AuthForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError("");
    const r = await authClient.signIn.email({ email, password }).catch(() => null);
    if (r && !r.error) return hardNavigate("/submissions");
    setError(
      r?.error?.status === 429 ? "Too many attempts. Wait a few seconds and try again."
      : MESSAGES[r?.error?.code ?? ""] ?? "Couldn’t sign you in. Try again.",
    );
    setBusy(false);
  }

  return (
    <div className="w-full max-w-md">
      <form className="panel space-y-4 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium">Email</label>
          <input id="email" type="email" autoComplete="username" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium">Password</label>
          <input id="password" type="password" autoComplete="current-password" required maxLength={128} className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn btn-primary w-full py-2!" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}
