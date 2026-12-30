import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { sessionUser } from "@/server/auth";

export const metadata: Metadata = { title: "ClearPath Review" };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await sessionUser(await headers());
  if (!user) redirect("/login");
  return <Shell user={user}>{children}</Shell>;
}
