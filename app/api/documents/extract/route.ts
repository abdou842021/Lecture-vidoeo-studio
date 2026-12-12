import { NextRequest, NextResponse } from "next/server";
import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { inflateRawSync } from "node:zlib";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_CHARS = 1_500_000;

function countWords(text: string) {
  return (text.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu) || []).length;
}

function cleanText(text: string) {
  return text.replace(/\u0000/g, "").replace(/[\t\u00a0 ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function extractImageOcr(buffer: Buffer, mimeType: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Visual document OCR requires GEMINI_API_KEY on the server. Add GEMINI_API_KEY in project secrets or upload a text-searchable document."
    );
  }
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Transcribe all visible text, headings, lists, and tables from this lecture document or page image accurately in reading order (preserve Arabic or English). For PDFs, preserve page order and mark page boundaries. Do not summarize or invent any text."
            },
            {
              inlineData: {
                mimeType,
                data: buffer.toString("base64")
              }
            }
          ]
        }
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 }
    }),
    signal: AbortSignal.timeout(45_000)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Visual document OCR failed (HTTP ${response.status}).`);
  }
  const text = payload?.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
  if (!text) {
    throw new Error("No readable text was detected in this image.");
  }
  return {
    text,
    warnings: ["Extracted using Gemini Vision OCR. Review the text carefully for any recognition errors before generating slides or video."]
  };
}

async function extractPdf(buffer: Buffer) {
  const loadingTask = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false, disableFontFace: true });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];
  const warnings: string[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items.filter((item: any) => typeof item.str === "string" && item.str.trim()).map((item: any) => ({
        text: item.str, x: item.transform?.[4] ?? 0, y: item.transform?.[5] ?? 0, height: Math.abs(item.transform?.[3] ?? 0)
      }));
      items.sort((a: any, b: any) => Math.abs(a.y - b.y) > 2.5 ? b.y - a.y : a.x - b.x);
      const lines: { y: number; height: number; parts: { x: number; text: string }[] }[] = [];
      for (const item of items) {
        let line = lines.find(candidate => Math.abs(candidate.y - item.y) <= Math.max(2.5, item.height * 0.25));
        if (!line) { line = { y: item.y, height: item.height, parts: [] }; lines.push(line); }
        line.parts.push({ x: item.x, text: item.text });
      }
      lines.sort((a, b) => b.y - a.y);
      const pageText = lines.map(line => line.parts.sort((a, b) => a.x - b.x).map(part => part.text).join(" ").replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
      pages.push(pageText);
      await page.cleanup();
      if (pages.reduce((sum, value) => sum + value.length, 0) > MAX_TEXT_CHARS) {
        warnings.push("The extracted text reached the processing limit; the remaining pages were not included.");
        break;
      }
    }
  } finally { await pdf.destroy(); }
  if (pages.every(page => !page.trim())) {
    warnings.push("No selectable text was found; this PDF appears to be scanned or image-only.");
    if (process.env.GEMINI_API_KEY) {
      try {
        const ocr = await extractImageOcr(buffer, "application/pdf");
        warnings.push(...ocr.warnings, "The scanned PDF was transcribed by Gemini Vision. Review the extracted text against the original pages before relying on it.");
        return { text: ocr.text, pages: pdf.numPages, warnings };
      } catch (error) {
        warnings.push(`Automatic scanned-PDF OCR did not complete: ${error instanceof Error ? error.message : "unknown OCR error"}`);
      }
    } else {
      warnings.push("Automatic scanned-PDF OCR is unavailable until GEMINI_API_KEY is configured on the server.");
    }
  } else if (pages.some(page => !page.trim())) {
    const missingPages = pages.map((page, index) => page.trim() ? -1 : index + 1).filter((page) => page > 0);
    if (process.env.GEMINI_API_KEY) {
      try {
        // OCR the original PDF once, then merge only pages that had no selectable text.
        // Existing extracted text is never replaced by a less reliable OCR result.
        const ocr = await extractImageOcr(buffer, "application/pdf");
        const pageMatches = [...ocr.text.matchAll(/(?:^|\\n)\\[Page\\s+(\\d+)\\]\\s*\\n([\\s\\S]*?)(?=\\n\\[Page\\s+\\d+\\]|$)/gi)];
        const ocrPages = new Map<number, string>();
        for (const match of pageMatches) {
          const pageNumber = Number(match[1]);
          const pageText = match[2].trim();
          if (Number.isInteger(pageNumber) && pageNumber > 0 && pageText && !/^\\[No selectable text\\]$/i.test(pageText)) {
            ocrPages.set(pageNumber, pageText);
          }
        }
        let recovered = 0;
        for (const pageNumber of missingPages) {
          const recognized = ocrPages.get(pageNumber);
          if (recognized) {
            pages[pageNumber - 1] = recognized;
            recovered++;
          }
        }
        if (recovered) {
          warnings.push(...ocr.warnings, `Gemini Vision recovered text from ${recovered} scanned page(s) while preserving selectable text on the other pages.`);
        }
        if (recovered < missingPages.length) {
          warnings.push(`OCR could not confidently map all scanned pages. Recovered ${recovered} of ${missingPages.length}; the remaining pages are marked as having no selectable text.`);
        }
      } catch (error) {
        warnings.push(`OCR for scanned pages did not complete: ${error instanceof Error ? error.message : "unknown OCR error"}`);
      }
    } else {
      warnings.push("Some pages contain no selectable text and may be scanned images. Configure GEMINI_API_KEY to attempt page-aware OCR for those pages.");
    }
  }
  return { text: pages.map((page, i) => page ? `[Page ${i + 1}]\n${page}` : `[Page ${i + 1}]\n[No selectable text]`).join("\n\n"), pages: pdf.numPages, warnings };
}

function decodeXml(value: string) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

function extractPptx(buffer: Buffer) {
  const minOffset = Math.max(0, buffer.length - 65_557);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("The PowerPoint file is not a valid ZIP package.");
  const entries = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (entries > 5000 || centralOffset >= buffer.length) throw new Error("The PowerPoint package structure is not supported.");
  const slides: { number: number; text: string }[] = [];
  let cursor = centralOffset;
  let totalExpanded = 0;
  for (let i = 0; i < entries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error("The PowerPoint package has a damaged ZIP directory.");
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const expandedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    cursor += 46 + nameLength + extraLength + commentLength;
    const match = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(name);
    if (!match) continue;
    if (method !== 0 && method !== 8) throw new Error("A PowerPoint slide uses an unsupported ZIP compression method.");
    if (expandedSize > 20 * 1024 * 1024 || totalExpanded + expandedSize > 50 * 1024 * 1024) throw new Error("The PowerPoint slide content exceeds the safe extraction limit.");
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("A PowerPoint slide entry is damaged.");
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    if (compressed.length !== compressedSize) throw new Error("A PowerPoint slide is truncated.");
    const xmlBuffer = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: 20 * 1024 * 1024 });
    totalExpanded += xmlBuffer.length;
    const xml = xmlBuffer.toString("utf8");
    const paragraphs = [...xml.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g)].map((paragraph) => {
      const runs = [...paragraph[1].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map((part) => decodeXml(part[1]));
      return runs.join("").trim();
    }).filter(Boolean);
    slides.push({ number: Number(match[1]), text: paragraphs.join("\n") });
  }
  slides.sort((a, b) => a.number - b.number);
  if (!slides.length) throw new Error("No readable slides were found in this PowerPoint file.");
  const warnings: string[] = [];
  if (slides.some(slide => !slide.text)) warnings.push("Some slides contain no selectable text; image-only diagrams and screenshots are not OCR-processed.");
  return { text: slides.map(slide => `[Slide ${slide.number}]\n${slide.text || "[No selectable text]"}`).join("\n\n"), pages: slides.length, warnings };
}

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF, DOCX, PPTX, TXT, Markdown, CSV, or image file first." }, { status: 400 });
    if (file.size === 0) return NextResponse.json({ error: "The selected file is empty." }, { status: 400 });
    if (file.size > MAX_FILE_BYTES) return NextResponse.json({ error: "The file exceeds the 25 MB limit. Split large lectures into smaller files." }, { status: 413 });

    const filename = file.name || "lecture";
    const extension = filename.split(".").pop()?.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    let text = "";
    let pages: number | undefined;
    const warnings: string[] = [];

    if (extension === "pdf") {
      if (buffer.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: "The file does not appear to be a valid PDF." }, { status: 400 });
      const extracted = await extractPdf(buffer);
      text = extracted.text; pages = extracted.pages; warnings.push(...extracted.warnings);
    } else if (extension === "docx") {
      const extracted = await mammoth.extractRawText({ buffer });
      text = extracted.value;
      if (extracted.messages.length) warnings.push("The Word document was read, but some formatting or embedded elements were not represented in the extracted plain text.");
      if (!text.trim()) warnings.push("No readable text was found in this Word document.");
    } else if (extension === "pptx") {
      if (buffer.subarray(0, 2).toString() !== "PK") return NextResponse.json({ error: "The file does not appear to be a valid PowerPoint package." }, { status: 400 });
      const extracted = extractPptx(buffer);
      text = extracted.text; pages = extracted.pages; warnings.push(...extracted.warnings);
    } else if (extension === "txt" || extension === "md" || extension === "csv") {
      text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
      if (extension === "md") warnings.push("Markdown formatting markers are preserved as text; embedded images and linked files are not downloaded.");
      if (extension === "csv") warnings.push("CSV rows are preserved as text; spreadsheet formulas and cell formatting are not evaluated.");
    } else if (extension === "png" || extension === "jpg" || extension === "jpeg" || extension === "webp") {
      const mimeType = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg";
      const ocr = await extractImageOcr(buffer, mimeType);
      text = ocr.text;
      pages = 1;
      warnings.push(...ocr.warnings);
    } else if (extension === "doc") {
      return NextResponse.json({ error: "Legacy .doc files are not supported yet. Open the file in Word and save it as .docx, then upload it again." }, { status: 415 });
    } else {
      return NextResponse.json({ error: "Unsupported format. Upload PDF, DOCX, PPTX, TXT, MD, CSV, or PNG/JPG/WebP images." }, { status: 415 });
    }

    text = cleanText(text);
    if (text.length > MAX_TEXT_CHARS) {
      text = text.slice(0, MAX_TEXT_CHARS);
      warnings.push("The text was shortened to the safe processing limit of 1.5 million characters.");
    }
    if (!text) return NextResponse.json({ error: "The document contains no extractable text." }, { status: 422 });

    return NextResponse.json({ filename, format: extension, ...(pages !== undefined ? { pages } : {}), words: countWords(text), characters: text.length, text, warnings });
  } catch (error) {
    console.error("Document extraction failed:", error);
    const msg = error instanceof Error ? error.message : "The document could not be read.";
    return NextResponse.json({ error: msg }, { status: msg.includes("GEMINI_API_KEY") ? 503 : 500 });
  }
}
