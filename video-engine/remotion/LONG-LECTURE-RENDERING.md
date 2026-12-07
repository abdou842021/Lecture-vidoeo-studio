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

## Important behaviour and limits

- Scene durations are read from each scene's `mm:ss` value. Total duration is calculated from the complete scene list; the composition is no longer locked to the three starter scenes.
- Scene images and video clips can be rendered as visual backgrounds; scene video is muted so it does not unexpectedly compete with narration. Scene narration audio is placed inside its scene sequence and therefore follows that scene's duration. Supply properly prepared audio files with matching timing; automatic text-to-speech generation and cross-scene audio mastering are not implemented here.
- The final join uses stream copy. All segments are rendered with the same Remotion composition, codec and settings to keep them compatible.
- If a render is interrupted, temporary segments are removed and the job must be restarted. The in-app API now exposes progress, cancellation and MP4 download, but it does not yet provide resumable jobs.
- Local media is uploaded with the render request and staged for that render. Project JSON backups still contain metadata only, not the media bytes; reattach local files after importing a backup.
- The current in-app worker runs inside the web-service process and keeps job status in memory. A restart, sleep event or multi-instance deployment can interrupt a job or make its status unavailable. Use a dedicated always-on worker with a durable queue and object storage for production-scale lecture rendering.
