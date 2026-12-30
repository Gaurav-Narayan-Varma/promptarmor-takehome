import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";

export const metadata: Metadata = { title: "Create your Obsequio account" };

export default function Signup() {
  return <AuthPage mode="signup" title="Create your account" />;
}
