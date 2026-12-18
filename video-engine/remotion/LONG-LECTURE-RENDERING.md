# Long lecture rendering and MP4 stitching

The long-form renderer turns one exported Lecture Studio project JSON into one continuous MP4. It renders the project in bounded segments (up to five minutes of scene time per segment) to reduce peak memory pressure, then joins the segments with FFmpeg's concat demuxer without re-encoding.

## Requirements

- Node.js 22+
- FFmpeg available on PATH
- Install repository dependencies with `npm install`
- Enough disk space for temporary segments and the final MP4
- A machine or worker with Chromium-compatible dependencies for Remotion rendering

## Run

1. The editor can now upload local scene assets as part of **Export MP4**. Image, video and audio assets are staged under a temporary public path for the render and removed when the job finishes.
2. For command-line rendering, copy local media into the worker's `public` assets folder and reference them with `assetUrl` or `audioSrc` paths.
3. Run:

```bash
npm run video:render:lecture -- ./my-lecture.json ./output/full-lecture.mp4
```

The output is a single MP4 containing every scene in project order. The segment size is a memory-management boundary, not a limit on total lecture duration. A long lecture may create many temporary segments before the final join.

## Staged, deterministic pipeline

The renderer also supports the stage-by-stage workflow from the AI lecture engine. Stages are resumable and cache-friendly; state lives in a plan file (`<project>.plan.json` by default):

```bash
# 1. Planner: resolve style presets, auto visual cues and word timings -> plan JSON
node video-engine/render-long-lecture.mjs ./my-lecture.json --stage planner

# 2. TTS: synthesize only scenes that still lack audio (through a running studio server)
node video-engine/render-long-lecture.mjs ./my-lecture.json --stage tts --server http://localhost:3000

# 3. Images: attach suitable stock media + vocabulary term images to the plan
node video-engine/render-long-lecture.mjs ./my-lecture.json --stage images --server http://localhost:3000

# 4. Compose: render the prepared plan to MP4
node video-engine/render-long-lecture.mjs ./my-lecture.json ./output/full-lecture.mp4 --stage compose
```

- `--stage planner|tts|images|compose` (alias `plan`); omit to run the whole pipeline in one go.
- `--plan <file>` overrides the plan/state file; `--out <file>` overrides the MP4 (or plan file for the planner); `--server <url>` points the `tts`/`images` stages at a studio server (`STUDIO_API_URL` also works; default `http://localhost:3000`).
- `tts` saves generated audio under `public/render-assets/<slug>/` and fills `audioSrc`, `audioDurationSec`, `captions`, `ttsVoice`.
- `images` attaches stock media to scenes without `assetUrl` and per-term pictures to `vocabulary` scenes (keeping the per-scene suitability rule: matching video for motion scenes, images otherwise).
- JSON style presets live in `config/styles/*.json` (`modern_teal`, `dark_pro`, `playful_edu`) and are mirrored in the editor style list. Set `"stylePreset": "modern_teal"` on the project to restyle backgrounds, accents, transitions, media motion and captions consistently.

### Word-anchored visual cues

Scenes can contain an optional `visualCues` array (up to 6):

```json
{ "type": "highlight", "target": "term:0", "startWord": 1, "endWord": 1 }
```

- `type`: `highlight` | `arrow` | `zoom` | `fade_in` | `underline`
- `target`: `title`, `subtitle`, `media`, `bullet:<index>`, `term:<index>`, or any on-screen phrase (matched against element text)
- `startWord` / `endWord`: 0-based indices into the scene's spoken words (`description`), resolved against real `wordTimings` when present, otherwise caption-derived timings, otherwise estimated evenly across the scene. Explicit `startMs`/`endMs` are also accepted.
- If a scene has no `visualCues`, the planner and API automatically derive 1–2 deterministic cues from spoken title/bullet/term words so every scene still gets beat-synced emphasis.

### Hash cache

TTS audio and AI-generated images are cached on disk by a SHA-256 key over normalized inputs (text + voice + rate + pitch for speech; prompt + model + size for images). Cache root is `RENDER_CACHE_DIR`, else Vercel's temp dir, else `data/cache` (git-ignored). Delete that directory to force fresh synthesis. Stock media search is not cached so suitability can be re-evaluated.

## Important behaviour and limits

- Scene durations are read from each scene's `mm:ss` value. Total duration is calculated from the complete scene list; the composition is no longer locked to the three starter scenes.
- Scene images and video clips can be rendered as visual backgrounds; scene video is muted so it does not unexpectedly compete with narration. Scene narration audio is placed inside its scene sequence and therefore follows that scene's duration. Supply properly prepared audio files with matching timing; automatic text-to-speech generation and cross-scene audio mastering are not implemented here.
- The final join uses stream copy. All segments are rendered with the same Remotion composition, codec and settings to keep them compatible.
- If a render is interrupted, temporary segments are removed and the job must be restarted. The in-app API now exposes progress, cancellation and MP4 download, but it does not yet provide resumable jobs.
- Local media is uploaded with the render request and staged for that render. Project JSON backups still contain metadata only, not the media bytes; reattach local files after importing a backup.
- The in-app worker runs inside the web-service process. Job metadata and completed MP4s are saved under `RENDER_DATA_DIR`, so a persistent disk can preserve finished exports across restarts. An active render cannot resume after a restart and is marked failed. The active-job lock is process-local; keep this service to one instance. Production-scale rendering still needs a separate always-on worker, shared queue and object storage.
