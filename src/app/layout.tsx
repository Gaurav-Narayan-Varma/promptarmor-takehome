import type { Metadata } from "next";
import { Cal_Sans, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const calSans = Cal_Sans({ variable: "--font-cal-sans", subsets: ["latin"], weight: "400" });

export const metadata: Metadata = {
  title: "ClearPath Review: marketing compliance without the backlog",
  description: "Screen, review, and approve loan, card, and mortgage marketing in one place, from first draft to live page.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${calSans.variable} antialiased`} data-theme="dark" suppressHydrationWarning>
      <head>
        {/* Runs before first paint, so a saved light theme never flashes dark. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("theme")==="light")document.documentElement.dataset.theme="light"}catch{}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
