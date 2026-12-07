# Lecture Studio

A private-workspace-oriented educational video editor prototype.

## Current status

This first commit establishes the responsive editor interface and its client-side editing interactions:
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

## Free stock media search

The scene editor includes a **Free media library** entry in the left project panel. It can search:
- Wikimedia Commons without an API key (each file's own license must be checked).
- Pixabay photos and videos when `PIXABAY_API_KEY` is configured.
- Pexels photos and videos when an existing `PEXELS_API_KEY` is configured.
- Mixkit and Coverr remain manual discovery links; the app does not scrape their websites or use undocumented endpoints.

Configure optional API keys as server-side environment variables only:
```env
PIXABAY_API_KEY=your_pixabay_key
PEXELS_API_KEY=your_existing_pexels_key
```
See [video-engine/FREE-MEDIA-SOURCES.md](video-engine/FREE-MEDIA-SOURCES.md) for provider rules, caching, attribution, and current limitations. Selected media is attached to the active scene with source/license metadata. Remote preview is temporary; persistent project storage and production rendering must copy the chosen media into controlled storage before export.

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
