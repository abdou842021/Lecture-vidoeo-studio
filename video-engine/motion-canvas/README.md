# Motion Canvas workspace

This is an isolated Vite project so Motion Canvas tooling does not interfere with the Next.js application build.

```bash
npm install
npm run dev
```

The video exporter uses the Motion Canvas FFmpeg package. Configure the exporter in the Motion Canvas editor when rendering. The sample scene demonstrates vector-based educational motion graphics.

The Motion Canvas packages are pinned to the latest stable 3.17.2 line surfaced by the package registry at setup time; do not mix package versions. This isolated workspace is optional and does not replace Remotion as the main composition/export path.
