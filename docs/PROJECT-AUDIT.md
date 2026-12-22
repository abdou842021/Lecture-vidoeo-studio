# Project audit — input / processing / output gaps

Audited 2026-12-22 against the actual routes in `app/api/**`, the staged
CLI (`video-engine/render-long-lecture.mjs`), the director/TTS/media
libraries, and the editor. Status key: ✅ present · 🟡 partial · ❌ missing.

## 1. Input methods (طرق الإدخال)

| Input | Status | Notes |
| --- | --- | --- |
| PDF (text layer) | ✅ | pdfjs extraction with reading-order lines |
| Scanned PDF / images (OCR) | 🟡 | Gemini OCR when `GEMINI_API_KEY` set; otherwise explicit warning |
| DOCX | ✅ | mammoth raw text |
| PPTX | ✅ | hand-written ZIP reader; image-only slides warned, not OCR'd |
| XLSX | ✅ (new) | worksheets + shared strings via the same ZIP reader; cached formula values only |
| TXT / MD / CSV | ✅ | decoded as UTF-8 text |
| Audio → transcript | 🟡 | Groq Whisper word timings, else Gemini; needs a key on the host |
| Video → transcript | 🟡 | ffmpeg audio extraction (local/VPS only), then Whisper |
| Prompt / pasted lecture text | ✅ | director + local deterministic fallback |
| Editor uploads (image/video/music/audio per scene) | ✅ | validated types/sizes in the render route |
| Bridge/MCP programmatic creation | ✅ | projects, batch, ephemeral render payloads |
| EPUB | ❌ | deferred — needs an EPUB parser; convert to PDF/DOCX meanwhile |
| Web page / URL import | ❌ | deferred — needs an SSRF-safe fetcher (block private ranges, size/time caps) |
| SRT/VTT subtitle files | ❌ | deferred — timed-text import into captions is a small follow-up |
| Legacy .doc | ❌ (by design) | clear 415 guidance to resave as .docx |
| YouTube URL | ❌ | needs a transcript extractor service; not attempted |

## 2. Processing (المعالجة)

| Capability | Status | Notes |
| --- | --- | --- |
| Lecture analysis (chunked) | ✅ | provider chain with route deadlines + local fallback |
| Beautify lecture | ✅ upgraded | Markdown rewrite (AI or local) **plus a styled standalone HTML export** with charts (see §4) |
| Slides from lecture | ✅ | JSON slides → editor scenes or HTML deck export |
| Study pack | ✅ | summary/key points/outline/glossary/flashcards/quiz/mermaid |
| AI Director scenes | ✅ | teacher-style narration, two-host dialogue mode, word-anchored cues |
| Local deterministic storyboard | ✅ | works with no keys; coverage reporting |
| TTS (multi-engine) | 🟡 | Edge/Groq neural when reachable/configured; Google/espeak fallback otherwise; pause tags, effective-voice cache, content-addressed asset store |
| Captions | ✅ | word-timed karaoke (Whisper or TTS timings), pill/big/TikTok styles |
| Media matching | ✅ | token-semantic gate + optional embeddings rerank + Wikimedia URL-filename evidence |
| Smart crop | ✅ | manual focal fields + automatic saliency focal point in the director |
| Strict QA gates | ✅ | plan gate (semantic/reachability/aspect) + per-scene pixel audit (fill/text-over-picture/contrast/flatness) |
| Scene detection / silence trim | ✅ utilities | standalone CLIs; wiring silence-trim into the TTS stage is a follow-up |
| Vision-based image verification | ❌ | deferred — needs a vision model key; deterministic gates cover today's checks |
| Face-tracked auto-reframe | ❌ | deferred — needs face detection; saliency focal point is the free approximation |
| Voice cloning / avatars / text-to-video gen | ❌ | deferred — need GPU engines or paid keys |
| Beat-sync cuts to music | ❌ | deferred — needs music onset/BPM analysis |

## 3. Output & export (الإخراج والتصدير)

| Output | Status | Notes |
| --- | --- | --- |
| MP4 (editor / Bridge / CLI) | ✅ | streaming Range downloads, project-named files; CLI compose is strict by default |
| SRT / VTT subtitles | ✅ | from TTS captions or word timings |
| Project JSON export/import | ✅ | full-fidelity backup in the editor |
| Beautified lecture as styled HTML | ✅ (new) | colorful standalone page: styled headings, callouts, tables + CSS bar charts, dark code/Mermaid source blocks, RTL-aware, print-friendly |
| Slides as HTML / print-to-PDF | ✅ | deck export + browser print |
| Publish pack metadata | ✅ | title/description/chapters/hashtags/thumbnail text in Bridge responses |
| Study pack / outlines / analysis JSON | ✅ | structured outputs for downstream tools |
| Native PDF export of beautified doc | 🟡 | browser print covers it today; a server-side PDF renderer is deferred |
| PPTX export of slides | ❌ | deferred — no presentation writer in the stack |
| Direct platform publishing (TikTok/YouTube/IG) | ❌ | deferred — needs per-platform OAuth; publish pack supplies the metadata half |
| Vertical shorts auto-reframe export | 🟡 | portrait plans render natively; automatic highlight+reframe pipeline deferred |

## 4. This round's additions

- **Beautify → beautiful HTML**: `lib/beautify-html.ts` converts the
  beautified Markdown into a self-contained styled document (colorful
  section headings, callout blockquotes, striped tables with automatic
  CSS bar charts for numeric columns, dark code blocks, sanitized links,
  RTL detection). Both beautify responses (AI and local fallback) now
  include `html`; the Lecture Beautifier workspace offers a one-click
  download of the styled page.
- **XLSX input**: `lib/xlsx-text.ts` parses shared strings + worksheet
  rows (shared/inline/numeric cells, sparse columns preserved) on top of
  the existing hand-written ZIP reader. Verified live end-to-end through
  the extract API.
- Tests: 97/97 passing (beautify-html and xlsx-text suites included),
  TypeScript clean, production build green.
