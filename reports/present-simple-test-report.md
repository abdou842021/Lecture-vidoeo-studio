# Present Simple sample render — engineering test report

**Date:** 2026-12-07  
**Repository:** `abdou842021/Lecture-vidoeo-studio`  
**Successful render:** [GitHub Actions run #17](https://github.com/abdou842021/Lecture-vidoeo-studio/actions/runs/47777504521)  
**Result:** <strong>Passed</strong>

## Verified sample output

A real 42-second English lesson was rendered with the repository's Remotion composition, Edge TTS narration and FFmpeg muxing. The workflow completed every step, including final MP4 verification and artifact upload.

- Duration: **42.00 seconds**
- Frame size: **1920 × 1080** (16:9)
- Frame rate: **30 fps**
- Video codec: **H.264**
- Audio codec: **AAC**, mono
- FFprobe: both audio and video streams present
- Artifact: `present-simple-video` (about 1.52 MB)
- Artifact expiry: **2026-12-21**

[Open the render run and download its artifact](https://github.com/abdou842021/Lecture-vidoeo-studio/actions/runs/47777504521)

## Work completed in the application

- The editor's export action now calls the server-side Remotion MP4 pipeline instead of the former silent browser WebM recorder.
- Added render-job endpoints to start a render, poll status/progress, request cancellation and download the final MP4.
- Local image, video and audio files are uploaded with the render request and staged for the duration of the job.
- Approved stock-media URLs are downloaded server-side with redirect checks and file-size limits; arbitrary hosts and browser-supplied filesystem paths are rejected.
- Added format, scene ID, duration, text-size and project-size validation.
- Added fade, slide, zoom and wipe transition handling in the Remotion scene composition.
- Added selected-audio preview and local object-URL cleanup in the editor.
- Added FFprobe checks for output streams and expected duration.
- Upgraded the GitHub Actions workflow actions to Node 24-compatible releases.
- Added a dependency-audit report to CI. The successful audit reported **zero known vulnerabilities** for the dependency tree installed in that run.

## Build and test evidence

- [Build check #155](https://github.com/abdou842021/Lecture-vidoeo-studio/actions/runs/47778284973): passed on the latest media-validation commit, including `npm install`, dependency audit, `node --check` and `npm run build`.
- Earlier [Build check #147](https://github.com/abdou842021/Lecture-vidoeo-studio/actions/runs/47777659997) also passed before the final media-type hardening.
- [Sample render #17](https://github.com/abdou842021/Lecture-vidoeo-studio/actions/runs/47777504521): passed, including Remotion render, FFmpeg audio mux, FFprobe verification and artifact upload.
- The strict media-type validation and corrected upload-ID matching both passed the latest production build.

## Remaining limitations — do not mistake these for completed features

1. **Cloud deployment:** the repository changes are committed to GitHub, but no dedicated Lecture Video Studio Render service is currently present in the connected Render account. The application has not been deployed or smoke-tested on a live production URL.
2. **Worker architecture:** rendering currently runs as a child process inside the web service. It is limited to one active render per instance. Long videos can consume substantial CPU, memory and disk.
3. **Job durability:** job metadata is file-backed, but the active job registry and rate-limit state are in process memory. A restart can interrupt a render. A persistent disk helps retain completed files, but it does not make active jobs resumable or provide shared state across multiple instances.
4. **Storage and queue:** a separate worker, durable queue, shared job database and object storage are still needed for reliable long-running production use. No credentials or provisioned infrastructure for these services were available in this repository.
5. **Narration workflow:** Edge TTS was used in the automated sample workflow. The editor does not yet provide a complete per-scene AI narration workflow with voice selection, regeneration, timing alignment and stored audio assets.
6. **Captions:** synchronized SRT/VTT captions and optional burned-in subtitles are not yet implemented.
7. **Document-to-video automation:** the export engine accepts scene projects; a complete PDF/Word ingestion → content analysis → storyboard → narration → reviewed scenes → MP4 pipeline still needs to be integrated end to end.
8. **Recovery and scale:** retries, resumable renders, cross-instance locking and durable cancellation are not implemented.

## Deployment requirements

For a Render native Node service, the repository includes root-level `apt.txt` for FFmpeg. The service needs the project build command, `npm start`, a writable output directory, and preferably a persistent disk configured through `RENDER_DATA_DIR`. A free sleeping web instance is not a dependable long-running render worker. Do not treat a successful GitHub Actions sample render as proof of live Render deployment.

## Engineering conclusion

The Remotion + FFmpeg rendering engine is proven by a successful 42-second MP4 containing both video and narration. The editor is now wired to the render-job API and has passed a production build before the latest media-validation hardening. The remaining major work is the production worker/storage architecture and the full document-to-video narration/caption workflow — not the basic MP4 renderer.
