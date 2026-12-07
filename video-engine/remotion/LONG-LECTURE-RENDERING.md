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
2. Copy any local media and narration files into the Remotion worker's public assets folder, then reference narration files in each scene as `audioSrc` paths such as `/audio/chapter-01.mp3`. The browser editor does not yet upload or copy those assets to a worker automatically.
3. Run:

```bash
npm run video:render:lecture -- ./my-lecture.json ./output/full-lecture.mp4
```

The output is a single MP4 containing every scene in project order. The segment size is a memory-management boundary, not a limit on total lecture duration. A long lecture may create many temporary segments before the final join.

## Important behaviour and limits

- Scene durations are read from each scene's `mm:ss` value. Total duration is calculated from the complete scene list; the composition is no longer locked to the three starter scenes.
- Scene narration audio is placed inside its scene sequence and therefore follows that scene's duration. Supply properly prepared audio files with matching timing; automatic text-to-speech generation and cross-scene audio mastering are not implemented here.
- The final join uses stream copy. All segments are rendered with the same Remotion composition, codec and settings to keep them compatible.
- If a render is interrupted, temporary segments are removed and the job must be restarted. A resumable job queue, cloud storage, progress API and in-app MP4 download are not included yet.
- The current editor's JSON export contains scene metadata; locally attached media files are not embedded. Copy assets to the render worker separately.
- This command is a worker-side rendering path, not a deployed cloud worker. Do not run lengthy 1080p jobs on a low-memory web request process.
