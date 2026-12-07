# Lecture Studio

A private-workspace-oriented educational video editor prototype.

## Current status

The repository now includes a responsive scene editor and an asynchronous Remotion + FFmpeg MP4 export path:
- Scene list and scene selection
- Editable scene title, duration, and narration notes
- Add-scene workflow
- 16:9 preview canvas
- Timeline overview with video, text, and audio tracks
- PDF, DOCX, and TXT extraction with page-aware PDF text handling\n- Grok-assisted lecture analysis, learning objectives, diagram suggestions, and explanatory video script outline
- Responsive layout for desktop and mobile

**Current limitation:** Document extraction and Grok-based lecture analysis are now connected. OCR for scanned PDFs, text-to-speech, generated media, cloud storage, background rendering, and MP4 export still require separate integrations.

## Stack

- Next.js App Router
- React + TypeScript
- Lucide icons
- Custom CSS

## Run locally

```bash
npm install
npm run dev
```

## Planned architecture

1. Authenticated single-owner workspace.
2. Secure object storage for uploaded lecture files and generated assets.
3. Document extraction and structured lecture analysis.
4. Scene/script editor with editable storyboard.
5. Diagram and visual generation services.
6. Text-to-speech and caption generation.
7. Queue-backed rendering workers using FFmpeg.
8. Progress reporting, preview, and final MP4 export.

Never commit API keys, service-role credentials, or private user files to this repository.

## Document reading

The editor includes a server-side document extraction endpoint for PDF, DOCX, and TXT lecture files.

- PDF text is extracted page by page, with visual-position ordering to improve paragraph and line reconstruction.
- DOCX text is extracted with Mammoth; original tables and complex page layout are not reproduced as visual Word pages.
- Uploads are limited to 25 MB and extracted text to 1.5 million characters.
- Image-only/scanned PDFs are detected and reported; OCR is not yet connected.
- Legacy binary .doc files must be saved as .docx before upload.
- Uploaded files are processed in memory by the extraction route and are not persisted by that route.

Endpoint: `POST /api/documents/extract` using multipart form field `file`.

### Grok lecture analysis

Set `XAI_API_KEY` in the server environment (for example, Render environment variables). Optionally set `XAI_MODEL`; the default is `grok-3-mini`. The analysis endpoint processes extracted text in sequential chunks and synthesizes a lecture summary, structure, learning objectives, key concepts, diagram ideas, and an explanatory video script. The key remains server-side and must never be exposed in browser code.

Endpoint: `POST /api/documents/analyze` with JSON body `{ "text": "..." }`.


## Sample render test\n\nA three-scene Present Simple lesson is included at `examples/present-simple.project.json`. The `Render sample Present Simple lesson` GitHub Actions workflow generates an English voiceover, renders an MP4 through Remotion + FFmpeg, verifies its duration and audio/video streams, and uploads a temporary artifact. See [the test report](reports/present-simple-test-report.md) for verified results and remaining integration gaps.\n\n## Long-form MP4 export

The repository now includes a Remotion-based worker renderer for complete lecture projects. Export the editable project JSON from the editor, then run the renderer on a computer or worker with Node.js 22+, FFmpeg on PATH, and Chromium-compatible Remotion dependencies:

```bash
npm install
npm run video:render:lecture -- ./my-lecture.json ./output/full-lecture.mp4
```

The renderer creates bounded video segments and joins them into one MP4, so total lecture length is not limited to a short browser recording. See [video-engine/remotion/LONG-LECTURE-RENDERING.md](video-engine/remotion/LONG-LECTURE-RENDERING.md) for requirements and media preparation. The editor now submits MP4 render jobs to its Node server, reports progress, supports cancellation, uploads local scene media, and downloads the resulting MP4. The server runs the Remotion renderer as a child process. It permits one active render at a time, limits projects to 120 scenes / 120 minutes, and caps uploads at 25 MB per file and 50 MB total. Job metadata and completed MP4 files are written under `RENDER_DATA_DIR`. Configure it to a writable persistent disk path so completed exports and their download links can be recovered after routine process restarts. An active render cannot resume after a restart and is marked failed. The active-job lock is process-local, so this version must run as a single instance; a production-grade shared queue and multi-worker job database are still required for reliable long-running exports.


## Automatic storyboard and free media

- After extracting a lecture, use **Generate video scenes** to ask Grok for a structured storyboard. It requires the server-side `XAI_API_KEY` environment variable.
- The **Free media library** searches Wikimedia Commons without a key. Optional Pexels and Pixabay integrations can be enabled with server-side `PEXELS_API_KEY` and `PIXABAY_API_KEY` variables.
- Each selected stock asset keeps its provider, source page, author and license metadata in the scene project. Review the source license before publication.
- The automatic storyboard proposes scene structure and explanatory notes; it does not yet generate narration audio or automatically upload local files to a render worker.


## In-app MP4 rendering on Render

The editor's **Export MP4** action uses these endpoints:

- `POST /api/video/render` — validates the project, stages uploaded assets, and starts a render.
- `GET /api/video/render/:id` — reports status and progress.
- `POST /api/video/render/:id/cancel` — stops the active render process.
- `GET /api/video/render/:id/download` — streams the finished MP4.

For a Render native Node service, install FFmpeg using the root-level `apt.txt` file. Set the build command to:

```bash
npm install && npx remotion browser ensure && npm run build
```

Use `npm start` as the start command. If a persistent disk is available, mount it and set `RENDER_DATA_DIR` to its mount path. The default output location is the instance temporary directory and is not durable.

**Operational boundary:** the render process currently runs on the same Node service as the web app. Long 1080p renders can consume substantial CPU, memory and disk. Free instances may sleep or restart, and in-memory job status is not shared across instances. A separate always-on worker, durable queue, persistent job store and object storage are the next infrastructure step; these require deployment resources and credentials that are not present in this repository.
