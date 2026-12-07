import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import https from "node:https";
import path from "node:path";

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const SEC_MS_GEC_VERSION = "1-130.0.2849.68";
const WIN_EPOCH_OFFSET_SEC = 11644473600;
const EDGE_HOST = "speech.platform.bing.com";
const EDGE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";
const EDGE_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";

function execCmd(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 300_000 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${cmd} failed: ${err.message}\n${stderr}`));
      else resolve(stdout);
    });
  });
}

function generateSecMsGec() {
  const winSec = Math.floor(Date.now() / 1000) + WIN_EPOCH_OFFSET_SEC;
  const rounded = winSec - (winSec % 300);
  return createHash("sha256").update(`${rounded}0000000${TRUSTED_CLIENT_TOKEN}`, "ascii").digest("hex").toUpperCase();
}

function encodeWsFrame(opcode, payload) {
  const maskKey = randomBytes(4);
  const len = payload.length;
  let headerLen = 6;
  if (len >= 126 && len <= 65535) headerLen = 8;
  else if (len > 65535) headerLen = 14;
  const frame = Buffer.allocUnsafe(headerLen + len);
  frame[0] = 0x80 | (opcode & 0x0f);
  let offset = 2;
  if (len < 126) frame[1] = 0x80 | len;
  else if (len <= 65535) { frame[1] = 0x80 | 126; frame.writeUInt16BE(len, 2); offset = 4; }
  else { frame[1] = 0x80 | 127; frame.writeUInt32BE(Math.floor(len / 0x100000000), 2); frame.writeUInt32BE(len >>> 0, 6); offset = 10; }
  maskKey.copy(frame, offset);
  offset += 4;
  for (let i = 0; i < len; i += 1) frame[offset + i] = payload[i] ^ maskKey[i & 3];
  return frame;
}

function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function synthesizeEdgeWs(text, voice) {
  const connId = randomUUID().replace(/-/g, "");
  const reqId = randomUUID().replace(/-/g, "");
  const wsPath = `/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${generateSecMsGec()}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}&ConnectionId=${connId}`;
  const lang = voice.split("-").slice(0, 2).join("-");
  const ts = new Date().toISOString();

  return new Promise((resolve, reject) => {
    let settled = false;
    const audioChunks = [];
    const timings = [];
    let buffer = Buffer.alloc(0);
    let fragOpcode = 0;
    let fragParts = [];
    let activeSocket = null;

    const timer = setTimeout(() => {
      if (!settled) { settled = true; activeSocket?.destroy(); reject(new Error("Edge TTS timed out")); }
    }, 25_000);

    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeSocket?.end();
      if (err) reject(err);
      else resolve({ audio: Buffer.concat(audioChunks), timings });
    };

    const req = https.request({
      host: EDGE_HOST, port: 443, path: wsPath, method: "GET",
      headers: {
        Upgrade: "websocket", Connection: "Upgrade",
        "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
        "Sec-WebSocket-Version": "13", Origin: EDGE_ORIGIN, "User-Agent": EDGE_UA
      }
    });
    req.on("error", finish);
    req.on("response", (res) => finish(new Error(`HTTP ${res.statusCode}`)));
    req.on("upgrade", (_res, socket, head) => {
      activeSocket = socket;
      if (head?.length) buffer = Buffer.concat([buffer, head]);
      const cfg = `X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
        JSON.stringify({ context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: "true", wordBoundaryEnabled: "true" }, outputFormat: "audio-24khz-48kbitrate-mono-mp3" } } } });
      const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/06/synthesis' xml:lang='${lang}'><voice name='${voice}'><prosody pitch='+0Hz' rate='+0%' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`;
      const msg = `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${ts}\r\nPath:ssml\r\n\r\n${ssml}`;
      socket.write(encodeWsFrame(0x1, Buffer.from(cfg, "utf8")));
      socket.write(encodeWsFrame(0x1, Buffer.from(msg, "utf8")));

      const handleMsg = (op, payload) => {
        if (op === 0x1) {
          const str = payload.toString("utf8");
          if (str.includes("Path:audio.metadata")) {
            const idx = str.indexOf("\r\n\r\n");
            if (idx >= 0) {
              try {
                const parsed = JSON.parse(str.slice(idx + 4));
                for (const m of parsed.Metadata ?? []) {
                  if (m.Type === "WordBoundary" && m.Data?.text?.Text) {
                    const startMs = (m.Data.Offset ?? 0) / 10_000;
                    const durMs = (m.Data.Duration ?? 0) / 10_000;
                    timings.push({ startMs, endMs: startMs + durMs, text: m.Data.text.Text });
                  }
                }
              } catch {}
            }
          } else if (str.includes("Path:turn.end")) {
            try { socket.write(encodeWsFrame(0x8, Buffer.alloc(0))); } catch {}
            if (audioChunks.length) finish(); else finish(new Error("Empty audio"));
          }
        } else if (op === 0x2 && payload.length >= 2) {
          const hLen = payload.readUInt16BE(0);
          if (2 + hLen <= payload.length && payload.subarray(2, 2 + hLen).toString("utf8").includes("Path:audio")) {
            audioChunks.push(payload.subarray(2 + hLen));
          }
        }
      };

      const drain = () => {
        while (buffer.length >= 2) {
          const b0 = buffer[0], b1 = buffer[1];
          const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
          let len = b1 & 0x7f, off = 2;
          if (len === 126) { if (buffer.length < 4) return; len = buffer.readUInt16BE(2); off = 4; }
          else if (len === 127) { if (buffer.length < 10) return; len = buffer.readUInt32BE(2) * 0x100000000 + buffer.readUInt32BE(6); off = 10; }
          if (masked) off += 4;
          if (buffer.length < off + len) return;
          const payload = buffer.subarray(off, off + len);
          buffer = buffer.subarray(off + len);
          if (op === 0x8) { if (audioChunks.length) finish(); else finish(new Error("Closed early")); return; }
          if (op === 0x9) { socket.write(encodeWsFrame(0xA, payload)); continue; }
          if (op === 0xA) continue;
          if (op !== 0x0) { if (fin) handleMsg(op, payload); else { fragOpcode = op; fragParts = [payload]; } }
          else { fragParts.push(payload); if (fin) { handleMsg(fragOpcode, Buffer.concat(fragParts)); fragOpcode = 0; fragParts = []; } }
        }
      };
      socket.on("data", (c) => { buffer = Buffer.concat([buffer, c]); drain(); });
      socket.on("error", finish);
      socket.on("close", () => { if (!settled) finish(audioChunks.length ? undefined : new Error("Socket closed")); });
      drain();
    });
    req.end();
  });
}

async function main() {
  console.log("1) Checking Present Continuous project JSON...");
  const project = JSON.parse(await fs.readFile("examples/present-continuous.project.json", "utf8"));
  if (!Array.isArray(project.scenes) || project.scenes.length !== 7) {
    throw new Error("Expected 7 scenes in Present Continuous acceptance lesson.");
  }

  console.log("2) Verifying free Wikimedia Commons stock media search...");
  const mediaRes = await fetch("https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=classroom+study&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|mime&format=json");
  if (!mediaRes.ok) throw new Error(`Wikimedia search returned HTTP ${mediaRes.status}`);
  const mediaJson = await mediaRes.json();
  const pages = Object.values(mediaJson.query?.pages ?? {});
  console.log(`   Wikimedia returned ${pages.length} results.`);

  console.log("3) Testing Arabic + English pure-Node Edge Neural TTS + FFmpeg normalization...");
  await fs.mkdir("public/e2e-audio", { recursive: true });
  await fs.mkdir("output", { recursive: true });

  const arTest = await synthesizeEdgeWs("مرحباً بكم في اختبار التعليق الصوتي العربي المتزامن.", "ar-SA-ZariyahNeural");
  if (arTest.audio.byteLength < 1000) throw new Error("Arabic TTS returned insufficient audio.");
  console.log(`   Arabic TTS OK (${arTest.audio.byteLength} bytes, ${arTest.timings.length} word timings).`);

  for (let i = 0; i < project.scenes.length; i += 1) {
    const scene = project.scenes[i];
    const tts = await synthesizeEdgeWs(scene.description, "en-US-AriaNeural");
    const rawPath = `output/raw-${i + 1}.mp3`;
    const cleanPath = `public/e2e-audio/scene-${i + 1}.mp3`;
    await fs.writeFile(rawPath, tts.audio);
    await execCmd("ffmpeg", ["-y", "-v", "error", "-i", rawPath, "-ar", "44100", "-ac", "2", "-b:a", "128k", "-af", "adelay=120|120,apad=pad_dur=0.25", cleanPath]);
    const probeRaw = await execCmd("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,sample_rate", "-of", "json", cleanPath]);
    const probe = JSON.parse(probeRaw);
    const dur = Number.parseFloat(probe.format?.duration ?? "0");
    if (!Number.isFinite(dur) || dur < 1.5) throw new Error(`Scene ${i + 1} audio probe failed: ${dur}s`);
    const paddedSec = Math.ceil(dur) + 1;
    scene.audioSrc = `/e2e-audio/scene-${i + 1}.mp3`;
    scene.audioDurationSec = dur;
    scene.duration = `00:${String(paddedSec).padStart(2, "0")}`;
    scene.captions = tts.timings.slice(0, 60).reduce((acc, w, idx, arr) => {
      const last = acc[acc.length - 1];
      if (!last || last.words.length >= 6 || idx === arr.length - 1) {
        if (!last || last.words.length >= 6) acc.push({ startMs: Math.round(w.startMs + 120), endMs: Math.round(w.endMs + 120), words: [w.text] });
        else { last.words.push(w.text); last.endMs = Math.round(w.endMs + 120); }
      } else {
        last.words.push(w.text);
        last.endMs = Math.round(w.endMs + 120);
      }
      return acc;
    }, []).map(c => ({ startMs: c.startMs, endMs: c.endMs, text: c.words.join(" ") }));
    console.log(`   Scene ${i + 1} (${scene.title}): ${dur.toFixed(2)}s audio synced.`);
  }

  const e2eProjectPath = "output/present-continuous-e2e.project.json";
  const e2eMp4Path = "output/present-continuous-e2e.mp4";
  await fs.writeFile(e2eProjectPath, JSON.stringify(project, null, 2), "utf8");

  console.log("4) Rendering full 7-scene Present Continuous MP4 with Remotion + FFmpeg...");
  await execCmd("node", ["video-engine/render-long-lecture.mjs", e2eProjectPath, e2eMp4Path]);

  const finalProbe = JSON.parse(await execCmd("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,sample_rate,channels", "-of", "json", e2eMp4Path]));
  const streams = new Set((finalProbe.streams ?? []).map(s => s.codec_type));
  const finalDur = Number.parseFloat(finalProbe.format?.duration ?? "0");
  const stat = await fs.stat(e2eMp4Path);
  if (!streams.has("video") || !streams.has("audio") || finalDur < 40 || stat.size < 200_000) {
    throw new Error(`Final MP4 verification failed: duration=${finalDur}s size=${stat.size} streams=${[...streams].join(",")}`);
  }
  console.log(`✅ E2E VERIFICATION PASSED: ${e2eMp4Path} (${finalDur.toFixed(2)}s, ${(stat.size / 1024 / 1024).toFixed(2)} MB, streams=${[...streams].join("+")})`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
