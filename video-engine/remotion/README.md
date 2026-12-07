# Remotion composition

This is the primary code-based video composition starter.

- `EducationalVideo.tsx` renders editable scenes from structured data.
- `types.ts` defines the shared scene contract and starter storyboard.
- `Root.tsx` registers a 1920×1080, 30 fps composition.
- `index.ts` is the Remotion entry point.

Use SVG, CSS, Canvas, Mermaid SVG output, D3-generated SVG, or Three.js-rendered frames as scene visuals. Keep heavy libraries out of the default bundle and load them only when a scene requires them.

The current composition is a working starter source, not a finished lecture-to-video pipeline. Narration playback, subtitle timing, user assets, and cloud render jobs must be connected to the editor's scene model before production use.
