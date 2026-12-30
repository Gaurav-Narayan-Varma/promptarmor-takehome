"use client";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

/** A full page load, so no cached data carries over from one account to the next. */
export function hardNavigate(path: string) {
  window.location.href = new URL(path, window.location.origin).toString();
}
