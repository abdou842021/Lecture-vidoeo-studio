# Deployment: free & reliable hosting (Vercel + a render host)

## Architecture decision (read this first)

There are **two different codebases** that must not be force-synced:

| | GitHub repo `abdou842021/Lecture-vidoeo-studio` | Old Lovable project |
|---|---|---|
| Framework | **Next.js 15** (`app/`, `video-engine/`) | TanStack Start + Vite (`src/routes/`) |
| History | Stage 1 → Stage 9, commit `41e7133` (Stage 8) and newer | Internal commits such as `322c6b8` (not on GitHub) |
| Role | **Source of truth** — editor, Bridge/MCP APIs, TTS, Remotion render | Older separate prototype |

Lovable's preview/build expects Vite/TanStack, so the Next.js app cannot run
there. Do **not** accept GitHub-over-Lovable sync inside Lovable (it would
replace the TanStack code with Next.js and break the preview). Instead:

1. In the old Lovable project, **download a ZIP backup** of its code first
   (so the TanStack version is preserved outside Lovable).
2. Archive/disconnect GitHub inside that Lovable project.
3. Host the GitHub Next.js app as described below.

## Part A — Vercel free (Hobby): studio, APIs, voiceover

Vercel's free Hobby plan is reliable and zero-config for Next.js. It is the
right home for everything except the final MP4 render.

### Steps

1. Sign in at <https://vercel.com> with GitHub.
2. **Add New → Project → Import** `abdou842021/Lecture-vidoeo-studio`.
   Framework preset: **Next.js** (auto-detected). Root Directory: `./`.
   Leave build settings at their defaults.
3. Add these **Environment Variables** (Production scope; never prefix
   secrets with `NEXT_PUBLIC_`):

   | Variable | Required? | Notes |
   |---|---|---|
   | `BRIDGE_API_KEY` | **Yes** | Random 32+ char Bearer secret for `/api/bridge/*` and MCP (server enforces a 16-character minimum) |
   | `GROK_API_KEY` (or `XAI_API_KEY`) | Recommended | Tried **first** for lecture analysis/planning |
   | `GROQ_API_KEY` | Recommended | Fallback AI + Groq Orpheus voices |
   | `GEMINI_API_KEY` | Recommended | Fallback AI + OCR |
   | `AI_PROVIDER_ORDER` | Optional | Default general chain `grok,groq,gemini,openrouter,local`; setting it replaces that chain for general generation (lecture analysis always tries Grok first, then this list, then the remaining providers) |
   | `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `UNSPLASH_ACCESS_KEY` | Optional | Extra stock libraries (Wikimedia/Openverse always work) |
   | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Optional | AI image generation when no stock photo matches |
   | `GROK_MODEL` (or `XAI_MODEL` alias), `GROQ_MODEL`, `GEMINI_MODEL` | Optional | Model overrides (`grok-3`, `openai/gpt-oss-120b`, `gemini-3.8-flash` by default; note the extract route's image/scanned-PDF OCR defaults to `gemini-2.5-flash` unless `GEMINI_MODEL` is set) |
   | `LOCAL_LLM_BASE_URL`, `LOCAL_LLM_MODEL` | Optional | Free local AI (Ollama/LM Studio/llama.cpp OpenAI-compatible server, e.g. `http://localhost:11434` + `llama3.1`). Only reachable when the app itself runs on the same machine/LAN as the model server — i.e. in the local/VPS render setup, not from Vercel. Tried after Grok/Groq/Gemini and OpenRouter, before the deterministic planner. No key or credits needed. |
   | `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_BASE_URL` | Optional (BYOK) | Bring-your-own-key access to OpenRouter's catalog; free variants are capped (~50 requests/day), so this is a planning fallback, not bulk production. Default model `deepseek/deepseek-chat-v3.1:free`; base URL defaults to `https://openrouter.ai/api/v1`. |

   **Persistent voice/image storage (recommended, free):** create a
   **Blob** store in Vercel (Storage → Create Database → Blob) and link it
   to this project. Vercel then injects `BLOB_READ_WRITE_TOKEN`
   automatically and generated voiceovers/images are stored there instead
   of instance-local temp files, so playback never hits cross-instance
   404s. Without it, temp storage is used and the editor regenerates a
   missing voice file on demand.

   Without any AI key the studio still works through deterministic local
   fallbacks (lecture → scenes → script → voice → captions), just without
   AI summarization/scriptwriting quality.
4. **Deploy**. Vercel sets `VERCEL` automatically — the app uses that to
   reject MP4 renders with a clear message (see below) instead of failing
   mysteriously mid-render.
5. Verify:
   - `https://<your-domain>/api/health` → `{"status":"ok", ...}`
   - `GET /api/bridge/capabilities` with `Authorization: Bearer <BRIDGE_API_KEY>`
     → confirm `groq/gemini/grok/openrouter` (and `local`, when `LOCAL_LLM_BASE_URL` is reachable from the server) are `true` for every key you set.
6. Point integrations at the new domain:
   - MCP server (local): `LECTURE_STUDIO_URL=https://<your-domain>` plus the
     same `BRIDGE_API_KEY`, then `npm run mcp`.
   - ChatGPT Custom GPT: OpenAPI URL
     `https://<your-domain>/api/bridge/openapi.json` with the Bearer key
     (the connection itself is created by the owner inside ChatGPT).

### Free-plan limits to know

- **Function duration is plan-capped** (Hobby is the tightest tier). Routes
  declare their own caps (90–120s for analysis/storyboard/planning, up to
  300s for extract/TTS), but the plan cap wins: very long lectures
  may need splitting into parts on Hobby, or a Pro plan for headroom.
- **`/tmp` is ephemeral (without a Blob store).** Voiceovers and generated
  images are cached under the OS temp dir on serverless hosts; after a
  cold start a scene may ask you to regenerate its voice. That is expected
  serverless behavior — link a Blob store (step 3) to persist them instead.
- Personal-scale bandwidth/build minutes on Hobby are normally ample.

### What works on Vercel vs. what does not

| Works on Vercel (free) | Needs a render host (Part B) |
|---|---|
| Editor, upload/extract (PDF/DOCX/PPTX/TXT/MD/CSV, image OCR + audio transcription with a Groq/Gemini key; video-file transcription needs a local FFmpeg), merge | **Final MP4 render** (Remotion + Chrome + FFmpeg, minutes of CPU) |
| Grok-first analysis, storyboard, AI Director (with keys) + local fallbacks | |
| Stock search (Wikimedia/Openverse + keyed providers) | |
| Voiceover (Groq Orpheus / Edge Neural; espeak fallback is local-only) | |
| Captions editor, SRT/VTT, YouTube pack, HTML lesson, Bridge + MCP APIs | |

Pressing **Render & Download MP4** on Vercel shows the guard error in the
export hub (with Retry) explaining exactly this — by design, not a bug.

## Part B — free full-render host (pick one)

The same codebase renders long lectures when given a real Node server with
Chrome + FFmpeg. Two free ways:

### Option 1 — your own computer (free, instant)

```powershell
git clone https://github.com/abdou842021/Lecture-vidoeo-studio.git
cd Lecture-vidoeo-studio
npm ci
Copy-Item .env.example .env.local   # fill in your keys
npm run build
npm start                            # http://localhost:3000
```

Install FFmpeg (on PATH) and Chrome. On Windows point Remotion at Chrome:

```powershell
$env:REMOTION_BROWSER_EXECUTABLE = "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

Hybrid note: projects and voice assets are stored **per instance**. For a
finished MP4, run the whole flow (create → voice → render) on the same
instance. Point MCP's `LECTURE_STUDIO_URL` at whichever instance you use.

### Option 2 — Oracle Cloud Always Free VPS (free ARM server)

An Always-Free ARM instance (when capacity is available) can run
`npm ci && npm run build && npm start` under a process manager with
FFmpeg + Chromium installed, fronted by your domain. Signup/capacity can
waitlist — treat it as the free always-on upgrade path, not an instant one.
A small Hetzner-class VPS (~€4–5/month) is the paid equivalent with no
capacity wait.

## Summary

- **Vercel (free, reliable):** studio + AI + media + voiceover, public URL
  for MCP/ChatGPT. ← start here
- **Local machine or Always-Free VPS (free):** long MP4 renders with the
  identical codebase.
- **Lovable TanStack project:** archive it after downloading its ZIP backup;
  never force-sync the two unrelated histories.
