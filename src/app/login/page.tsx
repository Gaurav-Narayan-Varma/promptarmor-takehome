import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";

export const metadata: Metadata = { title: "Sign in to Obsequio" };

export default function Login() {
  return <AuthPage mode="login" title="Welcome back" />;
}
