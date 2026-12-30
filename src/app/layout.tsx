import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ClearPath Review: marketing compliance without the backlog",
  description: "Screen, review, and approve loan, card, and mortgage marketing in one place, from first draft to live page.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable} antialiased`} data-theme="dark" suppressHydrationWarning>
      <head>
        {/* Runs before first paint, so a saved light theme never flashes dark. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("theme")==="light")document.documentElement.dataset.theme="light"}catch{}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
