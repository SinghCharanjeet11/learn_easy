import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LearnEasy — Learning Studio",
  description: "An interactive space to learn, visualize, and understand.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
