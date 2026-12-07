# Long lecture rendering and MP4 stitching

The long-form renderer turns one exported Lecture Studio project JSON into one continuous MP4. It renders the project in bounded segments (up to five minutes of scene time per segment) to reduce peak memory pressure, then joins the segments with FFmpeg's concat demuxer without re-encoding.

## Requirements

- Node.js 22+
- FFmpeg available on PATH
- Install repository dependencies with `npm install`
- Enough disk space for temporary segments and the final MP4
- A machine or worker with Chromium-compatible dependencies for Remotion rendering

## Run

1. In the editor, choose **Save project** to export the editable project JSON.
2. Copy local media and narration files into the Remotion worker's `public` assets folder. Reference narration files as `audioSrc` paths such as `/audio/chapter-01.mp3`. The exported project's remote stock-media `assetUrl` values are rendered as scene backgrounds; for local video/image files, set `assetUrl` to a public path such as `/media/clip-01.mp4` or `/media/diagram-01.png` after copying the file. The browser editor does not yet upload or copy local assets to a worker automatically.
3. Run:

```bash
npm run video:render:lecture -- ./my-lecture.json ./output/full-lecture.mp4
```

The output is a single MP4 containing every scene in project order. The segment size is a memory-management boundary, not a limit on total lecture duration. A long lecture may create many temporary segments before the final join.

## Important behaviour and limits

- Scene durations are read from each scene's `mm:ss` value. Total duration is calculated from the complete scene list; the composition is no longer locked to the three starter scenes.
- Scene images and video clips can be rendered as visual backgrounds; scene video is muted so it does not unexpectedly compete with narration. Scene narration audio is placed inside its scene sequence and therefore follows that scene's duration. Supply properly prepared audio files with matching timing; automatic text-to-speech generation and cross-scene audio mastering are not implemented here.
- The final join uses stream copy. All segments are rendered with the same Remotion composition, codec and settings to keep them compatible.
- If a render is interrupted, temporary segments are removed and the job must be restarted. A resumable job queue, cloud storage, progress API and in-app MP4 download are not included yet.
- The current editor's JSON export contains scene metadata; locally attached media files are not embedded. Copy assets to the render worker separately.
- This command is a worker-side rendering path, not a deployed cloud worker. Do not run lengthy 1080p jobs on a low-memory web request process.
