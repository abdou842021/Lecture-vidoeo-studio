import { NextRequest, NextResponse } from "next/server";
import { allowAiRequest, clientIp } from "@/lib/ai-rate-limit";
import { detectScenes } from "@/video-engine/scene-detect.mjs";
import mammoth from "mammoth";
import { parseSharedStrings, sheetXmlToText } from "@/lib/xlsx-text";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { inflateRawSync } from "node:zlib";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_CHARS = 1_500_000;

function countWords(text: string) {
  // Same definition everywhere in the app (Studio chips + Study Tools):
  // whitespace-delimited tokens.
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function cleanText(text: string) {
  return text.replace(/\u0000/g, "").replace(/[\t\u00a0 ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function extractImageOcr(buffer: Buffer, mimeType: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Image OCR requires GEMINI_API_KEY on the server. Add GEMINI_API_KEY in project secrets or upload a searchable PDF, DOCX, PPTX, or TXT file."
    );
  }
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Transcribe all visible text, headings, lists, and tables from this lecture image accurately in reading order (preserve Arabic or English). Do not summarize or invent any text."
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
    throw new Error(payload?.error?.message || `Image OCR failed (HTTP ${response.status}).`);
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

async function extractScannedPdfOcr(buffer: Buffer) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Scanned PDF OCR requires GEMINI_API_KEY on the server.");
  }
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Transcribe all text from every page of this scanned lecture PDF accurately in reading order. Preserve Arabic or English, headings, lists, and tables. Begin each page with [Page N]. Do not summarize, translate, or invent any text."
            },
            {
              inlineData: {
                mimeType: "application/pdf",
                data: buffer.toString("base64")
              }
            }
          ]
        }
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 }
    }),
    signal: AbortSignal.timeout(100_000)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Scanned PDF OCR failed (HTTP ${response.status}).`);
  }
  const text = payload?.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
  if (!text) {
    throw new Error("No readable text was detected in this scanned PDF.");
  }
  return {
    text,
    warnings: ["Extracted with Gemini PDF OCR because this PDF has no selectable text layer. Review the transcription carefully for recognition errors before generating slides or video."]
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
  if (pages.every(page => !page.trim())) warnings.push("No selectable text was found. This may be a scanned/image-only PDF; add GEMINI_API_KEY to OCR it automatically, or upload its pages as images.");
  else if (pages.some(page => !page.trim())) warnings.push("Some pages contain no selectable text and may consist of scanned images.");
  return { text: pages.map((page, i) => page ? `[Page ${i + 1}]\n${page}` : `[Page ${i + 1}]\n[No selectable text]`).join("\n\n"), pages: pdf.numPages, warnings, needsOcr: pages.every(page => !page.trim()) };
}

function decodeXml(value: string) {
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


function extractXlsx(buffer: Buffer) {
  const minOffset = Math.max(0, buffer.length - 65_557);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("The spreadsheet file is not a valid ZIP package.");
  const entries = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (entries > 5000 || centralOffset >= buffer.length) throw new Error("The spreadsheet package structure is not supported.");
  let sharedXml = "";
  const sheets: { number: number; xml: string }[] = [];
  let cursor = centralOffset;
  let totalExpanded = 0;
  for (let i = 0; i < entries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error("The spreadsheet package has a damaged ZIP directory.");
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const expandedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    cursor += 46 + nameLength + extraLength + commentLength;
    const isShared = name === "xl/sharedStrings.xml";
    const sheetMatch = /^xl\/worksheets\/sheet(\d+)\.xml$/i.exec(name);
    if (!isShared && !sheetMatch) continue;
    if (method !== 0 && method !== 8) throw new Error("A spreadsheet entry uses an unsupported ZIP compression method.");
    if (expandedSize > 20 * 1024 * 1024 || totalExpanded + expandedSize > 50 * 1024 * 1024) throw new Error("The spreadsheet content exceeds the safe extraction limit.");
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("A spreadsheet entry is damaged.");
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    if (compressed.length !== compressedSize) throw new Error("A spreadsheet entry is truncated.");
    const xmlBuffer = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: 20 * 1024 * 1024 });
    totalExpanded += xmlBuffer.length;
    const xml = xmlBuffer.toString("utf8");
    if (isShared) sharedXml = xml;
    else sheets.push({ number: Number(sheetMatch?.[1] ?? sheets.length + 1), xml });
  }
  sheets.sort((a, b) => a.number - b.number);
  if (!sheets.length) throw new Error("No worksheets were found in this spreadsheet file.");
  const shared = parseSharedStrings(sharedXml);
  const parts = sheets.map((sheet, idx) => {
    const text = sheetXmlToText(sheet.xml, shared);
    return "[Sheet " + (idx + 1) + "]\n" + (text || "[No readable cell values]");
  });
  return {
    text: parts.join("\n\n"),
    pages: sheets.length,
    warnings: ["Spreadsheet formulas are shown as their last saved values; charts, images and pivot tables are not extracted."],
  };
}

const AUDIO_MIME_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  flac: "audio/flac",
  webm: "audio/webm"
};
const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "webm", "mkv", "avi", "m4v"]);

async function extractAudioFromVideo(buffer: Buffer, extension: string, timeoutMs = 240_000): Promise<Buffer> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lecture-video-extract-"));
  try {
    const safeExt = extension.replace(/[^a-z0-9]/g, "") || "mp4";
    const inputPath = path.join(dir, `input.${safeExt}`);
    const outputPath = path.join(dir, "audio.wav");
    await fs.writeFile(inputPath, buffer);
    await new Promise<void>((resolve, reject) => {
      execFile(
        "ffmpeg",
        ["-y", "-v", "error", "-i", inputPath, "-vn", "-ac", "1", "-ar", "16000", outputPath],
        { timeout: timeoutMs },
        (err) => (err ? reject(new Error("FFmpeg could not extract audio from this video file. Check that the file is a valid media file.")) : resolve())
      );
    });
    return await fs.readFile(outputPath);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function transcribeWithGroq(buffer: Buffer, mimeType: string, filename: string, timeoutMs = 240_000): Promise<{ text: string; words?: Array<{ w: string; startMs: number; endMs: number }> }> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("Groq transcription is not configured.");
  const form = new FormData();
  form.append("file", new Blob([buffer as unknown as BlobPart], { type: mimeType }), filename || "audio.wav");
  form.append("model", "whisper-large-v3-turbo");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(timeoutMs)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Groq transcription failed (HTTP ${response.status}).`);
  }
  const text = typeof payload?.text === "string" ? payload.text.trim() : "";
  if (!text) throw new Error("No speech was detected in this audio file.");
  const rawWords = Array.isArray(payload?.words) ? payload.words : [];
  const words = rawWords
    .map((w: { word?: string; start?: number; end?: number }) => ({
      w: String(w?.word || "").trim(),
      startMs: Math.max(0, Math.round(Number(w?.start) * 1000)),
      endMs: Math.max(0, Math.round(Number(w?.end) * 1000))
    }))
    .filter((w: { w: string; startMs: number; endMs: number }) => w.w && Number.isFinite(w.startMs) && Number.isFinite(w.endMs) && w.endMs >= w.startMs);
  return { text, words: words.length ? words : undefined };
}

async function transcribeWithGemini(buffer: Buffer, mimeType: string, timeoutMs = 240_000): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Gemini transcription is not configured.");
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{
        role: "user",
        parts: [
          { text: "Transcribe all speech in this audio file verbatim in the same language as spoken. Preserve headings and paragraph breaks where spoken. Return only the transcript, without commentary." },
          { inlineData: { mimeType, data: buffer.toString("base64") } }
        ]
      }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 }
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Gemini transcription failed (HTTP ${response.status}).`);
  }
  const text = payload?.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
  if (!text) throw new Error("No speech was detected in this audio file.");
  return text;
}

export async function POST(request: NextRequest) {
  const routeStartedAt = Date.now();
  // Route budget (maxDuration 300 minus margin): ffmpeg extraction and
  // transcription share ONE deadline instead of 240s each sequentially.
  const remainingBudgetMs = () => Math.max(10_000, 285_000 - (Date.now() - routeStartedAt));
  try {
    if (!allowAiRequest(`extract:${clientIp(request)}`, 20)) return NextResponse.json({ error: "Upload limit reached for this connection. Please wait a minute and try again." }, { status: 429 });
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "Expected a multipart file upload (PDF, DOCX, PPTX, XLSX, TXT, MD, CSV, image, audio, or video)." }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF, DOCX, PPTX, XLSX, TXT, MD, CSV, image, audio, or video file first." }, { status: 400 });
    if (file.size === 0) return NextResponse.json({ error: "The selected file is empty." }, { status: 400 });
    const maxUploadBytes = process.env.VERCEL ? 4_500_000 : MAX_FILE_BYTES;
    if (file.size > maxUploadBytes) return NextResponse.json({ error: process.env.VERCEL ? "This host accepts uploads up to about 4.5 MB. Split or compress the file, or run the studio locally for larger files." : "The file exceeds the 25 MB limit. Split large lectures into smaller files." }, { status: 413 });

    const filename = file.name || "lecture";
    const extension = filename.split(".").pop()?.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    let text = "";
    let wordTimings: Array<{ w: string; startMs: number; endMs: number }> | undefined;
    let sceneCuts: number[] | undefined;
    let pages: number | undefined;
    const warnings: string[] = [];

    if (extension === "pdf") {
      if (buffer.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: "The file does not appear to be a valid PDF." }, { status: 400 });
      const extracted = await extractPdf(buffer);
      pages = extracted.pages;
      if (extracted.needsOcr && process.env.GEMINI_API_KEY) {
        try {
          const ocr = await extractScannedPdfOcr(buffer);
          text = ocr.text;
          warnings.push(...ocr.warnings);
        } catch (ocrError) {
          text = extracted.text;
          warnings.push(...extracted.warnings);
          warnings.push(`Automatic scanned-PDF OCR failed (${ocrError instanceof Error ? ocrError.message : "unknown error"}); returning the (empty) text layer only.`);
        }
      } else {
        text = extracted.text;
        warnings.push(...extracted.warnings);
      }
    } else if (extension === "docx") {
      const extracted = await mammoth.extractRawText({ buffer });
      text = extracted.value;
      if (extracted.messages.length) warnings.push("The Word document was read, but some formatting or embedded elements were not represented in the extracted plain text.");
      if (!text.trim()) warnings.push("No readable text was found in this Word document.");
    } else if (extension === "pptx") {
      if (buffer.subarray(0, 2).toString() !== "PK") return NextResponse.json({ error: "The file does not appear to be a valid PowerPoint package." }, { status: 400 });
      const extracted = extractPptx(buffer);
      text = extracted.text; pages = extracted.pages; warnings.push(...extracted.warnings);
    } else if (extension === "xlsx") {
      if (buffer.subarray(0, 2).toString() !== "PK") return NextResponse.json({ error: "The file does not appear to be a valid Excel spreadsheet." }, { status: 400 });
      const extracted = extractXlsx(buffer);
      text = extracted.text; pages = extracted.pages; warnings.push(...extracted.warnings);
    } else if (extension === "txt" || extension === "md" || extension === "markdown" || extension === "csv") {
      text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
    } else if (extension === "png" || extension === "jpg" || extension === "jpeg" || extension === "webp") {
      const mimeType = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg";
      const ocr = await extractImageOcr(buffer, mimeType);
      text = ocr.text;
      pages = 1;
      warnings.push(...ocr.warnings);
    } else if (AUDIO_MIME_TYPES[extension || ""] || VIDEO_EXTENSIONS.has(extension || "")) {
      const isVideo = VIDEO_EXTENSIONS.has(extension || "");
      let audioBuffer: Buffer = buffer;
      let audioMime = AUDIO_MIME_TYPES[extension || ""] || "audio/wav";
      let audioName = filename;
      if (isVideo) {
        if (process.env.VERCEL) return NextResponse.json({ error: "Video transcription needs FFmpeg, which is not available on this serverless host. Upload the audio track (MP3/WAV) instead, or run the studio locally for video files." }, { status: 503 });
        audioBuffer = await extractAudioFromVideo(buffer, extension || "mp4", Math.min(240_000, Math.max(10_000, remainingBudgetMs() - 30_000)));
        audioMime = "audio/wav";
        audioName = filename.replace(/\.[^.]+$/, "") + ".wav";
      }
      if (isVideo) {
        try {
          const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "lecture-scene-detect-"));
          try {
            const extName = extension === "webm" ? ".webm" : extension === "mkv" ? ".mkv" : extension === "avi" ? ".avi" : ".mp4";
            const videoPath = path.join(tmpDir, "source" + extName);
            await fs.writeFile(videoPath, buffer);
            const detected = (await Promise.race([
              detectScenes(videoPath, { threshold: 0.35, minDurationSec: 1 }),
              new Promise((_resolve, reject) => setTimeout(() => reject(new Error("scene detection timed out")), Math.max(5_000, remainingBudgetMs() - 30_000))),
            ]) as Awaited<ReturnType<typeof detectScenes>>);
            if (detected.cuts.length) {
              sceneCuts = detected.cuts;
              warnings.push(`Detected ${detected.cuts.length} scene cut(s) in the source video; timestamps are included as sceneCuts.`);
            }
          } finally {
            await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
          }
        } catch {
          warnings.push("Scene detection was unavailable for this video; transcript extraction is unaffected.");
        }
      }
      if (process.env.GROQ_API_KEY) {
        const transcribed = await transcribeWithGroq(audioBuffer, audioMime, audioName, Math.min(240_000, remainingBudgetMs()));
        text = transcribed.text;
        wordTimings = transcribed.words;
        warnings.push("Transcribed with Groq Whisper. Review the transcript for recognition errors before generating slides or video.");
      } else if (process.env.GEMINI_API_KEY) {
        text = await transcribeWithGemini(audioBuffer, audioMime, Math.min(240_000, remainingBudgetMs()));
        warnings.push("Transcribed with Gemini audio transcription. Review the transcript for recognition errors before generating slides or video.");
      } else {
        return NextResponse.json({ error: "Audio/video transcription requires GROQ_API_KEY or GEMINI_API_KEY on the server. Add a key in hosting secrets, or upload the transcript as a text file instead." }, { status: 503 });
      }
    } else if (extension === "doc") {
      return NextResponse.json({ error: "Legacy .doc files are not supported yet. Open the file in Word and save it as .docx, then upload it again." }, { status: 415 });
    } else {
      return NextResponse.json({ error: "Unsupported format. Upload PDF (including scanned PDFs when GEMINI_API_KEY is set), DOCX, PPTX, XLSX, TXT, MD, CSV, PNG/JPG/WebP images, or audio/video files for transcription (requires GROQ_API_KEY or GEMINI_API_KEY on the server)." }, { status: 415 });
    }

    text = cleanText(text);
    if (text.length > MAX_TEXT_CHARS) {
      text = text.slice(0, MAX_TEXT_CHARS);
      warnings.push("The text was shortened to the safe processing limit of 1.5 million characters.");
    }
    if (!text) return NextResponse.json({ error: "The document contains no extractable text." }, { status: 422 });

    return NextResponse.json({ filename, format: extension, ...(pages !== undefined ? { pages } : {}), words: countWords(text), characters: text.length, text, ...(wordTimings ? { wordTimings } : {}), ...(sceneCuts ? { sceneCuts } : {}), warnings });
  } catch (error) {
    console.error("Document extraction failed:", error);
    const msg = error instanceof Error ? error.message : "The document could not be read.";
    return NextResponse.json({ error: msg }, { status: msg.includes("GEMINI_API_KEY") ? 503 : 500 });
  }
}
