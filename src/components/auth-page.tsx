import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sessionUser } from "@/server/auth";
import { AuthForm } from "./auth-form";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme";

export async function AuthPage({ mode, title }: { mode: "login" | "signup"; title: string }) {
  if (await sessionUser(await headers())) redirect("/submissions");
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-page px-4 py-12">
      <div className="absolute top-4 right-4"><ThemeToggle /></div>
      <Logo href="/" />
      <h1 className="mt-6 mb-6 font-display text-xl">{title}</h1>
      <AuthForm key={mode} mode={mode} />
    </main>
  );
}
