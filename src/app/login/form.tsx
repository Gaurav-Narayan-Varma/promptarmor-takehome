"use client";
import { useState } from "react";
import { authClient, hardNavigate } from "@/components/auth-client";
import { ErrorNote } from "@/components/ui";
import { DEMO_PASSWORD, USERS } from "@/lib/domain";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(e: string, p: string) {
    setBusy(true);
    setError("");
    const r = await authClient.signIn.email({ email: e, password: p }).catch(() => null);
    if (r && !r.error) return hardNavigate("/submissions");
    setError(
      r?.error?.status === 401 ? "That email and password don’t match an account."
      : r?.error?.status === 429 ? "Too many attempts. Wait a few seconds and try again."
      : "Couldn’t sign you in. Try again.",
    );
    setBusy(false);
  }

  return (
    <div className="w-full max-w-md">
      <form className="panel space-y-4 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); signIn(email, password); }}>
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium">Email</label>
          <input id="email" type="email" autoComplete="username" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium">Password</label>
          <input id="password" type="password" autoComplete="current-password" required className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn btn-primary w-full py-2!" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <section className="mt-6">
        <h2 className="text-sm font-medium">Try a demo account</h2>
        <p className="mt-0.5 text-sm text-muted">Each one sees a different side of the review. The password is <code className="font-medium text-ink">{DEMO_PASSWORD}</code></p>
        <ul className="panel mt-3 divide-y divide-line overflow-hidden">
          {USERS.map((u) => (
            <li key={u.id}>
              <button disabled={busy} onClick={() => signIn(u.email, DEMO_PASSWORD)} className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-canvas disabled:opacity-50">
                <span><span className="block font-medium">{u.name}</span><span className="text-xs text-muted">{u.email}</span></span>
                <span className="text-right text-xs text-muted">{u.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
