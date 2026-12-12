import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import AppProviders from "./providers";

export const metadata: Metadata = {
  title: "Lecture Studio — Educational Video Editor",
  description: "A private workspace for planning and producing educational videos."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" dir="ltr">
      <body>
        <AppProviders>{children}</AppProviders>
        <Link href="/study-tools" aria-label="Open lecture study tools" style={{
          position: "fixed", right: "18px", bottom: "18px", zIndex: 80,
          display: "inline-flex", alignItems: "center", gap: "8px",
          padding: "11px 15px", borderRadius: "999px",
          background: "#164e63", color: "#fff", textDecoration: "none",
          fontSize: "13px", fontWeight: 700, boxShadow: "0 8px 24px #102f3b33",
          border: "1px solid #ffffff33"
        }}>
          <span aria-hidden="true">▤</span> Study tools
        </Link>
      </body>
    </html>
  );
}