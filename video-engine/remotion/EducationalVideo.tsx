import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig
} from "remotion";
import type { EducationalVideoProps, VideoScene } from "./types";

const font = "Inter, Arial, sans-serif";

const SceneVisual: React.FC<{ scene: VideoScene; index: number }> = ({ scene, index }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const transitionProgress = interpolate(frame, [0, Math.min(18, scene.durationInFrames / 3)], [0, 1], {
    extrapolateRight: "clamp"
  });
  const opacity = scene.transition === "fade" ? transitionProgress : 1;
  const rise = scene.transition === "slide"
    ? interpolate(frame, [0, Math.min(22, scene.durationInFrames / 2)], [44, 0], { extrapolateRight: "clamp" })
    : 0;
  const scale = scene.transition === "zoom"
    ? interpolate(frame, [0, Math.min(18, scene.durationInFrames / 3)], [1.08, 1], { extrapolateRight: "clamp" })
    : 1;
  const clipPath = scene.transition === "wipe"
    ? `inset(0 ${100 - transitionProgress * 100}% 0 0)`
    : undefined;
  const accent = scene.accent ?? "#82aaff";

  return (
    <AbsoluteFill
      style={{
        background: "linear-gradient(135deg, #0b1730 0%, #142c50 58%, #1b4167 100%)",
        color: "#f6f8fc",
        padding: "8% 9%",
        fontFamily: font,
        justifyContent: "center",
        opacity,
        transform: `scale(${scale})`,
        clipPath
      }}
    >
      {scene.mediaSrc ? scene.mediaType === "video" ? (
        <Loop durationInFrames={scene.durationInFrames}><OffthreadVideo src={scene.mediaSrc} muted style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover", opacity: 0.42 }} /></Loop>
      ) : (
        <Img src={scene.mediaSrc} style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover", opacity: 0.42 }} />
      ) : null}
      <div style={{ position: "absolute", right: "-7%", top: "-28%", width: "52%", aspectRatio: "1", borderRadius: "50%", background: accent, opacity: 0.09, filter: "blur(3px)" }} />
      <div style={{ color: accent, fontSize: 23, fontWeight: 700, letterSpacing: 5, textTransform: "uppercase" }}>
        LECTURE STUDIO · {String(index + 1).padStart(2, "0")}
      </div>
      <div style={{ transform: `translateY(${rise}px)`, marginTop: 42, maxWidth: "86%" }}>
        <h1 style={{ fontSize: 76, lineHeight: 1.08, margin: 0, fontWeight: 800 }}>{scene.title}</h1>
        {scene.subtitle ? <h2 style={{ color: "#c6d8f4", fontSize: 34, lineHeight: 1.35, fontWeight: 500, marginTop: 24 }}>{scene.subtitle}</h2> : null}
      </div>
      {scene.visualKind === "process" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 22, marginTop: 62 }}>
          {scene.bullets.map((item, i) => (
            <React.Fragment key={item}>
              <div style={{ flex: 1, minHeight: 130, border: `2px solid ${accent}88`, borderRadius: 22, background: "#ffffff0d", display: "grid", placeItems: "center", padding: 22, textAlign: "center", fontSize: 29, fontWeight: 700 }}>
                <span style={{ color: accent, fontSize: 18, display: "block" }}>{i + 1}</span>{item}
              </div>
              {i < scene.bullets.length - 1 ? <div style={{ color: accent, fontSize: 42 }}>→</div> : null}
            </React.Fragment>
          ))}
        </div>
      ) : (
        <div style={{ marginTop: 42, display: "grid", gap: 18, maxWidth: "82%" }}>
          {scene.bullets.map((item, i) => (
            <div key={item} style={{ display: "flex", alignItems: "flex-start", gap: 18, fontSize: 31, lineHeight: 1.35 }}>
              <span style={{ color: accent, fontWeight: 800 }}>{String(i + 1).padStart(2, "0")}</span>
              <span>{item}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ position: "absolute", left: "9%", right: "9%", bottom: "6%", display: "flex", justifyContent: "space-between", color: "#a9bdd8", fontSize: 17 }}>
        <span>PROGRAMMATIC VISUALS · {fps} FPS</span>
        <span>{scene.narration ? "NARRATION READY" : "VISUAL SCENE"}</span>
      </div>
    </AbsoluteFill>
  );
};

export const EducationalVideo: React.FC<EducationalVideoProps> = ({ scenes }) => {
  let cursor = 0;
  return (
    <AbsoluteFill style={{ backgroundColor: "#0b1730" }}>
      {scenes.map((scene, index) => {
        const from = cursor;
        cursor += Math.max(1, scene.durationInFrames);
        return (
          <Sequence key={scene.id} from={from} durationInFrames={Math.max(1, scene.durationInFrames)}>
            <><SceneVisual scene={scene} index={index} />{scene.audioSrc ? <Audio src={scene.audioSrc} /> : null}</>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
