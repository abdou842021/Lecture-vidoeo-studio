// Beautify Lecture -> beautiful standalone HTML document.
// Converts the beautified Markdown into a self-contained, colorful,
// print-friendly HTML page (no external assets): styled headings, callout
// blockquotes, striped tables with an automatic CSS bar chart for numeric
// columns, dark code blocks (Mermaid fences kept as styled source), and
// sanitized links. All user text is HTML-escaped before inline formatting.

function escapeHtml(value: string): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c] || c));
}

function inlineMd(raw: string): string {
  const renderText = (seg: string) => {
    let out = escapeHtml(seg);
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    return out;
  };
  const parts: string[] = [];
  const codeRe = /`([^`\n]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = codeRe.exec(raw))) {
    parts.push(renderText(raw.slice(last, m.index)));
    parts.push(`<code>${escapeHtml(m[1])}</code>`);
    last = m.index + m[0].length;
  }
  parts.push(renderText(raw.slice(last)));
  return parts.join("");
}

function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function numericCell(text: string): number | null {
  const cleaned = String(text).replace(/[^0-9.\-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function markdownToHtmlBody(markdown: string): string {
  const lines = String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const fence = /^```(\w*)\s*$/.exec(line.trim());
    if (fence) {
      const lang = fence[1] || "";
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
      i++;
      const cls = lang === "mermaid" ? "code mermaid-source" : "code";
      out.push(`<pre class="${cls}"${lang ? ` data-lang="${escapeHtml(lang)}"` : ""}>${escapeHtml(buf.join("\n"))}</pre>`);
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${inlineMd(heading[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      out.push("<hr>");
      i++;
      continue;
    }

    // Table (header row followed by a separator row), optionally with chart.
    if (/^\|.*\|\s*$/.test(line.trim()) && i + 1 < lines.length && /^\|?[\s:|-]+\|?\s*$/.test(lines[i + 1].trim()) && lines[i + 1].includes("-")) {
      const header = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i].trim())) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const headHtml = header.map((c) => `<th>${inlineMd(c)}</th>`).join("");
      const bodyHtml = rows.map((r) => `<tr>${r.map((c) => `<td>${inlineMd(c)}</td>`).join("")}</tr>`).join("");
      out.push(`<table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`);
      if (header.length >= 2 && rows.length >= 2) {
        const values = rows.map((r) => numericCell(r[1] ?? ""));
        const maxAbs = Math.max(0, ...values.map((v) => Math.abs(v ?? 0)));
        if (maxAbs > 0 && values.every((v) => v !== null)) {
          const bars = rows.map((r, idx) => {
            const v = values[idx] as number;
            const pct = Math.max(2, (Math.abs(v) / maxAbs) * 100);
            return `<div class="chart-row"><span class="chart-label">${inlineMd(r[0] ?? "")}</span><span class="chart-track"><span class="chart-fill" style="width:${pct.toFixed(1)}%"></span></span><span class="chart-value">${inlineMd(r[1] ?? "")}</span></div>`;
          }).join("");
          out.push(`<div class="chart">${bars}</div>`);
        }
      }
      continue;
    }

    if (/^>\s?/.test(line.trim())) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        buf.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      out.push(`<blockquote>${inlineMd(buf.join(" "))}</blockquote>`);
      continue;
    }

    const ulRe = /^\s*[-*+]\s+(.+)$/;
    const olRe = /^\s*\d+[.)]\s+(.+)$/;
    if (ulRe.test(line) || olRe.test(line)) {
      const ordered = olRe.test(line);
      const items: string[] = [];
      while (i < lines.length && (ulRe.test(lines[i]) || olRe.test(lines[i]))) {
        const mm = olRe.exec(lines[i]) || ulRe.exec(lines[i]);
        items.push(mm?.[1] ?? "");
        i++;
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((it) => `<li>${inlineMd(it)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }

    const buf = [line.trim()];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|```|>|\||[-*+]\s|\d+[.)]\s|-{3,}$)/.test(lines[i].trim())
    ) {
      buf.push(lines[i].trim());
      i++;
    }
    out.push(`<p>${inlineMd(buf.join(" "))}</p>`);
  }
  return out.join("\n");
}

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:linear-gradient(180deg,#ecfdf5 0,#f6f8f7 180px,#f6f8f7);font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#263238}
.doc{max-width:900px;margin:36px auto;background:#fff;border-radius:18px;box-shadow:0 18px 50px rgba(15,60,50,.12);padding:48px 56px 56px}
.doc-head{margin-bottom:28px}
.kicker{color:#0f766e;font-size:12px;font-weight:800;letter-spacing:3px;text-transform:uppercase}
.doc-title{margin:8px 0 0;font-size:34px;line-height:1.3;color:#0b3b36}
.doc-title::after{content:"";display:block;width:72px;height:5px;border-radius:99px;margin-top:14px;background:linear-gradient(90deg,#0f766e,#f59e0b)}
h1{font-size:30px;color:#0b3b36;margin:30px 0 12px}
h2{font-size:24px;color:#0f766e;border-inline-start:5px solid #f59e0b;padding-inline-start:12px;margin:28px 0 10px}
h3{font-size:20px;color:#115e59;margin:22px 0 8px}
h4,h5,h6{font-size:17px;color:#134e4a;margin:18px 0 6px}
p{line-height:1.9;margin:10px 0}
ul,ol{line-height:1.9;margin:10px 0;padding-inline-start:26px}
li::marker{color:#0f766e;font-weight:800}
strong{color:#0b3b36}
code{background:#eef2f7;border-radius:5px;padding:1px 6px;font-size:.92em;color:#8a3324}
pre.code{background:#0b1220;color:#e2e8f0;border-radius:12px;padding:18px 20px;overflow-x:auto;line-height:1.6}
pre.code code{background:transparent;color:inherit;padding:0}
blockquote{margin:16px 0;padding:14px 18px;background:#ecfdf5;border-inline-start:5px solid #0f766e;border-radius:10px;line-height:1.8}
hr{border:0;height:2px;background:linear-gradient(90deg,transparent,#f59e0b,transparent);margin:26px 0}
table{width:100%;border-collapse:collapse;margin:16px 0;font-size:15px}
th{background:#0f766e;color:#fff;padding:10px 12px;text-align:start}
td{padding:9px 12px;border-bottom:1px solid #e2e8f0}
tbody tr:nth-child(even){background:#f0fdf9}
.chart{margin:14px 0 20px;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px}
.chart-row{display:flex;align-items:center;gap:12px;margin:8px 0}
.chart-label{flex:0 0 26%;font-weight:700;color:#134e4a}
.chart-track{flex:1;height:16px;background:#e2e8f0;border-radius:99px;overflow:hidden}
.chart-fill{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#14b8a6,#f59e0b)}
.chart-value{flex:0 0 64px;font-weight:800;color:#0f766e}
a{color:#0f766e;font-weight:700}
@media(max-width:640px){.doc{margin:0;border-radius:0;padding:28px 20px 40px}.doc-title{font-size:27px}}
@media print{body{background:#fff}.doc{box-shadow:none;margin:0;max-width:none}}
`;

export function buildBeautifyHtmlDocument(
  markdown: string,
  options: { title?: string; lang?: string; dir?: "rtl" | "ltr" } = {}
): string {
  const source = String(markdown ?? "");
  const firstHeading = /^#\s+(.+)$/m.exec(source)?.[1]?.replace(/[*`#]/g, "").trim();
  const title = String(options.title ?? "").trim() || firstHeading || "Lecture Notes";
  const isRtl = /[\u0600-\u06FF]/.test(source.slice(0, 4000));
  const lang = options.lang || (isRtl ? "ar" : "en");
  const dir = options.dir || (isRtl ? "rtl" : "ltr");
  return `<!doctype html>\n<html lang="${escapeHtml(lang)}" dir="${dir}">\n<head><meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(title)}</title>\n<style>${CSS}</style>\n</head>\n<body><main class="doc"><header class="doc-head"><div class="kicker">Lecture Studio</div><h1 class="doc-title">${escapeHtml(title)}</h1></header>\n${markdownToHtmlBody(source)}\n</main></body>\n</html>`;
}
