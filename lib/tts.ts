import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import type { TtsCaptionCue } from "@/lib/asset-store";
import { cacheKey, readBufferCache, readJsonCache, writeBufferCache, writeJsonCache } from "./cache.ts";

export type TtsVoiceOption = {
  id: string;
  label: string;
  language: "ar" | "en" | "fr";
  gender: "female" | "male";
};

export const TTS_VOICES: TtsVoiceOption[] = [
  { id: "auto", label: "Free Microsoft Edge Neural (Auto)" },
  { id: "groq:noura", label: "Groq Orpheus — نورة (عربي طبيعي)" },
  { id: "groq:fahad", label: "Groq Orpheus — فهد (عربي طبيعي)" },
  { id: "groq:diana", label: "Groq Orpheus — Diana (Natural EN)" },
  { id: "groq:troy", label: "Groq Orpheus — Troy (Natural EN)" },
  { id: "ar-SA-ZariyahNeural", label: "Edge Neural — زارية (العربية)" },
  { id: "ar-SA-HamedNeural", label: "Edge Neural — حامد (العربية)" },
  { id: "ar-EG-SalmaNeural", label: "Edge Neural — سلمى (مصر)" },
  { id: "ar-DZ-AminaNeural", label: "Edge Neural — أمينة (الجزائر)" },
  { id: "en-US-AriaNeural", label: "Edge Neural — Aria (English US)" },
  { id: "en-US-GuyNeural", label: "Edge Neural — Guy (English US)" },
  { id: "fr-FR-DeniseNeural", label: "Edge Neural — Denise (Français)" }
].map((v) => ({
  id: v.id,
  label: v.label,
  language: v.id.includes("ar") || v.id.includes("noura") || v.id.includes("fahad") ? "ar" : v.id.includes("fr") ? "fr" : "en",
  gender: v.id.includes("Hamed") || v.id.includes("Guy") || v.id.includes("fahad") || v.id.includes("troy") ? "male" : "female"
}));

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "143.0.3650.75";
const SEC_MS_GEC_VERSION = `1-${CHROMIUM_FULL_VERSION}`;
const WIN_EPOCH_OFFSET_SEC = 11644473600;
const EDGE_HOST = "speech.platform.bing.com";
const EDGE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";
const EDGE_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_FULL_VERSION} Safari/537.36 Edg/${CHROMIUM_FULL_VERSION}`;

const VOICE_RE = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9]+Neural$/;
const GROQ_VOICE_RE = /^groq:(noura|lulwa|aisha|fahad|sultan|abdullah|diana|autumn|hannah|troy|austin|daniel)$/;
const RATE_RE = /^[+-]?\d{1,2}%$/;

/** True when an explicit voice id is a real catalog/pattern voice (auto aside). */
export function isValidVoice(voice: unknown): boolean {
  if (typeof voice !== "string") return false;
  const v = voice.trim();
  if (v === "auto") return true;
  return GROQ_VOICE_RE.test(v) || VOICE_RE.test(v);
}

/** Effective (resolved) voice for cache keys: Groq passthrough, else resolveVoice. */
export function effectiveVoiceFor(text: string, requested?: string): string {
  const req = (requested || "auto").trim();
  if (GROQ_VOICE_RE.test(req)) return req;
  return resolveVoice(text, req === "auto" ? undefined : req);
}

/**
 * Two-host dialogue pair (NotebookLM Audio Overview style): one female and
 * one male Edge voice per language, alternating scene by scene. The French
 * male id is pattern-valid (VOICE_RE) even though it is not in the picker
 * catalog; synthesis falls back gracefully if a provider rejects it.
 */
export function dialogueVoicePair(language: string): [string, string] {
  const lang = String(language || "").toLowerCase();
  if (lang.startsWith("ar") || lang.includes("arab")) return ["ar-SA-ZariyahNeural", "ar-SA-HamedNeural"];
  if (lang.startsWith("fr") || lang.includes("fran")) return ["fr-FR-DeniseNeural", "fr-FR-HenriNeural"];
  return ["en-US-AriaNeural", "en-US-GuyNeural"];
}

export function resolveVoice(text: string, requested?: string): string {
  if (requested && requested !== "auto") {
    if (GROQ_VOICE_RE.test(requested) || VOICE_RE.test(requested)) return requested;
  }
  // Majority-script rule (same proportion as the director's language
  // detection): a quoted Arabic term inside English narration must keep
  // the English voice, while Arabic narration with an English term keeps
  // the Arabic voice. No absolute Arabic-char minimum, so short Arabic
  // scenes still resolve to the Arabic voice.
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (arabic > 0 && arabic >= latin * 0.5) {
    return "ar-SA-ZariyahNeural";
  }
  return "en-US-AriaNeural";
}

export function normalizeRate(rate?: string): string {
  if (rate && RATE_RE.test(rate)) {
    return rate.startsWith("+") || rate.startsWith("-") ? rate : `+${rate}`;
  }
  return "+0%";
}

function normalizeSpokenText(raw: string): string {
  const cleaned = raw
    .replace(/[•▪►→←]/g, ", ")
    .replace(/\r?\n+/g, ". ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 30000);
  if (!cleaned) return "";
  return /[.!?؟؛]$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

function splitIntoSpeechChunks(text: string, maxChars = 185): string[] {
  const sentences = text.split(/(?<=[.!?؟؛،\n])\s+/).map((s) => s.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) { chunks.push(current); current = ""; }
      const words = sentence.split(/\s+/);
      let part = "";
      for (const word of words) {
        if ((part + " " + word).trim().length > maxChars && part) {
          chunks.push(part);
          part = word;
        } else {
          part = part ? `${part} ${word}` : word;
        }
      }
      if (part) chunks.push(part);
      continue;
    }
    if ((current + " " + sentence).trim().length > maxChars && current) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [text.slice(0, maxChars)];
}

function generateSecMsGec(clockSkewSec = 0): string {
  const unixSec = Math.floor(Date.now() / 1000) + clockSkewSec;
  const winSec = unixSec + WIN_EPOCH_OFFSET_SEC;
  const roundedWinSec = winSec - (winSec % 300);
  const ticksStr = `${roundedWinSec}0000000${TRUSTED_CLIENT_TOKEN}`;
  return createHash("sha256").update(ticksStr, "ascii").digest("hex").toUpperCase();
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .trim();
}

function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const maskKey = randomBytes(4);
  const len = payload.length;
  let headerLen = 6;
  if (len >= 126 && len <= 65535) headerLen = 8;
  else if (len > 65535) headerLen = 14;

  const frame = Buffer.allocUnsafe(headerLen + len);
  frame[0] = 0x80 | (opcode & 0x0f);
  let offset = 2;
  if (len < 126) {
    frame[1] = 0x80 | len;
  } else if (len <= 65535) {
    frame[1] = 0x80 | 126;
    frame.writeUInt16BE(len, 2);
    offset = 4;
  } else {
    frame[1] = 0x80 | 127;
    frame.writeUInt32BE(Math.floor(len / 0x100000000), 2);
    frame.writeUInt32BE(len >>> 0, 6);
    offset = 10;
  }
  maskKey.copy(frame, offset);
  offset += 4;
  for (let i = 0; i < len; i += 1) {
    frame[offset + i] = payload[i] ^ maskKey[i & 3];
  }
  return frame;
}

type WordTiming = { startMs: number; endMs: number; text: string };

function buildCaptionsFromTimings(timings: WordTiming[], fallbackText: string, totalMs: number, leadInMs = 80): TtsCaptionCue[] {
  if (timings.length > 0) {
    const cues: TtsCaptionCue[] = [];
    let currentWords: string[] = [];
    let cueStart = timings[0].startMs + leadInMs;
    let cueEnd = timings[0].endMs + leadInMs;

    for (let i = 0; i < timings.length; i += 1) {
      const item = timings[i];
      if (currentWords.length === 0) cueStart = item.startMs + leadInMs;
      currentWords.push(item.text);
      cueEnd = Math.max(item.endMs + leadInMs, cueStart + 350);

      const joined = currentWords.join(" ");
      const hitPunctuation = /[.!?؟،؛:]$/.test(item.text);
      const tooLong = currentWords.length >= 7 || joined.length >= 42 || cueEnd - cueStart >= 4000;
      const isLast = i === timings.length - 1;
      if (hitPunctuation || tooLong || isLast) {
        cues.push({ startMs: Math.round(cueStart), endMs: Math.round(cueEnd), text: joined });
        currentWords = [];
      }
    }
    if (cues.length > 0) {
      // The 350ms minimum above can push a cue past the probed audio
      // duration (the normalized tail is only 220ms), and a forced minimum
      // can overlap the next cue. Clamp every cue inside [0, totalMs] and
      // end each cue no later than the next cue's start, preserving text.
      const endBound = Math.max(1, Math.round(totalMs));
      const safe = cues.map((cue) => {
        const startMs = Math.min(Math.max(0, cue.startMs), endBound - 1);
        const endMs = Math.min(Math.max(startMs + 1, cue.endMs), endBound);
        return { startMs, endMs: Math.max(startMs + 1, endMs), text: cue.text };
      });
      for (let i = 0; i < safe.length - 1; i += 1) {
        if (safe[i].endMs > safe[i + 1].startMs && safe[i + 1].startMs > safe[i].startMs) {
          safe[i].endMs = safe[i + 1].startMs;
        }
      }
      return safe;
    }
  }

  const parts = splitIntoSpeechChunks(fallbackText, 48);
  const totalChars = parts.reduce((sum, item) => sum + Math.max(1, item.length), 0);
  const cues: TtsCaptionCue[] = [];
  const endBound = Math.max(1, Math.round(totalMs));
  let cursor = Math.min(leadInMs, endBound - 1);
  const usableMs = Math.max(1000, totalMs - leadInMs - 180);
  for (const part of parts) {
    const share = Math.max(700, Math.round((Math.max(1, part.length) / totalChars) * usableMs));
    // The 700ms floor can make cumulative shares overrun totalMs (advancing
    // cursor by the unclamped share emitted inverted startMs>endMs cues).
    // Cap the cursor at the cue end instead; once the timeline is spent,
    // fold remaining parts into the previous cue so no text is lost and
    // every cue keeps startMs < endMs <= totalMs.
    if (cursor >= endBound) {
      const prev = cues[cues.length - 1];
      if (prev) {
        prev.text = prev.text ? `${prev.text} ${part}` : part;
        prev.endMs = endBound;
      } else {
        cues.push({ startMs: endBound - 1, endMs: endBound, text: part });
      }
      continue;
    }
    const endMs = Math.min(endBound, cursor + share);
    cues.push({ startMs: cursor, endMs: Math.max(cursor + 1, endMs), text: part });
    cursor = cues[cues.length - 1].endMs;
  }
  if (cues.length > 0) cues[cues.length - 1].endMs = Math.max(cues[cues.length - 1].endMs, endBound);
  return cues;
}

function looksLikeMp3(buffer: Buffer): boolean {
  if (buffer.byteLength < 512) return false;
  const scanLimit = Math.min(64, buffer.byteLength - 2);
  for (let i = 0; i < scanLimit; i += 1) {
    if (buffer[i] === 0x49 && buffer[i + 1] === 0x44 && buffer[i + 2] === 0x33) return true;
    if (buffer[i] === 0xff && (buffer[i + 1] & 0xe0) === 0xe0) return true;
  }
  return false;
}

function parseWav(buffer: Buffer): { audioFormat: number; channels: number; sampleRate: number; byteRate: number; blockAlign: number; bitsPerSample: number; pcm: Buffer } | null {
  if (buffer.byteLength < 44) return null;
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") return null;
  let offset = 12;
  let audioFormat = 1;
  let channels = 1;
  let sampleRate = 24000;
  let byteRate = 48000;
  let blockAlign = 2;
  let bitsPerSample = 16;
  let foundFmt = false;
  let pcm: Buffer | null = null;

  while (offset + 8 <= buffer.byteLength) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(buffer.byteLength, dataStart + chunkSize);
    if (chunkId === "fmt " && chunkSize >= 16) {
      audioFormat = buffer.readUInt16LE(dataStart);
      channels = buffer.readUInt16LE(dataStart + 2);
      sampleRate = buffer.readUInt32LE(dataStart + 4);
      byteRate = buffer.readUInt32LE(dataStart + 8);
      blockAlign = buffer.readUInt16LE(dataStart + 12);
      bitsPerSample = buffer.readUInt16LE(dataStart + 14);
      foundFmt = true;
    } else if (chunkId === "data") {
      pcm = buffer.subarray(dataStart, dataEnd);
      break;
    }
    offset = dataStart + chunkSize + (chunkSize % 2);
  }
  if (!foundFmt || !pcm || pcm.byteLength < 64) return null;
  return { audioFormat, channels, sampleRate, byteRate, blockAlign, bitsPerSample, pcm };
}

function concatWavBuffersAndMeasure(buffers: Buffer[]): { buffer: Buffer; durationSeconds: number | null; mimeType: "audio/wav" } {
  const parsed = buffers.map(parseWav).filter((x): x is NonNullable<typeof x> => Boolean(x));
  if (parsed.length !== buffers.length || parsed.length === 0) {
    throw new Error("Groq TTS returned an invalid WAV audio stream.");
  }
  const head = parsed[0];
  const pcmTotal = parsed.reduce((sum, p) => sum + p.pcm.byteLength, 0);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcmTotal, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(head.audioFormat, 20);
  header.writeUInt16LE(head.channels, 22);
  header.writeUInt32LE(head.sampleRate, 24);
  header.writeUInt32LE(head.byteRate, 28);
  header.writeUInt16LE(head.blockAlign, 32);
  header.writeUInt16LE(head.bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcmTotal, 40);

  const durationSeconds = head.byteRate > 0 ? Number((pcmTotal / head.byteRate).toFixed(2)) : null;
  return {
    buffer: Buffer.concat([header, ...parsed.map((p) => p.pcm)]),
    durationSeconds,
    mimeType: "audio/wav"
  };
}

// Prefer Remotion's bundled compositor binaries when present so TTS
// normalization/pauses work on hosts without FFmpeg on PATH.
function ffmpegBinary(): string {
  if (process.platform === "win32") {
    const candidate = path.join(process.cwd(), "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
    try { if (existsSync(candidate)) return candidate; } catch { /* fall through to PATH */ }
  }
  return "ffmpeg";
}

function ffprobeBinary(): string {
  if (process.platform === "win32") {
    const candidate = path.join(process.cwd(), "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffprobe.exe");
    try { if (existsSync(candidate)) return candidate; } catch { /* fall through to PATH */ }
  }
  return "ffprobe";
}

function execFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(ffmpegBinary(), args, { timeout: 20_000 }, (err) => (err ? reject(err) : resolve()));
  });
}

async function normalizeAndProbeFiles(inputFiles: string[], ext = "mp3"): Promise<{ buffer: Buffer; durationSeconds: number | null; normalized: boolean; mimeType: "audio/mpeg" | "audio/wav" }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "tts-norm-"));
  const cleanFile = path.join(dir, "clean.mp3");

  try {
    let targetFile = inputFiles[0];
    let normalized = false;

    try {
      if (inputFiles.length === 1) {
        await execFfmpeg([
          "-y", "-v", "error", "-i", inputFiles[0],
          "-ar", "44100", "-ac", "2", "-b:a", "128k",
          "-af", "adelay=80|80,apad=pad_dur=0.22",
          cleanFile
        ]);
      } else {
        const inputs = inputFiles.flatMap((f) => ["-i", f]);
        const filterRefs = inputFiles.map((_, idx) => `[${idx}:a]`).join("");
        await execFfmpeg([
          "-y", "-v", "error",
          ...inputs,
          "-filter_complex", `${filterRefs}concat=n=${inputFiles.length}:v=0:a=1[joined];[joined]adelay=80|80,apad=pad_dur=0.22[aout]`,
          "-map", "[aout]",
          "-ar", "44100", "-ac", "2", "-b:a", "128k",
          cleanFile
        ]);
      }
      const stat = await fs.stat(cleanFile);
      if (stat.isFile() && stat.size > 512) {
        targetFile = cleanFile;
        normalized = true;
      }
    } catch (ffmpegError) {
      console.warn("TTS ffmpeg normalize unavailable, using raw audio:", ffmpegError instanceof Error ? ffmpegError.message : ffmpegError);
      if (ext === "wav") {
        const wavBuffers = await Promise.all(inputFiles.map((f) => fs.readFile(f)));
        const stitched = concatWavBuffersAndMeasure(wavBuffers);
        return { buffer: stitched.buffer, durationSeconds: stitched.durationSeconds, normalized: false, mimeType: "audio/wav" };
      }
      if (inputFiles.length > 1) {
        // No FFmpeg on this host (e.g. serverless): chunks from a single
        // provider share encoder settings, so byte-concatenation yields a
        // playable MP3 stream. Duration is estimated by the caller.
        const parts = await Promise.all(inputFiles.map((f) => fs.readFile(f)));
        return { buffer: Buffer.concat(parts), durationSeconds: null, normalized: false, mimeType: "audio/mpeg" };
      }
    }

    let durationSeconds: number | null = null;
    try {
      const probeOut = await new Promise<string>((resolve, reject) => {
        execFile(
          ffprobeBinary(),
          ["-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", targetFile],
          { timeout: 8000 },
          (err, stdout) => (err ? reject(err) : resolve(stdout))
        );
      });
      const probe = JSON.parse(probeOut) as { format?: { duration?: string }; streams?: Array<{ codec_type?: string }> };
      const hasAudio = (probe.streams ?? []).some((s) => s.codec_type === "audio");
      const dur = Number.parseFloat(probe.format?.duration ?? "");
      if (!hasAudio || !Number.isFinite(dur) || dur <= 0.3) {
        throw new Error("Generated audio failed integrity verification.");
      }
      durationSeconds = dur;
    } catch (probeErr) {
      if (probeErr instanceof Error && probeErr.message.includes("integrity")) {
        throw probeErr;
      }
      console.warn("TTS ffprobe unavailable, estimating duration from bytes:", probeErr instanceof Error ? probeErr.message : probeErr);
      durationSeconds = null;
    }

    const finalBuffer = await fs.readFile(targetFile);
    if (!looksLikeMp3(finalBuffer)) {
      throw new Error("Synthesized audio output is not a valid MP3 stream.");
    }
    return { buffer: finalBuffer, durationSeconds, normalized, mimeType: "audio/mpeg" };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function synthesizeViaGroqOrpheus(text: string, requestedVoice: string, deadlineAt?: number): Promise<{ buffer: Buffer; voice: string; durationSeconds: number | null; normalized: boolean; mimeType: "audio/mpeg" | "audio/wav" }> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY is not configured.");

  const isArabic = /[\u0600-\u06FF]/.test(text);
  const voiceKey = requestedVoice.startsWith("groq:") ? requestedVoice.slice(5) : "";
  const arabicVoices = new Set(["noura", "lulwa", "aisha", "fahad", "sultan", "abdullah"]);
  const englishVoices = new Set(["diana", "autumn", "hannah", "troy", "austin", "daniel"]);

  const useArabicModel = voiceKey ? arabicVoices.has(voiceKey) : isArabic;
  const model = useArabicModel ? "canopylabs/orpheus-arabic-saudi" : "canopylabs/orpheus-v1-english";
  const voice = voiceKey && (arabicVoices.has(voiceKey) || englishVoices.has(voiceKey))
    ? voiceKey
    : useArabicModel ? "noura" : "diana";

  const chunks = splitIntoSpeechChunks(text, 185);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "groq-tts-"));
  const wavFiles: string[] = [];

  try {
    for (let i = 0; i < chunks.length; i += 1) {
      const remainingMs = deadlineAt ? deadlineAt - Date.now() : 25_000;
      if (remainingMs < 1_000) throw new Error("Groq TTS timed out before completing all chunks.");
      const response = await fetch("https://api.groq.com/openai/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model,
          voice,
          input: chunks[i],
          response_format: "wav"
        }),
        signal: AbortSignal.timeout(Math.min(25_000, Math.max(1_000, remainingMs)))
      });
      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        throw new Error(`Groq TTS HTTP ${response.status}: ${errBody.slice(0, 180)}`);
      }
      const wavBuffer = Buffer.from(await response.arrayBuffer());
      if (wavBuffer.byteLength < 1000) {
        throw new Error("Groq TTS returned an empty audio buffer.");
      }
      const wavPath = path.join(tmpDir, `chunk-${i}.wav`);
      await fs.writeFile(wavPath, wavBuffer);
      wavFiles.push(wavPath);
    }

    const result = await normalizeAndProbeFiles(wavFiles, "wav");
    return { ...result, voice: `groq:${voice}` };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function synthesizeViaEdgeWs(text: string, voice: string, rate: string, pitch: string, clockSkewSec = 0): Promise<{ audio: Buffer; timings: WordTiming[] }> {
  const connectionId = randomUUID().replace(/-/g, "");
  const requestId = randomUUID().replace(/-/g, "");
  const secMsGec = generateSecMsGec(clockSkewSec);
  const wsPath = `/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}&ConnectionId=${connectionId}`;
  const wsKey = randomBytes(16).toString("base64");
  const muid = randomBytes(16).toString("hex").toUpperCase();
  const lang = voice.split("-").slice(0, 2).join("-");
  const timestamp = new Date(Date.now() + clockSkewSec * 1000).toISOString();

  return new Promise((resolve, reject) => {
    let settled = false;
    const audioChunks: Buffer[] = [];
    const timings: WordTiming[] = [];
    let buffer = Buffer.alloc(0);
    let fragOpcode = 0;
    let fragParts: Buffer[] = [];
    let activeSocket: import("node:net").Socket | null = null;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      activeSocket?.destroy();
      reject(new Error("Edge TTS timed out."));
    }, 25_000);

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeSocket?.end();
      if (err) reject(err);
      else resolve({ audio: Buffer.concat(audioChunks), timings });
    };

    const req = https.request({
      host: EDGE_HOST,
      port: 443,
      path: wsPath,
      method: "GET",
      headers: {
        Upgrade: "websocket",
        Connection: "Upgrade",
        "Sec-WebSocket-Key": wsKey,
        "Sec-WebSocket-Version": "13",
        Origin: EDGE_ORIGIN,
        "User-Agent": EDGE_UA,
        Cookie: `muid=${muid};`,
        Pragma: "no-cache",
        "Cache-Control": "no-cache"
      }
    });

    req.on("error", (err) => finish(err));
    req.on("response", (res) => {
      const err = new Error(`Edge TTS HTTP ${res.statusCode ?? "error"}`) as Error & { statusCode?: number; dateHeader?: string };
      err.statusCode = res.statusCode;
      err.dateHeader = typeof res.headers.date === "string" ? res.headers.date : undefined;
      finish(err);
    });
    req.on("upgrade", (_res, socket, head) => {
      activeSocket = socket;
      if (head && head.length) buffer = Buffer.concat([buffer, head]);

      const configMsg =
        `X-Timestamp:${timestamp}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: {
                  sentenceBoundaryEnabled: "true",
                  wordBoundaryEnabled: "true"
                },
                outputFormat: "audio-24khz-48kbitrate-mono-mp3"
              }
            }
          }
        });

      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/06/synthesis' xml:lang='${lang}'>` +
        `<voice name='${voice}'>` +
        `<prosody pitch='${pitch}' rate='${rate}' volume='+0%'>${escapeXml(text)}</prosody>` +
        `</voice></speak>`;

      const ssmlMsg =
        `X-RequestId:${requestId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${timestamp}\r\n` +
        `Path:ssml\r\n\r\n${ssml}`;

      socket.write(encodeWsFrame(0x1, Buffer.from(configMsg, "utf8")));
      socket.write(encodeWsFrame(0x1, Buffer.from(ssmlMsg, "utf8")));

      const handleMessage = (opcode: number, payload: Buffer) => {
        if (opcode === 0x1) {
          const msg = payload.toString("utf8");
          if (msg.includes("Path:audio.metadata")) {
            const splitIndex = msg.indexOf("\r\n\r\n");
            if (splitIndex >= 0) {
              try {
                const json = JSON.parse(msg.slice(splitIndex + 4)) as {
                  Metadata?: Array<{ Type?: string; Data?: { Offset?: number; Duration?: number; text?: { Text?: string } } }>;
                };
                for (const item of json.Metadata ?? []) {
                  if (item.Type === "WordBoundary" && item.Data?.text?.Text) {
                    const startMs = (item.Data.Offset ?? 0) / 10_000;
                    const durMs = (item.Data.Duration ?? 0) / 10_000;
                    timings.push({ startMs, endMs: startMs + durMs, text: item.Data.text.Text });
                  }
                }
              } catch {
                // Ignore malformed metadata chunk.
              }
            }
          } else if (msg.includes("Path:turn.end")) {
            try { socket.write(encodeWsFrame(0x8, Buffer.alloc(0))); } catch { /* ignore */ }
            if (audioChunks.length === 0) finish(new Error("Edge TTS returned no audio data."));
            else finish();
          }
        } else if (opcode === 0x2 && payload.length >= 2) {
          const headerLen = payload.readUInt16BE(0);
          if (2 + headerLen <= payload.length) {
            const headerText = payload.subarray(2, 2 + headerLen).toString("utf8");
            if (headerText.includes("Path:audio")) {
              audioChunks.push(payload.subarray(2 + headerLen));
            }
          }
        }
      };

      const processBuffer = () => {
        while (buffer.length >= 2) {
          const b0 = buffer[0];
          const b1 = buffer[1];
          const fin = (b0 & 0x80) !== 0;
          const opcode = b0 & 0x0f;
          const masked = (b1 & 0x80) !== 0;
          let payloadLen = b1 & 0x7f;
          let offset = 2;

          if (payloadLen === 126) {
            if (buffer.length < 4) return;
            payloadLen = buffer.readUInt16BE(2);
            offset = 4;
          } else if (payloadLen === 127) {
            if (buffer.length < 10) return;
            payloadLen = buffer.readUInt32BE(2) * 0x100000000 + buffer.readUInt32BE(6);
            offset = 10;
          }
          if (masked) offset += 4;
          if (buffer.length < offset + payloadLen) return;

          const rawPayload = buffer.subarray(offset, offset + payloadLen);
          buffer = buffer.subarray(offset + payloadLen);

          if (opcode === 0x8) {
            if (audioChunks.length > 0) finish();
            else finish(new Error("Edge TTS closed connection before returning audio."));
            return;
          }
          if (opcode === 0x9) {
            socket.write(encodeWsFrame(0xA, rawPayload));
            continue;
          }
          if (opcode === 0xA) continue;

          if (opcode !== 0x0) {
            if (fin) handleMessage(opcode, rawPayload);
            else { fragOpcode = opcode; fragParts = [rawPayload]; }
          } else {
            fragParts.push(rawPayload);
            if (fin) {
              const combined = Buffer.concat(fragParts);
              const targetOp = fragOpcode;
              fragOpcode = 0;
              fragParts = [];
              handleMessage(targetOp, combined);
            }
          }
        }
      };

      socket.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        processBuffer();
      });
      socket.on("error", (err) => finish(err));
      socket.on("close", () => {
        if (!settled) {
          if (audioChunks.length > 0) finish();
          else finish(new Error("Edge TTS socket closed unexpectedly."));
        }
      });
      processBuffer();
    });

    req.end();
  });
}

async function synthesizeEdgeWithRetry(text: string, voice: string, rate: string, pitch: string): Promise<{ audio: Buffer; timings: WordTiming[] }> {
  try {
    return await synthesizeViaEdgeWs(text, voice, rate, pitch, 0);
  } catch (err) {
    const typed = err as Error & { statusCode?: number; dateHeader?: string };
    if (typed.statusCode === 403 && typed.dateHeader) {
      const serverMs = Date.parse(typed.dateHeader);
      if (Number.isFinite(serverMs)) {
        const skewSec = Math.round((serverMs - Date.now()) / 1000);
        return await synthesizeViaEdgeWs(text, voice, rate, pitch, skewSec);
      }
    }
    throw err;
  }
}

async function synthesizeViaLocalEspeak(
  text: string,
  edgeVoice: string,
  rate: string,
  pitch: string,
  deadlineAt?: number
): Promise<{
  audio: Buffer;
  voice: string;
  durationSeconds: number;
  captions: TtsCaptionCue[];
  engine: "espeak-ng-local";
  mimeType: "audio/mpeg" | "audio/wav";
}> {
  const voiceCode = edgeVoice.startsWith("ar-") ? "ar" : edgeVoice.startsWith("fr-") ? "fr" : "en-us";
  const ratePercent = Number.parseInt(rate.replace("%", ""), 10);
  const wordsPerMinute = Math.max(80, Math.min(320, Math.round(160 * (1 + (Number.isFinite(ratePercent) ? ratePercent : 0) / 100))));
  const pitchHz = Number.parseInt(pitch.replace("Hz", ""), 10);
  const pitchValue = Math.max(0, Math.min(99, 50 + (Number.isFinite(pitchHz) ? pitchHz * 2 : 0)));

  const chunks = splitIntoSpeechChunks(text, 1800);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "espeak-tts-"));
  try {
    const files: string[] = [];
    for (let i = 0; i < chunks.length; i += 1) {
      const remainingMs = deadlineAt ? deadlineAt - Date.now() : 60_000;
      if (remainingMs < 1_000) throw new Error("Local espeak TTS timed out before completing all chunks.");
      const file = path.join(dir, `chunk-${i}.wav`);
      await new Promise<void>((resolve, reject) => {
        execFile(
          "espeak-ng",
          ["-v", voiceCode, "-s", String(wordsPerMinute), "-p", String(pitchValue), "-w", file, chunks[i]],
          { timeout: Math.min(60_000, Math.max(1_000, remainingMs)) },
          (err) => (err ? reject(err) : resolve())
        );
      });
      const stat = await fs.stat(file).catch(() => null);
      if (!stat?.isFile() || stat.size < 512) throw new Error("Local speech synthesis returned empty audio.");
      files.push(file);
    }
    const verified = await normalizeAndProbeFiles(files, "wav");
    const estimated = verified.mimeType === "audio/wav" ? verified.buffer.byteLength / 42000 : verified.buffer.byteLength / 16000;
    const durationSeconds = Number(Math.max(1.5, verified.durationSeconds ?? estimated).toFixed(2));
    return {
      audio: verified.buffer,
      voice: `espeak-ng:${voiceCode}`,
      durationSeconds,
      captions: buildCaptionsFromTimings([], text, durationSeconds * 1000, verified.normalized ? 80 : 0),
      engine: "espeak-ng-local",
      mimeType: verified.mimeType
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function synthesizeViaGoogleTranslate(
  text: string,
  edgeVoice: string,
  deadlineMs: number
): Promise<{
  audio: Buffer;
  voice: string;
  durationSeconds: number;
  captions: TtsCaptionCue[];
  engine: "google-translate";
  mimeType: "audio/mpeg";
}> {
  // Free keyless fallback (works where Edge Neural is IP-blocked, e.g.
  // serverless hosts). Unofficial Google Translate TTS endpoint, chunked
  // at 180 chars and concatenated through the same normalize/probe path
  // as Edge. Quality is functional, not studio-grade.
  const lang = edgeVoice.startsWith("ar-") ? "ar" : edgeVoice.startsWith("fr-") ? "fr" : "en";
  const chunks = splitIntoSpeechChunks(text, 180);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "google-tts-"));
  try {
    const files: string[] = [];
    const chunkBuffers = await Promise.all(chunks.map(async (chunk) => {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs < 3000) throw new Error("Google Translate TTS timed out.");
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(chunk)}`;
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
          Referer: "https://translate.google.com/"
        },
        signal: AbortSignal.timeout(Math.min(30_000, remainingMs))
      });
      if (!response.ok) throw new Error(`Google Translate TTS HTTP ${response.status}.`);
      const audio = Buffer.from(await response.arrayBuffer());
      if (audio.byteLength < 512 || !looksLikeMp3(audio)) throw new Error("Google Translate TTS returned empty or corrupted audio.");
      return audio;
    }));
    for (let i = 0; i < chunkBuffers.length; i += 1) {
      const file = path.join(dir, `chunk-${i}.mp3`);
      await fs.writeFile(file, chunkBuffers[i]);
      files.push(file);
    }
    const verified = await normalizeAndProbeFiles(files, "mp3");
    const estimated = verified.buffer.byteLength / 6000 + 0.3;
    const durationSeconds = Number(Math.max(1.5, verified.durationSeconds ?? estimated).toFixed(2));
    return {
      audio: verified.buffer,
      voice: `google-translate:${lang}`,
      durationSeconds,
      captions: buildCaptionsFromTimings([], text, durationSeconds * 1000, verified.normalized ? 80 : 0),
      engine: "google-translate",
      mimeType: "audio/mpeg"
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function synthesizeSpeechUncached(options: {
  text: string;
  voice?: string;
  rate?: string;
  pitch?: string;
  deadlineAt?: number;
}): Promise<{
  audio: Buffer;
  voice: string;
  durationSeconds: number;
  captions: TtsCaptionCue[];
  engine: "groq-orpheus" | "edge-ws" | "google-translate" | "espeak-ng-local";
  mimeType: "audio/mpeg" | "audio/wav";
}> {
  const text = normalizeSpokenText(options.text);
  if (!text) throw new Error("Narration text is empty.");
  const requested = options.voice || "auto";
  const rate = normalizeRate(options.rate);
  const pitch = options.pitch && /^[+-]?\d{1,2}Hz$/.test(options.pitch) ? (options.pitch.startsWith("+") || options.pitch.startsWith("-") ? options.pitch : `+${options.pitch}`) : "+0Hz";
  const voiceDeadlineMs = options.deadlineAt ?? Date.now() + 50_000;
  // Groq chunk synthesis gets its own longer default budget (long texts
  // legitimately take >50s); an explicit caller deadline overrides both.
  const groqDeadlineMs = options.deadlineAt ?? Date.now() + 240_000;

  const wantsGroq = requested.startsWith("groq:");
  let groqFailure = "";
  let googleFailure = "";
  if (wantsGroq && !process.env.GROQ_API_KEY) groqFailure = "GROQ_API_KEY is not configured on the server";
  if (wantsGroq && process.env.GROQ_API_KEY) {
    try {
      const groqRes = await synthesizeViaGroqOrpheus(text, requested, groqDeadlineMs);
      const durationSeconds = Number(
        Math.max(1.5, groqRes.durationSeconds ?? groqRes.buffer.byteLength / 16000).toFixed(2)
      );
      const captions = buildCaptionsFromTimings([], text, durationSeconds * 1000, groqRes.normalized ? 80 : 0);
      return {
        audio: groqRes.buffer,
        voice: groqRes.voice,
        durationSeconds,
        captions,
        engine: "groq-orpheus",
        mimeType: groqRes.mimeType
      };
    } catch (error) {
      groqFailure = error instanceof Error ? error.message.slice(0, 240) : "Groq Orpheus request failed";
      // Fall back to free Edge Neural TTS (then local espeak-ng) instead of
      // failing narration when an explicitly requested Groq voice errors.
    }
  }

  const edgeVoice = resolveVoice(text, requested.startsWith("groq:") ? "auto" : requested);
  const chunks = splitIntoSpeechChunks(text, 1800);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "edge-mp3-"));
  try {
    try {
      const rawFiles: string[] = [];
      let firstChunkTimings: WordTiming[] = [];
      for (let i = 0; i < chunks.length; i += 1) {
        if (Date.now() > voiceDeadlineMs) throw new Error("Voice generation timed out before completing all chunks.");
        const result = await synthesizeEdgeWithRetry(chunks[i], edgeVoice, rate, pitch);
        if (!looksLikeMp3(result.audio)) throw new Error("Voice synthesis returned an empty or corrupted audio stream.");
        if (i === 0) firstChunkTimings = result.timings;
        const rawFile = path.join(dir, `chunk-${i}.mp3`);
        await fs.writeFile(rawFile, result.audio);
        rawFiles.push(rawFile);
      }
      const verified = await normalizeAndProbeFiles(rawFiles, "mp3");
      const bitrateEstimateSec = verified.buffer.byteLength / 6000 + 0.3;
      const durationSeconds = Number(Math.max(1.5, verified.durationSeconds ?? bitrateEstimateSec).toFixed(2));
      const captions = chunks.length === 1
        ? buildCaptionsFromTimings(firstChunkTimings, text, durationSeconds * 1000, verified.normalized ? 80 : 0)
        : buildCaptionsFromTimings([], text, durationSeconds * 1000, verified.normalized ? 80 : 0);
      return { audio: verified.buffer, voice: edgeVoice, durationSeconds, captions, engine: "edge-ws", mimeType: "audio/mpeg" };
    } catch (edgeError) {
      // Edge Neural can be unavailable (HTTP 403/429 or network). Never block
      // production for that: try the local espeak-ng voice, and only surface
      // the original Edge error when no local voice is installed either.
      const google = await synthesizeViaGoogleTranslate(text, edgeVoice, voiceDeadlineMs).catch((googleError) => {
        googleFailure = googleError instanceof Error ? googleError.message.slice(0, 240) : "Google Translate TTS failed";
        return null;
      });
      if (google) return google;
      const local = process.env.VERCEL ? null : await synthesizeViaLocalEspeak(text, edgeVoice, rate, pitch, voiceDeadlineMs).catch((localError) => { console.warn("Local espeak fallback unavailable:", localError instanceof Error ? localError.message : localError); return null; });
      if (local) return local;
      const edgeMessage = edgeError instanceof Error ? edgeError.message : "Edge Neural TTS failed";
      const parts = [
        groqFailure ? `Groq Orpheus: ${groqFailure}` : null,
        `Edge Neural: ${edgeMessage}`,
        googleFailure ? `Google Translate: ${googleFailure}` : null,
        "local espeak-ng fallback is not installed on this host"
      ].filter(Boolean);
      throw new Error(
        `Voice generation failed (${parts.join("; ")}). Accept the Groq Orpheus terms (org admin) and choose a Groq voice with a valid GROQ_API_KEY, or run on a host where Edge TTS is reachable or espeak-ng is installed.`
      );
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export type PauseSegment = { type: "text"; text: string } | { type: "pause"; seconds: number };

// Parse director-style pause tags such as "[pause: 2s]" or "[pause: 500ms]"
// (clamped to 0.1–10s) out of narration text. Pure and exported for tests.
export function parsePauseTags(text: string): PauseSegment[] {
  const out: PauseSegment[] = [];
  const re = /\[pause:\s*(\d+(?:\.\d+)?)\s*(ms|s)?\]/gi;
  let last = 0;
  let match: RegExpExecArray | null;
  const pushText = (t: string) => {
    const clean = t.trim();
    if (clean) out.push({ type: "text", text: clean });
  };
  while ((match = re.exec(text)) !== null) {
    pushText(text.slice(last, match.index));
    const raw = Number(match[1]);
    const seconds = match[2]?.toLowerCase() === "ms" ? raw / 1000 : raw;
    out.push({ type: "pause", seconds: Math.min(10, Math.max(0.1, Number.isFinite(seconds) ? seconds : 0)) });
    last = match.index + match[0].length;
  }
  pushText(text.slice(last));
  return out;
}

function makeSilentWav(seconds: number): Buffer {
  const rate = 44100;
  const channels = 2;
  const bytesPerFrame = channels * 2;
  const dataSize = Math.round(seconds * rate) * bytesPerFrame;
  const buf = Buffer.alloc(44 + dataSize); // zero-filled PCM16 = silence
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * bytesPerFrame, 28);
  buf.writeUInt16LE(bytesPerFrame, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

type SynthResult = Awaited<ReturnType<typeof synthesizeSpeechUncached>>;
type CachedTtsMeta = Omit<SynthResult, "audio">;

// Same text + voice + rate + pitch always maps to the same hash, so reruns
// reuse the cached audio/metadata instead of calling TTS again.
export async function synthesizeSpeechOnce(options: {
  text: string;
  voice?: string;
  rate?: string;
  pitch?: string;
  deadlineAt?: number;
}): Promise<SynthResult> {
  const text = normalizeSpokenText(options.text);
  if (!text) throw new Error("Narration text is empty.");
  // Central explicit-voice guard (routes also pre-validate for a clean
  // 400): an unknown explicit voice must never silently become another
  // voice's audio. "auto" remains the only permissive value.
  const requestedRaw = (options.voice || "auto").trim();
  if (requestedRaw !== "auto" && !isValidVoice(requestedRaw)) {
    throw new Error(`Unknown voice "${requestedRaw}". Use "auto" or a catalog voice id.`);
  }
  const pitch = options.pitch && /^[+-]?\d{1,2}Hz$/.test(options.pitch)
    ? (options.pitch.startsWith("+") || options.pitch.startsWith("-") ? options.pitch : `+${options.pitch}`)
    : "+0Hz";
  // Key on the EFFECTIVE voice, not the raw request: "auto", the resolved
  // Edge voice, and an invalid string all converge to one cache entry
  // instead of three duplicate syntheses of identical audio.
  const effVoice = effectiveVoiceFor(text, options.voice);
  const key = cacheKey({
    namespace: "tts",
    text,
    voice: effVoice,
    rate: normalizeRate(options.rate),
    pitch
  });
  const meta = await readJsonCache<CachedTtsMeta>("tts-meta", key);
  const FALLBACK_TTL_MS = 10 * 60 * 1000;
  let staleFallback: SynthResult | null = null;
  if (meta && typeof meta.voice === "string" && Number.isFinite(meta.durationSeconds) && Array.isArray(meta.captions)) {
    const isFallback = meta.engine === "google-translate" || meta.engine === "espeak-ng-local";
    const createdAt = Number((meta as any).createdAt || 0);
    // Legacy fallback entries have no createdAt: treat missing as stale
    // (they previously never expired, permanently pinning fallback audio).
    const stale = isFallback && (createdAt <= 0 || Date.now() - createdAt > FALLBACK_TTL_MS);
    const audio = await readBufferCache("tts-audio", key);
    if (audio && audio.byteLength > 0) {
      if (!stale) return { audio, ...meta };
      // Stale fallback audio: keep it as an emergency serve if the fresh
      // synthesis below fails wholesale (better degraded audio than none).
      staleFallback = { audio, ...meta };
    }
  }
  let result: SynthResult;
  try {
    result = await synthesizeSpeechUncached({ ...options, text, voice: effVoice });
  } catch (error) {
    if (staleFallback) return staleFallback;
    throw error;
  }
  // Write under BOTH the requested-effective key and the actual result
  // voice key: a substituted result (Groq voice failed -> Edge/Google
  // audio) must be findable by the next identical request instead of
  // re-synthesizing fallback audio under a second entry every time.
  const metaToCache: CachedTtsMeta = {
    voice: result.voice,
    durationSeconds: result.durationSeconds,
    captions: result.captions,
    engine: result.engine,
    mimeType: result.mimeType,
    createdAt: Date.now()
  } as CachedTtsMeta;
  const cacheKeys = [...new Set([key, cacheKey({
    namespace: "tts",
    text,
    voice: result.voice,
    rate: normalizeRate(options.rate),
    pitch
  })])];
  await Promise.all(cacheKeys.flatMap((k) => [
    writeBufferCache("tts-audio", k, result.audio),
    writeJsonCache("tts-meta", k, metaToCache)
  ]));
  return result;
}

// Public entry point: honors [pause: Xs] tags by synthesizing each text
// segment separately and merging with real inserted silence when possible
// (WAV stitch or FFmpeg MP3 silence). Without FFmpeg the pause degrades to
// a segment boundary and captions are rebuilt proportionally (no drift).
export async function synthesizeSpeech(options: {
  text: string;
  voice?: string;
  rate?: string;
  pitch?: string;
}): Promise<SynthResult> {
  const segments = parsePauseTags(options.text || "");
  if (!segments.some((s) => s.type === "pause")) return synthesizeSpeechOnce(options);
  // One global deadline across all pause segments (route cap is 300s);
  // without it each segment got a fresh budget and totals could overrun.
  const deadlineAt = Date.now() + 240_000;
  const textSegments = segments.filter((s): s is Extract<PauseSegment, { type: "text" }> => s.type === "text");
  if (!textSegments.length) throw new Error("Narration text is empty.");

  type Part =
    | { kind: "audio"; result: SynthResult }
    | { kind: "pause"; seconds: number };
  const parts: Part[] = [];
  for (const seg of segments) {
    if (seg.type === "pause") parts.push({ kind: "pause", seconds: seg.seconds });
    else parts.push({ kind: "audio", result: await synthesizeSpeechOnce({ ...options, text: seg.text, deadlineAt }) });
  }
  const firstAudio = parts.find((p): p is Extract<Part, { kind: "audio" }> => p.kind === "audio");
  if (!firstAudio) throw new Error("Narration text is empty.");
  const allWav = parts.every((p) => p.kind === "pause" || p.result.mimeType === "audio/wav");
  const allMp3 = parts.every((p) => p.kind === "pause" || p.result.mimeType === "audio/mpeg");
  const plainText = textSegments.map((s) => s.text).join(" ");

  // Mixed formats cannot be byte-stitched safely: fall back to one synth of
  // the tag-stripped text (pauses become sentence boundaries only).
  if (!allWav && !allMp3) {
    return synthesizeSpeechOnce({ ...options, text: plainText, deadlineAt });
  }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "tts-pause-"));
  try {
    const files: string[] = [];
    const insertedPause = new Map<number, boolean>();
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (part.kind === "pause") {
        if (allWav) {
          const sf = path.join(dir, `silence-${i}.wav`);
          await fs.writeFile(sf, makeSilentWav(part.seconds));
          files.push(sf);
          insertedPause.set(i, true);
        } else {
          const sf = path.join(dir, `silence-${i}.mp3`);
          try {
            await execFfmpeg(["-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", String(part.seconds), "-codec:a", "libmp3lame", "-b:a", "128k", sf]);
            files.push(sf);
            insertedPause.set(i, true);
          } catch {
            insertedPause.set(i, false);
          }
        }
        continue;
      }
      const ext = part.result.mimeType === "audio/wav" ? "wav" : "mp3";
      const f = path.join(dir, `seg-${i}.${ext}`);
      await fs.writeFile(f, part.result.audio);
      files.push(f);
    }

    const loudInserted = parts.map((p, i) => (p.kind === "pause" ? insertedPause.get(i) === true : true));
    const allPausesInserted = parts.every((p, i) => p.kind !== "pause" || loudInserted[i]);

    const merged = await normalizeAndProbeFiles(files, allWav ? "wav" : "mp3");
    const summedSeconds = parts.reduce((sum, p, i) => sum + (p.kind === "pause" ? (loudInserted[i] ? p.seconds : 0) : p.result.durationSeconds), 0);
    const durationSeconds = Number(Math.max(1.5, merged.durationSeconds ?? summedSeconds).toFixed(2));

    let captions: TtsCaptionCue[];
    if (allPausesInserted) {
      captions = [];
      let offsetMs = 0;
      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        if (part.kind === "pause") {
          offsetMs += Math.round(part.seconds * 1000);
          continue;
        }
        for (const cue of part.result.captions) {
          captions.push({ startMs: cue.startMs + offsetMs, endMs: cue.endMs + offsetMs, text: cue.text });
        }
        offsetMs += Math.round(part.result.durationSeconds * 1000);
      }
    } else {
      captions = buildCaptionsFromTimings([], plainText, durationSeconds * 1000, merged.normalized ? 80 : 0);
    }

    return {
      audio: merged.buffer,
      voice: firstAudio.result.voice,
      durationSeconds,
      captions,
      engine: firstAudio.result.engine,
      mimeType: merged.mimeType
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
