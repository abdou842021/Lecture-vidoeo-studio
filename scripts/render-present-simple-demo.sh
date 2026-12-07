#!/usr/bin/env bash
set -euo pipefail

command -v espeak-ng >/dev/null 2>&1 || { echo "espeak-ng is required"; exit 1; }
command -v ffmpeg >/dev/null 2>&1 || { echo "ffmpeg is required"; exit 1; }

mkdir -p public/demo-audio
espeak-ng -v en-us -s 142 -w public/demo-audio/scene-01.wav "The present simple describes habits, routines, and facts. For example: I study English every day."
espeak-ng -v en-us -s 142 -w public/demo-audio/scene-02.wav "With I, you, we, and they, use the base verb. With he, she, and it, add S or E S: She studies."
espeak-ng -v en-us -s 142 -w public/demo-audio/scene-03.wav "For negatives, use do not or does not, then the base verb: He does not play. Never add S after does."
espeak-ng -v en-us -s 142 -w public/demo-audio/scene-04.wav "For questions, put do or does before the subject: Do you study? Does she work? That is the present simple."

echo "Generated four English narration tracks."
npm run video:render:lecture -- demo/present-simple.lecture.json public/demo-present-simple.mp4
ffmpeg -v error -i public/demo-present-simple.mp4 -f null -
echo "Verified MP4 decode successfully."
