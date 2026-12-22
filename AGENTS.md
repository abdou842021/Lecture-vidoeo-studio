# Lecture Video Studio — project rules for agents

Next.js + Remotion app that turns lectures/documents into narrated,
captioned, animated educational videos (MP4 export), with AI Director,
Bridge REST API, MCP servers (HTTP `/api/mcp` + stdio `mcp-server/`), and
strict media QA gates. Dev server: `npm run dev -- -p 3212`.

## Non-negotiable QA rules

- `compose`/`all` CLI stages are strict by default: a plan whose media
  does not semantically match its scenes, is unreachable, has unknown
  dimensions in split-media, or would render an empty slot **fails before
  render**; after render every scene is pixel-audited (slot fill, no text
  covering the picture, no flat/empty slot, title contrast).
- Never claim success without evidence: test output, build exit code,
  QA PASS line, ffprobe streams/duration, and visually extracted frames.
- Media suitability per scene: fitting stock first, then generated visual,
  unfitting stock last. Picture slots must never render empty and text
  must never cover the picture.
- Never truncate narration sentences; keep existing API contracts and
  features. Secrets only via environment variables — never commit keys.

## Pipeline

Staged CLI (`video-engine/render-long-lecture.mjs`):
`planner → tts → images → compose`, plus standalone `--stage qa`.
Plans live beside their source project as `<name>.plan.json`; generated
videos/reports go to `output/` (gitignored). Utilities:
`video-engine/scene-detect.mjs` (source scene cuts) and
`video-engine/silence-trim.mjs` (silence ranges / rough cuts).

## Verify before pushing

```powershell
npm test
npx tsc --noEmit --pretty false
npm run build   # stop the dev server first — it shares .next
```

Commit and push only after verification passes. This project's own MCP
server is registered for OpenCode in `opencode.json`; custom agents and
commands live in `.opencode/agents/` and `.opencode/commands/`.
