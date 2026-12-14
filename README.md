# Lecture Video Studio

Sync check: Stage 7 is on `main` — exact playback resume/seek, caption styling + karaoke, layer entrance animations, WebVTT + YouTube export pack, `/api/health`, MCP scene-update tools, and unit tests (`npm test`). Lovable reconnected — verifying live sync pull with this line.

A free, browser-based Canva-style educational video studio built with Next.js, React, TypeScript, Remotion and FFmpeg.

## What is implemented

- **AI Video Director (`Prompt → Complete Video`)**: Type a command in Arabic, English, or French; Groq/Gemini/Grok plans the script and scenes, matches free stock photos/videos, synthesizes free neural voiceover, syncs scene durations, and adds timed captions.
- **Full Lecture-to-Video Pipeline**: Upload PDF, DOCX, PPTX, or TXT lectures; AI summarizes and writes a full script, builds scenes covering the lecture, attaches visuals, and generates synced voiceover.
- **Free Neural TTS & Synchronized Captions**: Pure Node.js/TypeScript Edge Neural TTS (Arabic, English, French voices) with word-level caption timing, live canvas preview, `.srt` subtitle export, and Remotion MP4 audio + subtitle rendering.
  - Microsoft Edge Neural is the default free provider and requires no API key; Arabic, Algerian Arabic, US English, and French voice choices are included. Groq Orpheus remains an explicit optional provider.
  - Narration supports selectable voice, speech rate, and pitch. Long scripts are split into sequential chunks and merged into MP3; each request is capped at 30,000 characters and long jobs depend on the host's execution timeout and FFmpeg availability.
- **Free Stock Media & AI Image Generation**: Searches Wikimedia Commons, Openverse, Pexels, Pixabay, and Unsplash with license metadata, plus optional Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`) image generation.
- **Secure AI Bridge for ChatGPT (`/api/bridge/*`)**: OpenAPI 3.1.0 schema at `/api/bridge/openapi.json` secured with `BRIDGE_API_KEY` Bearer auth so ChatGPT Custom GPT Actions can create projects, search stock media, generate voiceovers, and trigger MP4 renders inside Lecture Studio.
- **Responsive Scene Editor & MP4 Export**: 16:9 preview, drag-and-drop ordering, undo/redo, local autosave, JSON backup, and Remotion + FFmpeg MP4 export.
- **Free-first local fallbacks**: Groq/Gemini free tiers are quota-limited, so when no provider key is configured — or every configured provider fails (for example quota exhaustion) — storyboard planning, lecture analysis, beautification, slides, and study packs automatically fall back to deterministic local builders that reorganize the source sentences without inventing facts. Media search (Wikimedia/Openverse), Edge Neural TTS, and Remotion rendering already work with no keys at all. AI keys enhance quality; they are never required for the core workflow. (A prompt-only Director request still needs an AI provider or lecture text, because a local planner cannot invent curriculum content.)

## AI & Bridge configuration

All keys are read only on the server. Never put them in `NEXT_PUBLIC_*` variables.

For free reliable hosting — Vercel (free Hobby) for the studio/API/voiceover, plus your computer or a small VPS for long MP4 renders — follow [docs/deploy-vercel.md](docs/deploy-vercel.md).

- `GROK_API_KEY` / `XAI_API_KEY` — tried first for lecture analysis and segmentation (analyze chunks, storyboard/Director planning, beautify, slides, study pack), then the configured `AI_PROVIDER_ORDER` chain (`grok-4.7` by default; override with `GROK_MODEL`).
- `GROQ_API_KEY` — fallback after Grok for lecture work (`llama-3.3-70b-versatile`).
- `GEMINI_API_KEY` — final text fallback (`gemini-3.8-flash`), and the provider used for image/scanned-PDF OCR (`GEMINI_MODEL` overrides both).
- `BRIDGE_API_KEY` — secret Bearer token (16+ characters) for `/api/bridge/*` ChatGPT Custom GPT Actions.
- `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `UNSPLASH_ACCESS_KEY` — optional keys for additional stock media libraries (Wikimedia Commons and Openverse work out of the box without keys).
- `CLOUDFLARE_ACCOUNT_ID` & `CLOUDFLARE_API_TOKEN` — optional keys for Cloudflare Workers AI image generation.

## Run locally

Requires Node.js 22+ and FFmpeg on PATH for video rendering.

```bash
npm install
npm run dev
```

Render a project JSON file via CLI:

```bash
npm run video:render:lecture -- ./my-lecture.json ./output/full-lecture.mp4
```

For a Render/cloud native Node service, install FFmpeg using the root-level `apt.txt`, use `npm install && npx remotion browser ensure && npm run build` as the build command, and `npm start` as the start command.
