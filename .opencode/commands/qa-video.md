---
description: Pixel-audit an existing MP4 against its plan
agent: build
subagent: true
---

Audit $ARGUMENTS (an MP4 path, with its .plan.json beside it) using the
standalone QA stage: `node video-engine/render-long-lecture.mjs <video>
--stage qa --plan <plan>`. Then read the generated .qa.json report and
summarize per-scene results: fill ratios, text-block flags, contrast
values, and any flat/empty slots. For every failing scene, extract its
mid-scene frame and state whether the defect is visible in the picture
or a detector false positive, with evidence.
