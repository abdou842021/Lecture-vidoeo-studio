import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import type { TtsCaptionCue } from "@/lib/asset-store";

export type TtsVoiceOption = {
  id: string;
  label: string;
  language: "ar" | "en" | "fr";
  gender: "female" | "male";
};

export const TTS_VOICES: TtsVoiceOption[] = [
  { id: "ar-SA-ZariyahNeural", label: "العربية — زارية (أنثى)", language: "ar", gender: "female" },
  { id: "ar-SA-HamedNeural", label: "العربية — حامد (ذكر)", language: "ar", gender: "male" },
  { id: "ar-EG-SalmaNeural", label: "العربية المصرية — سلمى", language: "ar", gender: "female" },
  { id: "ar-EG-ShakirNeural", label: "العربية المصرية — شاكر", language: "ar", gender: "male" },
  { id: "ar-DZ-AminaNeural", label: "العربية الجزائرية — أمينة", language: "ar", gender: "female" },
  { id: "ar-MA-JamalNeural", label: "العربية المغربية — جمال", language: "ar", gender: "male" },
  { id: "en-US-AriaNeural", label: "English (US) — Aria", language: "en", gender: "female" },
  { id: "en-US-GuyNeural", label: "English (US) — Guy", language: "en", gender: "male" },
  { id: "en-GB-SoniaNeural", label: "English (UK) — Sonia", language: "en", gender: "female" },
  { id: "fr-FR-DeniseNeural", label: "Français — Denise", language: "fr", gender: "female" },
  { id: "fr-FR-HenriNeural", label: "Français — Henri", language: "fr", gender: "male" }
];

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const SEC_MS_GEC_VERSION = "1-130.0.2849.68";
const WIN_EPOCH_OFFSET_SEC = 11644473600;
const EDGE_HOST = "speech.platform.bing.com";
const EDGE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";
const EDGE_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";

const VOICE_RE = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9]+Neural$/;
const RATE_RE = /^[+-]?\d{1,2}%$/;

export function resolveVoice(text: string, requested?: string): string {
  if (requested && requested !== "auto" && VOICE_RE.test(requested)) {
    return requested;
  }
  if (/[\u0600-\u06FF]/.test(text)) {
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
    .slice(0, 3000);
  if (!cleaned) return "";
  return /[.!?؟؛]$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

function generateSecMsGec(): string {
  const unixSec = Math.floor(Date.now() / 1000);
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

function buildCaptionsFromTimings(timings: WordTiming[], fallbackText: string, totalMs: number, leadInMs = 120): TtsCaptionCue[] {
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
      const tooLong = currentWords.length >= 8 || joined.length >= 46 || cueEnd - cueStart >= 4500;
      const isLast = i === timings.length - 1;
      if (hitPunctuation || tooLong || isLast) {
        cues.push({ startMs: Math.round(cueStart), endMs: Math.round(cueEnd), text: joined });
        currentWords = [];
      }
    }
    if (cues.length > 0) return cues;
  }

  const sentences = fallbackText
    .split(/(?<=[.!?؟؛\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parts = sentences.length ? sentences : [fallbackText.trim()];
  const totalChars = parts.reduce((sum, item) => sum + Math.max(1, item.length), 0);
  const cues: TtsCaptionCue[] = [];
  let cursor = leadInMs;
  const usableMs = Math.max(1000, totalMs - leadInMs);
  for (const part of parts) {
    const share = Math.max(800, Math.round((Math.max(1, part.length) / totalChars) * usableMs));
    cues.push({ startMs: cursor, endMs: Math.min(totalMs, cursor + share), text: part });
    cursor += share;
  }
  if (cues.length > 0) cues[cues.length - 1].endMs = Math.max(cues[cues.length - 1].endMs, Math.round(totalMs));
  return cues;
}

function looksLikeMp3(buffer: Buffer): boolean {
  if (buffer.byteLength < 512) return false;
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) return true; // ID3
  return buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0; // MPEG frame sync
}

async function normalizeAndProbeAudio(rawBuffer: Buffer): Promise<{ buffer: Buffer; durationSeconds: number | null; normalized: boolean }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "tts-norm-"));
  const rawFile = path.join(dir, "raw.mp3");
  const cleanFile = path.join(dir, "clean.mp3");

  try {
    await fs.writeFile(rawFile, rawBuffer);

    let targetFile = rawFile;
    let normalized = false;
    try {
      await new Promise<void>((resolve, reject) => {
        execFile(
          "ffmpeg",
          [
            "-y", "-v", "error",
            "-i", rawFile,
            "-ar", "44100",
            "-ac", "2",
            "-b:a", "128k",
            "-af", "adelay=120|120,apad=pad_dur=0.25",
            cleanFile
          ],
          { timeout: 15_000 },
          (err) => (err ? reject(err) : resolve())
        );
      });
      const stat = await fs.stat(cleanFile);
      if (stat.isFile() && stat.size > 512) {
        targetFile = cleanFile;
        normalized = true;
      }
    } catch {
      // FFmpeg unavailable; use validated raw MP3.
    }

    let durationSeconds: number | null = null;
    try {
      const probeOut = await new Promise<string>((resolve, reject) => {
        execFile(
          "ffprobe",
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
      durationSeconds = null;
    }

    const finalBuffer = await fs.readFile(targetFile);
    if (!looksLikeMp3(finalBuffer)) {
      throw new Error("Synthesized audio output is not a valid MP3 stream.");
    }
    return { buffer: finalBuffer, durationSeconds, normalized };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function synthesizeViaEdgeWs(text: string, voice: string, rate: string): Promise<{ audio: Buffer; timings: WordTiming[] }> {
  const connectionId = randomUUID().replace(/-/g, "");
  const requestId = randomUUID().replace(/-/g, "");
  const secMsGec = generateSecMsGec();
  const wsPath = `/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}&ConnectionId=${connectionId}`;
  const wsKey = randomBytes(16).toString("base64");
  const lang = voice.split("-").slice(0, 2).join("-");
  const timestamp = new Date().toISOString();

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
        Pragma: "no-cache",
        "Cache-Control": "no-cache"
      }
    });

    req.on("error", (err) => finish(err));
    req.on("response", (res) => finish(new Error(`Edge TTS HTTP ${res.statusCode ?? "error"}`)));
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
        `<prosody pitch='+0Hz' rate='${rate}' volume='+0%'>${escapeXml(text)}</prosody>` +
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
            if (fin) {
              handleMessage(opcode, rawPayload);
            } else {
              fragOpcode = opcode;
              fragParts = [rawPayload];
            }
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

export async function synthesizeSpeech(options: {
  text: string;
  voice?: string;
  rate?: string;
}): Promise<{
  audio: Buffer;
  voice: string;
  durationSeconds: number;
  captions: TtsCaptionCue[];
  engine: "edge-ws";
}> {
  const text = normalizeSpokenText(options.text);
  if (!text) throw new Error("Narration text is empty.");
  const voice = resolveVoice(text, options.voice);
  const rate = normalizeRate(options.rate);

  const { audio: rawAudio, timings } = await synthesizeViaEdgeWs(text, voice, rate);
  if (!looksLikeMp3(rawAudio)) {
    throw new Error("Voice synthesis returned an empty or corrupted audio stream.");
  }

  const verified = await normalizeAndProbeAudio(rawAudio);
  const lastTimingSec = timings.length ? (timings[timings.length - 1].endMs + 370) / 1000 : 0;
  const bitrateEstimateSec = rawAudio.byteLength / 6000 + 0.37;
  const durationSeconds = Number(
    Math.max(1.5, verified.durationSeconds ?? Math.max(lastTimingSec, bitrateEstimateSec)).toFixed(2)
  );
  const captions = buildCaptionsFromTimings(timings, text, durationSeconds * 1000, verified.normalized ? 120 : 0);

  return { audio: verified.buffer, voice, durationSeconds, captions, engine: "edge-ws" };
}
