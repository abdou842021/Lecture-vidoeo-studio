"use client";

import { useEffect } from "react";

export default function StudioError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Lecture Video Studio route error", error);
  }, [error]);

  return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#f4f7fc", color: "#17243a", fontFamily: "Inter, system-ui, sans-serif" }}>
    <section style={{ width: "min(100%, 520px)", padding: 32, border: "1px solid #dce5f2", borderRadius: 20, background: "#fff", boxShadow: "0 16px 48px #17243a12" }}>
      <p style={{ margin: 0, color: "#4169d8", fontSize: 12, fontWeight: 800, letterSpacing: 1.5 }}>LECTURE VIDEO STUDIO</p>
      <h1 style={{ margin: "12px 0 8px", fontSize: 26 }}>This workspace could not be loaded</h1>
      <p style={{ margin: "0 0 22px", color: "#596a82", lineHeight: 1.6 }}>An unexpected error interrupted this page. Your locally saved project data has not been intentionally cleared.</p>
      {error.digest && <p style={{ fontSize: 12, color: "#718096" }}>Reference: {error.digest}</p>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" onClick={() => reset()} style={{ border: 0, borderRadius: 10, padding: "10px 16px", background: "#315fce", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Try again</button>
        <a href="/" style={{ border: "1px solid #d4deeb", borderRadius: 10, padding: "10px 16px", color: "#25364e", textDecoration: "none", fontWeight: 700 }}>Go to studio home</a>
      </div>
    </section>
  </main>;
}
