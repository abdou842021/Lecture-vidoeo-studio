# Lecture Video Studio

A browser-based educational video studio built with Next.js, React, TypeScript, Remotion and FFmpeg.

## What is implemented

- Responsive scene editor with a 16:9 preview, editable scene properties, ordering, undo/redo and local project backup.
- PDF, DOCX, PPTX and TXT text extraction. PDF extraction is page-aware; PowerPoint extraction reads selectable slide text.
- AI lecture analysis, study-document beautification, slide planning and storyboard generation.
- Free-media search integration with source and license metadata.
- Remotion + FFmpeg MP4 export through the Node server, with progress, cancellation, media uploads and downloadable output.
- A sample MP4 rendering workflow and a long-lecture segment renderer.

## AI provider configuration

All AI keys are read only on the server. Never put them in `NEXT_PUBLIC_*` variables or commit real keys.

Configure one or more of:

- `GROQ_API_KEY` — tried first by default; default model: `llama-3.3-70b-versatile`.
- `GEMINI_API_KEY` — second fallback; default model: `gemini-2.5-flash`.
- `XAI_API_KEY` — final fallback; default model: `grok-3-mini`.

Optional model overrides:

- `GROQ_MODEL`
- `GEMINI_MODEL`
- `XAI_MODEL`

Optional provider order: `AI_PROVIDER_ORDER=groq,gemini,grok`. The order may be changed to any comma-separated combination of these names. Providers without a configured key are skipped. If a provider fails, the next configured provider is tried. The response reports which provider completed the request.

Free provider plans have rate limits, model availability restrictions and changing quotas. This fallback reduces dependence on one service; it does not promise unlimited AI usage or guarantee that every provider is free forever.

## Document reading boundaries

- PDF: extracts selectable text page by page. Scanned/image-only pages are detected but OCR is not yet integrated.
- DOCX: extracts text with Mammoth. It does not reproduce the original Word page layout or all complex tables and embedded objects.
- PPTX: extracts selectable text from slide XML. Embedded images, diagrams and chart data are not visually interpreted.
- TXT: decoded as UTF-8.
- Legacy binary DOC is not supported; save it as DOCX first.
- Upload size is limited to 25 MB; extracted text is capped at 1.5 million characters.
- Extraction runs in memory; this route does not persist uploaded source documents.

## Video export boundaries

The current in-app MP4 export uses Remotion + FFmpeg on the Node server. It is not a client-side WebCodecs exporter.

Current safeguards include a single active render per process, a maximum of 120 scenes / 120 minutes, 25 MB per uploaded asset and 50 MB total media upload. The job registry is process-local. Configure `RENDER_DATA_DIR` to a persistent writable disk if completed MP4s must survive routine restarts. Active jobs cannot resume after a process restart, and multi-instance rendering requires a shared queue and shared job storage.

The Remotion composition supports animated text/shape layouts, transitions, image/video backgrounds and attached audio assets. AI narration notes are not automatically converted into speech audio. The editor provides a browser-native voice preview for scene notes where the browser supports SpeechSynthesis; this preview is not an audio file and is not included in MP4 exports. Users can attach an audio file to a scene for inclusion in the export.

## Known work still required

1. OCR for scanned PDFs and visual understanding of diagrams, charts and embedded images.
2. Automatic narration audio generation and subtitle timing connected to each scene.
3. More specialized educational visuals (scientific diagrams, charts, maps and explanatory animations) generated from structured scene data.
4. A tested client-side export path for supported browsers, with server rendering retained as a fallback.
5. Durable job storage and queue-backed rendering for reliable long exports and multiple users.
6. End-to-end tests using representative long PDF, DOCX and PPTX lectures and actual MP4 playback verification.

## Run locally

Requires Node.js 22+ and FFmpeg on PATH for video rendering.

```bash
npm install
npm run dev
```

Render a project JSON file:

```bash
npm run video:render:lecture -- ./my-lecture.json ./output/full-lecture.mp4
```

For a Render native Node service, install FFmpeg using the root-level `apt.txt`, use `npm install && npx remotion browser ensure && npm run build` as the build command, and `npm start` as the start command.
