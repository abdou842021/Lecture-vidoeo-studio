"use client";

import { useEffect, useId, useRef, useState } from "react";

type Props = {
  definition: string;
  className?: string;
  label?: string;
};

/** Render Mermaid definitions to SVG using strict security mode. */
export default function ProgrammaticDiagram({
  definition,
  className,
  label = "Educational diagram"
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function render() {
      if (!host.current || !definition.trim()) return;
      setError("");
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "neutral",
          flowchart: { htmlLabels: false, curve: "basis" }
        });
        const result = await mermaid.render(`lecture-diagram-${generatedId}`, definition);
        if (cancelled || !host.current) return;
        host.current.innerHTML = result.svg;
        result.bindFunctions?.(host.current);
      } catch {
        if (!cancelled) setError("تعذّر إنشاء المخطط. راجع صياغة تعريف Mermaid.");
      }
    }
    void render();
    return () => { cancelled = true; };
  }, [definition, generatedId]);

  return (
    <div className={className} role="img" aria-label={label}>
      {error ? <p role="alert">{error}</p> : null}
      <div ref={host} />
    </div>
  );
}
