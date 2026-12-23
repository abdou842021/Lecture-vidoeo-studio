// XLSX worksheet text extraction (pure XML-string parsing).
// The route layer unzips the package (reusing its central-directory
// reader); this module turns sharedStrings.xml + worksheet XML into
// tab-separated plain text with cached cell values (formulas are shown
// as their last calculated values — spreadsheets are not evaluated).

function decodeXml(value: string): string {
  const fromCode = (code: number, original: string) => {
    if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return original;
    try { return String.fromCodePoint(code); } catch { return original; }
  };
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (m, hex) => fromCode(Number.parseInt(hex, 16), m))
    .replace(/&#(\d+);/g, (m, dec) => fromCode(Number(dec), m))
    .replace(/&amp;/g, "&");
}

export function parseSharedStrings(xml: string): string[] {
  return [...String(xml ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => decodeXml(x[1])).join("")
  );
}

function colIndexFromRef(ref: string): number {
  const m = /^([A-Z]+)/i.exec(ref);
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function sheetXmlToText(xml: string, sharedStrings: string[] = []): string {
  const rows: string[] = [];
  for (const rowMatch of String(xml ?? "").matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = new Map<number, string>();
    for (const cm of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cm[1];
      const inner = cm[2];
      const ref = /\br="([A-Z]+\d+)"/i.exec(attrs)?.[1] ?? "";
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? "";
      const col = ref ? colIndexFromRef(ref) : cells.size;
      let val = "";
      if (type === "inlineStr") {
        val = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => decodeXml(x[1])).join("");
      } else {
        const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "";
        const decoded = decodeXml(raw.trim());
        val = type === "s" ? (sharedStrings[Number(decoded)] ?? "") : decoded;
      }
      cells.set(col, val);
    }
    if (!cells.size) continue;
    const max = Math.max(...cells.keys());
    const rowArr: string[] = [];
    for (let c = 0; c <= max; c++) rowArr.push(cells.get(c) ?? "");
    while (rowArr.length && rowArr[rowArr.length - 1] === "") rowArr.pop();
    // Preserve leading tabs (they encode empty leading cells); only strip
    // trailing whitespace and leading spaces.
    const line = rowArr.join("\t").replace(/[ \t]+$/, "").replace(/^ +/, "");
    if (line) rows.push(line);
  }
  return rows.join("\n");
}
