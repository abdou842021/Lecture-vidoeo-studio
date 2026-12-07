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

const font = "'Noto Sans Arabic', Inter, Arial, sans-serif";

const BACKGROUNDS: Record<string, { bg: string; ink: string; subInk: string }> = {
  navy: { bg: "linear-gradient(135deg, #0b1730 0%, #142c50 58%, #1b4167 100%)", ink: "#f6f8fc", subInk: "#c6d8f4" },
  blue: { bg: "linear-gradient(135deg, #1b3b82 0%, #2d5eb8 58%, #4b83d6 100%)", ink: "#ffffff", subInk: "#dceaff" },
  light: { bg: "linear-gradient(135deg, #f6f8fc 0%, #e4ecf9 60%, #cfddf4 100%)", ink: "#1b2c47", subInk: "#3f577a" },
  dark: { bg: "linear-gradient(135deg, #161b24 0%, #232b38 60%, #0f141d 100%)", ink: "#f5f7fb", subInk: "#c2ccdc" }
};

function hasArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function activeCaptionText(scene: VideoScene, frameMs: number): string {
  if (scene.showCaptions === false) return "";
  if (scene.captions && scene.captions.length > 0) {
    const match = scene.captions.find((cue) => frameMs >= cue.startMs && frameMs <= cue.endMs + 250);
    if (match?.text) return match.text;
  }
  return "";
}

const DiagramBlock: React.FC<{ scene: VideoScene; accent: string; rtl: boolean; portrait: boolean }> = ({
  scene,
  accent,
  rtl,
  portrait
}) => {
  const mode = scene.diagramType ?? "flowchart";
  const items = scene.bullets.slice(0, 4);

  if (mode === "comparison") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gridTemplateColumns: portrait ? "1fr" : "1fr 1fr", gap: 18, marginTop: 34 }}>
        {items.map((item, i) => (
          <div key={`${i}-${item.slice(0, 24)}`} style={{ border: `2px solid ${accent}88`, borderRadius: 18, background: "rgba(255,255,255,0.08)", padding: 20 }}>
            <div style={{ color: accent, fontSize: 18, fontWeight: 800, marginBottom: 8 }}>{i % 2 === 0 ? "A" : "B"} · {i + 1}</div>
            <div style={{ fontSize: portrait ? 24 : 26, fontWeight: 600, lineHeight: 1.35 }}>{item}</div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "timeline") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gap: 14, marginTop: 30, borderInlineStart: `4px solid ${accent}`, paddingInlineStart: 22 }}>
        {items.map((item, i) => (
          <div key={`${i}-${item.slice(0, 24)}`} style={{ background: "rgba(255,255,255,0.08)", borderRadius: 14, padding: "14px 18px" }}>
            <span style={{ color: accent, fontWeight: 800, fontSize: 18, marginInlineEnd: 10 }}>#{i + 1}</span>
            <span style={{ fontSize: portrait ? 24 : 26, fontWeight: 600 }}>{item}</span>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "cards") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gridTemplateColumns: portrait ? "1fr" : "repeat(2, 1fr)", gap: 16, marginTop: 32 }}>
        {items.map((item, i) => (
          <div key={`${i}-${item.slice(0, 24)}`} style={{ border: `1px solid ${accent}66`, borderRadius: 16, background: "rgba(15,23,42,0.45)", padding: 18, fontSize: portrait ? 23 : 25, fontWeight: 600 }}>
            <div style={{ color: accent, fontSize: 16, fontWeight: 800, marginBottom: 6 }}>KEY CARD {i + 1}</div>
            {item}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div style={{ position: "relative", zIndex: 2, display: "flex", flexDirection: portrait ? "column" : "row", alignItems: "center", gap: 16, marginTop: 38 }}>
      {items.map((item, i, arr) => (
        <React.Fragment key={`${i}-${item.slice(0, 24)}`}>
          <div
            style={{
              flex: 1,
              width: portrait ? "100%" : undefined,
              minHeight: portrait ? 88 : 120,
              border: `2px solid ${accent}88`,
              borderRadius: 20,
              background: "rgba(255,255,255,0.08)",
              display: "grid",
              placeItems: "center",
              padding: 16,
              textAlign: "center",
              fontSize: portrait ? 23 : 25,
              fontWeight: 700
            }}
          >
            <span style={{ color: accent, fontSize: 17, display: "block" }}>{i + 1}</span>
            {item}
          </div>
          {i < arr.length - 1 ? <div style={{ color: accent, fontSize: 34 }}>{portrait ? "↓" : rtl ? "←" : "→"}</div> : null}
        </React.Fragment>
      ))}
    </div>
  );
};

const SceneVisual: React.FC<{ scene: VideoScene; index: number }> = ({ scene, index }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const portrait = height > width;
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

  const hasMedia = Boolean(scene.mediaSrc);
  const themeKey = hasMedia ? "navy" : (scene.background ?? "navy");
  const theme = BACKGROUNDS[themeKey] ?? BACKGROUNDS.navy;
  const rtl = hasArabic(`${scene.title} ${scene.subtitle ?? ""} ${scene.narration ?? ""}`);
  const frameMs = (frame / fps) * 1000;
  const caption = activeCaptionText(scene, frameMs);

  return (
    <AbsoluteFill
      dir={rtl ? "rtl" : "ltr"}
      style={{
        background: theme.bg,
        color: theme.ink,
        padding: portrait ? "8% 7% 16%" : "7% 8% 12%",
        fontFamily: font,
        justifyContent: "center",
        opacity,
        transform: `scale(${scale})`,
        clipPath
      }}
    >
      {scene.mediaSrc ? (
        <>
          {scene.mediaType === "video" ? (
            <Loop durationInFrames={scene.durationInFrames}>
              <OffthreadVideo
                src={scene.mediaSrc}
                muted
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.72 }}
              />
            </Loop>
          ) : (
            <Img
              src={scene.mediaSrc}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.72 }}
            />
          )}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(180deg, rgba(10,18,35,0.62) 0%, rgba(10,18,35,0.48) 50%, rgba(10,18,35,0.82) 100%)"
            }}
          />
        </>
      ) : null}

      <div
        style={{
          position: "absolute",
          right: "-7%",
          top: "-28%",
          width: "52%",
          aspectRatio: "1",
          borderRadius: "50%",
          background: accent,
          opacity: hasMedia ? 0.05 : 0.1,
          filter: "blur(3px)"
        }}
      />

      <div style={{ position: "relative", zIndex: 2, color: accent, fontSize: portrait ? 20 : 22, fontWeight: 700, letterSpacing: rtl ? 0 : 4 }}>
        LECTURE STUDIO · {String(index + 1).padStart(2, "0")}
      </div>

      <div style={{ position: "relative", zIndex: 2, transform: `translateY(${rise}px)`, marginTop: 24, maxWidth: portrait ? "100%" : "88%" }}>
        <h1 style={{ fontSize: portrait ? 52 : 64, lineHeight: 1.15, margin: 0, fontWeight: 800, textShadow: hasMedia ? "0 4px 20px rgba(0,0,0,0.45)" : undefined }}>
          {scene.title}
        </h1>
        {scene.subtitle ? (
          <h2 style={{ color: theme.subInk, fontSize: portrait ? 30 : 34, lineHeight: 1.4, fontWeight: 600, marginTop: 18 }}>
            {scene.subtitle}
          </h2>
        ) : null}
      </div>

      {scene.visualKind === "process" ? (
        <DiagramBlock scene={scene} accent={accent} rtl={rtl} portrait={portrait} />
      ) : !hasMedia ? (
        <div style={{ position: "relative", zIndex: 2, marginTop: 32, display: "grid", gap: 14, maxWidth: portrait ? "100%" : "84%" }}>
          {scene.bullets.slice(0, 4).map((item, i) => (
            <div key={`${i}-${item.slice(0, 24)}`} style={{ display: "flex", alignItems: "flex-start", gap: 16, fontSize: portrait ? 25 : 28, lineHeight: 1.4 }}>
              <span style={{ color: accent, fontWeight: 800 }}>{String(i + 1).padStart(2, "0")}</span>
              <span>{item}</span>
            </div>
          ))}
        </div>
      ) : null}

      {caption ? (
        <div
          dir={hasArabic(caption) ? "rtl" : "ltr"}
          style={{
            position: "absolute",
            left: "7%",
            right: "7%",
            bottom: portrait ? "10%" : "10.5%",
            zIndex: 4,
            display: "flex",
            justifyContent: "center"
          }}
        >
          <div
            style={{
              background: "rgba(9, 15, 29, 0.84)",
              color: "#ffffff",
              border: "1px solid rgba(255,255,255,0.16)",
              borderRadius: 14,
              padding: "13px 24px",
              fontSize: portrait ? 26 : 30,
              fontWeight: 600,
              lineHeight: 1.45,
              textAlign: "center",
              maxWidth: "92%",
              boxShadow: "0 10px 30px rgba(0,0,0,0.35)"
            }}
          >
            {caption}
          </div>
        </div>
      ) : null}

      <div
        style={{
          position: "absolute",
          left: "7%",
          right: "7%",
          bottom: "4%",
          zIndex: 3,
          display: "flex",
          justifyContent: "space-between",
          color: theme.subInk,
          opacity: 0.78,
          fontSize: 16
        }}
      >
        <span>LECTURE VIDEO STUDIO · {fps} FPS</span>
        <span>{scene.audioSrc ? "VOICE SYNCED" : scene.narration ? "NARRATION READY" : "VISUAL SCENE"}</span>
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
            <>
              <SceneVisual scene={scene} index={index} />
              {scene.audioSrc ? <Audio src={scene.audioSrc} /> : null}
            </>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
