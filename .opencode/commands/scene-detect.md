---
description: Detect scene cuts in a source video for clip mapping
agent: build
---

Run the scene detector on $ARGUMENTS (a source video path):
`node video-engine/scene-detect.mjs <video> --threshold 0.35 --out <segments.json>`.
Report the detected cuts and segments, then propose how each segment maps
to narration scenes using mediaStartSec/mediaEndSec trim fields. Note
which boundaries were missed at this threshold and what threshold change
you recommend, based on the actual output — do not invent timestamps.
