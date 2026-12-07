# Programmatic Video Engine

This folder defines the visual-production toolchain for Lecture Studio. The default path is deterministic, code-generated visuals: SVG, CSS, Canvas, charts, diagrams, and animation. External image-generation APIs are optional and are not required to create a video.

## Engine responsibilities

- **Remotion (primary composition and export):** combine scenes, typography, vector visuals, audio, subtitles, transitions, and timelines into MP4.
- **SVG / Canvas (default visual generator):** create diagrams, icons, cards, process illustrations, timelines, and infographic elements from structured data.
- **D3.js:** custom data visualizations and animated charts.
- **Mermaid:** flowcharts, sequence diagrams, mind maps, and architecture diagrams. Render Mermaid output to SVG before composing it.
- **Three.js:** optional 3D scenes and scientific models. Load it only for scenes that need 3D.
- **Manim (Python):** math, geometry, equations, and scientific demonstrations.
- **Motion Canvas (isolated Vite workspace):** an alternative specialist authoring environment for vector motion graphics and voice-over-synchronized scenes.

## Project integration

The main application is Next.js. Remotion Player is intended for an in-app preview; Remotion Renderer is a Node.js rendering dependency and should run in a dedicated Node worker/container, not in an Edge Function or a short-lived serverless request. The renderer needs a compatible Chromium installation and FFmpeg support. A production render job should be queued, report progress, write the MP4 to private object storage, and return a job/result ID to the UI.

Motion Canvas is intentionally isolated under `video-engine/motion-canvas`; its Vite plugin must not be added to the Next.js Vite/build configuration. Manim is an optional Python renderer and needs its system dependencies installed in the worker image.

## Install

From the repository root:

```bash
npm install
```

For Motion Canvas:

```bash
cd video-engine/motion-canvas
npm install
npm run dev
```

For Manim, create a Python virtual environment and install:

```bash
python -m venv .venv
# Windows PowerShell: .venv\\Scripts\\Activate.ps1
# macOS/Linux: source .venv/bin/activate
python -m pip install -r video-engine/manim/requirements.txt
```

Manim may require additional OS libraries; follow its official installation guide for the target operating system.

## Remotion commands

```bash
npm run video:studio
npm run video:render
```

The sample composition is a starter, not a complete export service. The current GitHub change adds the toolchain, starter compositions, and worker architecture notes; it does not claim that a cloud rendering worker or MP4 job queue is already deployed.

## Design rules

1. Analyze the lecture and create a storyboard before rendering.
2. Prefer native SVG/Canvas/D3/Mermaid visuals over generated raster images.
3. Use real images only when the subject genuinely requires photographic evidence; use user uploads or appropriately licensed free assets.
4. Keep every scene editable through structured data: title, narration, visual specification, duration, transition, and assets.
5. Keep text, narration, captions, and visual timing synchronized.
6. Render at 1920×1080, 30 fps by default; allow 16:9, 9:16, and 1:1 profiles.
7. Avoid importing Three.js, Mermaid, or other large libraries into the initial app bundle; load them per scene type.
8. Never claim an export succeeded until the renderer has produced and validated the output file.

## Licensing note

The listed libraries are open-source, but their licenses are not identical. Review each package's current license and Remotion's commercial-use terms before distributing or monetizing the service.
