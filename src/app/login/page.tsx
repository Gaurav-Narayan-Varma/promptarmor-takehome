import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ThemeToggle } from "@/components/theme";
import { sessionUser } from "@/server/auth";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in to ClearPath Review" };

export default async function Login() {
  if (await sessionUser(await headers())) redirect("/submissions");
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-page px-4 py-12">
      <div className="absolute top-4 right-4"><ThemeToggle /></div>
      <Link href="/" className="font-cal text-2xl tracking-wide">ClearPath Review</Link>
      <h1 className="mt-6 mb-6 font-cal text-xl tracking-wide">Welcome back</h1>
      <LoginForm />
    </main>
  );
}
