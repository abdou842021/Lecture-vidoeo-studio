# Lecture Studio

A private-workspace-oriented educational video editor prototype.

## Current status

This first commit establishes the responsive editor interface and its client-side editing interactions:
- Scene list and scene selection
- Editable scene title, duration, and narration notes
- Add-scene workflow
- 16:9 preview canvas
- Timeline overview with video, text, and audio tracks
- File picker for source material (selection only at this stage)
- Responsive layout for desktop and mobile

**Important:** This is the editor foundation, not a complete production pipeline. Source-file parsing, AI content analysis, generated diagrams, text-to-speech, cloud media storage, background rendering, and MP4 export are not connected yet. The export control is intentionally marked as a future backend integration.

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
