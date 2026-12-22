---
description: Render a lecture plan to MP4 with strict QA gates
agent: build
---

Render $ARGUMENTS with the strict CLI pipeline (the argument is the plan
or project path; derive the output MP4 path beside it). Run the compose
stage with the dev server URL http://localhost:3212, then verify: the
plan-gate PASS line, the Verified MP4 line (duration + streams), and the
pixel QA PASS line. If QA fails, read the report, name the failing scene
ids and issues, extract those scenes' frames, and explain whether each
failure is a real defect or a detector false positive before proposing
any fix. Never claim success without the QA PASS evidence.
