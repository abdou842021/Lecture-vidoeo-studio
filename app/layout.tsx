import type { Metadata } from "next";
import "./globals.css";
import AppProviders from "./providers";

export const metadata: Metadata = {
  title: "Lecture Studio — Educational Video Editor",
  description: "A private workspace for planning and producing educational videos."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" dir="ltr">
      <body><AppProviders>{children}</AppProviders></body>
    </html>
  );
}