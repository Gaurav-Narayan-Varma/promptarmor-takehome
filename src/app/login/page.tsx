import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { sessionUser } from "@/server/auth";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in to ClearPath Review" };

export default async function Login() {
  if (await sessionUser(await headers())) redirect("/submissions");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-subtle px-4 py-12">
      <Link href="/" className="font-cal text-2xl tracking-wide">ClearPath Review</Link>
      <h1 className="mt-6 mb-6 font-cal text-xl tracking-wide">Welcome back</h1>
      <LoginForm />
    </main>
  );
}
