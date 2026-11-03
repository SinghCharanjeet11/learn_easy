import type { Metadata } from "next";
import { Inter } from "next/font/google";

import { themeBootScript } from "@/lib/theme-boot";
import "./theme.css";
import "./globals.css";
import "./features.css";
import "./landing.css";
import "./dashboard.css";

// Self-hosted at build time by next/font, so the brand face loads without a runtime font CDN.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  title: "LearnEasy — Learn it by doing",
  description: "A learning studio that answers from your own material with verified citations, then lets you prove understanding in step-by-step labs.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
