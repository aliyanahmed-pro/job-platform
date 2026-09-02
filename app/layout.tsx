import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JobSeek — AI-assisted job discovery, your way",
  description:
    "Swipe through curated jobs, save what excites you, and track every application in one focused pipeline. No bots applying on your behalf.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-white text-zinc-900 dark:bg-zinc-950 dark:text-white">
        {children}
      </body>
    </html>
  );
}
