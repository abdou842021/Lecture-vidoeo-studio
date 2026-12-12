"use client";

import { useEffect } from "react";

export default function GlobalStudioError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Lecture Video Studio global error", error);
  }, [error]);

  return <html lang="en"><body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#f4f7fc", color: "#17243a", fontFamily: "system-ui, sans-serif" }}>
    <main style={{ width: "min(100%, 520px)", padding: 32, border: "1px solid #dce5f2", borderRadius: 20, background: "#fff", textAlign: "center" }}>
      <h1 style={{ marginTop: 0 }}>The studio encountered an error</h1>
      <p style={{ color: "#596a82", lineHeight: 1.6 }}>The page could not be displayed. Try reloading the application.</p>
      {error.digest && <p style={{ color: "#718096", fontSize: 12 }}>Reference: {error.digest}</p>}
      <button type="button" onClick={() => reset()} style={{ border: 0, borderRadius: 10, padding: "11px 18px", background: "#315fce", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Reload studio</button>
    </main>
  </body></html>;
}
