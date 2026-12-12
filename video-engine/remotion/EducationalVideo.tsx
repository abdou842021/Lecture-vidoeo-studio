import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig
} from "remotion";
import type { EducationalVideoProps, SceneLayout, VideoScene } from "./types";
import { GrammarLessonVisual } from "./GrammarLessonVisual";

const font = "'Noto Sans Arabic', Inter, Arial, sans-serif";

const BACKGROUNDS: Record<string, { bg: string; ink: string; subInk: string }> = {
  navy: { bg: "linear-gradient(135deg, #0b1730 0%, #142c50 58%, #1b4167 100%)", ink: "#f6f8fc", subInk: "#c6d8f4" },
  blue: { bg: "linear-gradient(135deg, #1b3b82 0%, #2d5eb8 58%, #4b83d6 100%)", ink: "#ffffff", subInk: "#dceaff" },
  light: { bg: "linear-gradient(135deg, #f6f8fc 0%, #e4ecf9 60%, #cfddf4 100%)", ink: "#1b2c47", subInk: "#3f577a" },
  dark: { bg: "linear-gradient(135deg, #161b24 0%, #232b38 60%, #0f141d 100%)", ink: "#f5f7fb", subInk: "#c2ccdc" }
};

function resolveRemotionSrc(src?: string): string | undefined {
  if (!src) return undefined;
  if (/^https?:\/\//i.test(src) || src.startsWith("data:") || src.startsWith("blob:")) return src;
  return staticFile(src.replace(/^\/+/, ""));
}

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

function fontMultiplier(scale?: VideoScene["fontScale"]): number {
  if (scale === "sm") return 0.86;
  if (scale === "lg") return 1.12;
  if (scale === "xl") return 1.24;
  return 1;
}

const MediaLayer: React.FC<{ scene: VideoScene; fit: "cover" | "contain"; kenBurnsScale: number }> = ({
  scene,
  fit,
  kenBurnsScale
}) => {
  const src = resolveRemotionSrc(scene.mediaSrc);
  if (!src) return null;
  if (scene.mediaType === "video") {
    return (
      <Loop durationInFrames={scene.durationInFrames}>
        <OffthreadVideo src={src} muted style={{ width: "100%", height: "100%", objectFit: fit }} />
      </Loop>
    );
  }
  return (
    <Img
      src={src}
      style={{
        width: "100%",
        height: "100%",
        objectFit: fit,
        transform: `scale(${kenBurnsScale})`
      }}
    />
  );
};

const DiagramBlock: React.FC<{
  scene: VideoScene;
  accent: string;
  rtl: boolean;
  portrait: boolean;
  frame: number;
  activeStep: number;
  palette: string[];
}> = ({ scene, accent, rtl, portrait, frame, activeStep, palette }) => {
  const mode = scene.diagramType ?? "flowchart";
  const items = scene.bullets.slice(0, 4);
  const nodeColor = (index: number) => palette[index % palette.length] || accent;
  const stepDelay = Math.max(8, Math.floor(scene.durationInFrames / Math.max(1, items.length + 1)));

  const itemAnim = (i: number) => {
    const start = Math.min(scene.durationInFrames - 10, i * stepDelay);
    const prog = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    return {
      opacity: prog,
      transform: `translateY(${(1 - prog) * 18}px) scale(${i === activeStep ? 1.03 : 1})`,
      boxShadow: i === activeStep ? `0 0 28px ${accent}44` : undefined
    };
  };

  if (mode === "comparison") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gridTemplateColumns: portrait ? "1fr" : "1fr 1fr", gap: 18, marginTop: 30 }}>
        {items.map((item, i) => (
          <div
            key={`${i}-${item.slice(0, 24)}`}
            style={{
              border: `2px solid ${i === activeStep ? nodeColor(i) : nodeColor(i) + "88"}`,
              borderRadius: 18,
              background: i === activeStep ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.07)",
              padding: 20,
              ...itemAnim(i)
            }}
          >
            <div style={{ color: nodeColor(i), fontSize: 18, fontWeight: 800, marginBottom: 8 }}>{i % 2 === 0 ? "A" : "B"} · {i + 1}</div>
            <div style={{ fontSize: portrait ? 24 : 26, fontWeight: 600, lineHeight: 1.35 }}>{item}</div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "timeline") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gap: 14, marginTop: 28, borderInlineStart: `4px solid ${accent}`, paddingInlineStart: 22 }}>
        {items.map((item, i) => (
          <div
            key={`${i}-${item.slice(0, 24)}`}
            style={{
              background: i === activeStep ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
              border: i === activeStep ? `1px solid ${nodeColor(i)}` : "1px solid transparent",
              borderRadius: 14,
              padding: "14px 18px",
              ...itemAnim(i)
            }}
          >
            <span style={{ color: nodeColor(i), fontWeight: 800, fontSize: 18, marginInlineEnd: 10 }}>#{i + 1}</span>
            <span style={{ fontSize: portrait ? 24 : 26, fontWeight: 600 }}>{item}</span>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "cards") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gridTemplateColumns: portrait ? "1fr" : "repeat(2, 1fr)", gap: 16, marginTop: 28 }}>
        {items.map((item, i) => (
          <div
            key={`${i}-${item.slice(0, 24)}`}
            style={{
              border: `2px solid ${i === activeStep ? nodeColor(i) : nodeColor(i) + "88"}`,
              borderRadius: 16,
              background: i === activeStep ? "rgba(22,38,72,0.75)" : "rgba(15,23,42,0.45)",
              padding: 18,
              fontSize: portrait ? 23 : 25,
              fontWeight: 600,
              ...itemAnim(i)
            }}
          >
            <div style={{ color: nodeColor(i), fontSize: 16, fontWeight: 800, marginBottom: 6 }}>KEY CARD {i + 1}</div>
            {item}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div style={{ position: "relative", zIndex: 2, display: "flex", flexDirection: portrait ? "column" : "row", alignItems: "center", gap: 16, marginTop: 34 }}>
      {items.map((item, i, arr) => (
        <React.Fragment key={`${i}-${item.slice(0, 24)}`}>
          <div
            style={{
              flex: 1,
              width: portrait ? "100%" : undefined,
              minHeight: portrait ? 86 : 118,
              border: `2px solid ${i === activeStep ? nodeColor(i) : nodeColor(i) + "88"}`,
              borderRadius: 20,
              background: i === activeStep ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
              display: "grid",
              placeItems: "center",
              padding: 16,
              textAlign: "center",
              fontSize: portrait ? 23 : 25,
              fontWeight: 700,
              ...itemAnim(i)
            }}
          >
            <span style={{ color: nodeColor(i), fontSize: 17, display: "block" }}>{i + 1}</span>
            {item}
          </div>
          {i < arr.length - 1 ? <div style={{ color: accent, fontSize: 34 }}>{portrait ? "↓" : rtl ? "←" : "→"}</div> : null}
        </React.Fragment>
      ))}
    </div>
  );
};

const VisualLayers: React.FC<{ layers?: VideoScene["layers"]; width: number }> = ({ layers, width }) => {
  if (!layers?.length) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 5, overflow: "hidden" }}>
      {[...layers].filter((layer) => layer.visible !== false).sort((a, b) => a.zIndex - b.zIndex).map((layer) => {
        const safe = (value: number, fallback: number, min: number, max: number) =>
          Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
        const align = layer.align === "start" ? "left" : layer.align === "end" ? "right" : "center";
        return (
          <div key={layer.id} style={{
            position: "absolute", left: safe(layer.x, 50, 0, 100) + "%", top: safe(layer.y, 50, 0, 100) + "%",
            width: safe(layer.width, 40, 1, 100) + "%", minHeight: safe(layer.height, 10, 1, 100) + "%",
            transform: "translate(-50%, -50%) rotate(" + safe(layer.rotation, 0, -180, 180) + "deg)",
            display: "flex", alignItems: "center", justifyContent: align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center",
            boxSizing: "border-box", padding: "0.35em 0.55em", borderRadius: layer.kind === "callout" ? 14 : 4,
            color: layer.color || "#ffffff", backgroundColor: layer.backgroundColor || "transparent",
            opacity: safe(layer.opacity, 1, 0, 1), fontSize: safe(layer.fontSize, 26, 8, 120) * width / 1280,
            lineHeight: 1.2, fontWeight: layer.kind === "callout" ? 800 : 600, textAlign: align,
            whiteSpace: "pre-wrap", overflowWrap: "anywhere", textShadow: "0 1px 4px rgba(0,0,0,.25)",
            zIndex: safe(layer.zIndex, 0, 0, 1000)
          }}>{layer.text}</div>
        );
      })}
    </AbsoluteFill>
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
  const kenBurnsScale = interpolate(frame, [0, Math.max(1, scene.durationInFrames)], [1.0, 1.07], {
    extrapolateRight: "clamp"
  });
  const clipPath = scene.transition === "wipe"
    ? `inset(0 ${100 - transitionProgress * 100}% 0 0)`
    : undefined;
  const accent = scene.theme?.accent ?? scene.accent ?? "#82aaff";

  const hasMedia = Boolean(scene.mediaSrc);
  const resolvedLayout: SceneLayout =
    scene.layout ??
    (scene.visualKind === "process" ? "diagram-visual" : scene.visualKind === "title" ? "hero-title" : hasMedia ? "split-media" : "fullscreen-cinematic");

  const themeKey = hasMedia && resolvedLayout !== "split-media" ? "navy" : (scene.background ?? "navy");
  const fallbackTheme = BACKGROUNDS[themeKey] ?? BACKGROUNDS.navy;
  const theme = scene.theme ? { bg: scene.theme.background, ink: scene.theme.foreground, subInk: scene.theme.muted } : fallbackTheme;
  const rtl = hasArabic(`${scene.title} ${scene.subtitle ?? ""} ${scene.narration ?? ""}`);
  const frameMs = (frame / fps) * 1000;
  const caption = activeCaptionText(scene, frameMs);
  const fScale = fontMultiplier(scene.fontScale);
  const overlayAlpha = Math.max(0.1, Math.min(0.85, scene.overlayOpacity ?? 0.55));
  const align = scene.textAlign ?? (resolvedLayout === "hero-title" || resolvedLayout === "quote-spotlight" ? "center" : "start");
  const mediaFit = scene.mediaFit ?? "cover";

  const bulletCount = Math.max(1, Math.min(4, scene.bullets.length));
  const activeStep = Math.min(
    bulletCount - 1,
    Math.floor((frame / Math.max(1, scene.durationInFrames)) * bulletCount)
  );

  return (
    <AbsoluteFill
      dir={rtl ? "rtl" : "ltr"}
      style={{
        background: theme.bg,
        color: theme.ink,
        padding: portrait ? "8% 7% 16%" : "6.5% 7.5% 11.5%",
        fontFamily: font,
        justifyContent: "center",
        opacity,
        transform: `scale(${scale})`,
        clipPath
      }}
    >
      {hasMedia && resolvedLayout !== "split-media" ? (
        <>
          <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
            <MediaLayer scene={scene} fit={mediaFit} kenBurnsScale={kenBurnsScale} />
          </div>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(180deg, rgba(10,18,35,${(overlayAlpha + 0.1).toFixed(2)}) 0%, rgba(10,18,35,${overlayAlpha.toFixed(2)}) 50%, rgba(10,18,35,${Math.min(0.9, overlayAlpha + 0.24).toFixed(2)}) 100%)`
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

      {resolvedLayout === "split-media" && hasMedia ? (
        <div
          style={{
            position: "relative",
            zIndex: 2,
            display: "grid",
            gridTemplateColumns: portrait ? "1fr" : "1.05fr 0.95fr",
            gap: 36,
            alignItems: "center",
            height: "100%"
          }}
        >
          <div style={{ transform: `translateY(${rise}px)`, textAlign: align === "center" ? "center" : undefined }}>
            <div style={{ color: accent, fontSize: 20, fontWeight: 700, letterSpacing: rtl ? 0 : 3 }}>
              LECTURE STUDIO · {String(index + 1).padStart(2, "0")}
            </div>
            <h1 style={{ fontSize: Math.round((portrait ? 44 : 54) * fScale), lineHeight: 1.15, margin: "18px 0 0", fontWeight: 800 }}>
              {scene.title}
            </h1>
            {scene.subtitle ? (
              <h2 style={{ color: theme.subInk, fontSize: Math.round((portrait ? 26 : 30) * fScale), lineHeight: 1.4, fontWeight: 600, marginTop: 14 }}>
                {scene.subtitle}
              </h2>
            ) : null}
            <div style={{ marginTop: 22, display: "grid", gap: 10 }}>
              {scene.bullets.slice(0, 3).map((item, i) => {
                const start = i * Math.max(8, Math.floor(scene.durationInFrames / 4));
                const itemProg = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
                const isActive = i === activeStep;
                return (
                  <div
                    key={`${i}-${item.slice(0, 24)}`}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 12,
                      fontSize: Math.round(23 * fScale),
                      lineHeight: 1.4,
                      opacity: itemProg,
                      transform: `translateY(${(1 - itemProg) * 12}px)`,
                      padding: "8px 12px",
                      borderRadius: 12,
                      background: isActive ? "rgba(255,255,255,0.12)" : "transparent",
                      borderInlineStart: `3px solid ${isActive ? accent : "transparent"}`
                    }}
                  >
                    <span style={{ color: accent, fontWeight: 800 }}>●</span>
                    <span>{item}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div
            style={{
              height: portrait ? 460 : "78%",
              borderRadius: 24,
              overflow: "hidden",
              border: `2px solid ${accent}55`,
              boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
              background: "#091326"
            }}
          >
            <MediaLayer scene={scene} fit={mediaFit} kenBurnsScale={kenBurnsScale} />
          </div>
        </div>
      ) : resolvedLayout === "quote-spotlight" ? (
        <div
          style={{
            position: "relative",
            zIndex: 2,
            margin: "0 auto",
            maxWidth: "86%",
            textAlign: "center",
            border: `2px solid ${accent}66`,
            borderRadius: 28,
            padding: "46px 52px",
            background: "rgba(12,22,42,0.74)",
            boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
            transform: `translateY(${rise}px)`
          }}
        >
          <div style={{ color: accent, fontSize: 54, fontWeight: 800, lineHeight: 0.7 }}>&ldquo;</div>
          <h1 style={{ fontSize: Math.round((portrait ? 46 : 56) * fScale), lineHeight: 1.2, margin: "16px 0", fontWeight: 800 }}>
            {scene.subtitle || scene.title}
          </h1>
          <div style={{ color: accent, fontSize: Math.round(26 * fScale), fontWeight: 700, marginTop: 18 }}>
            — {scene.title}
          </div>
        </div>
      ) : resolvedLayout === "recap-checklist" ? (
        <div style={{ position: "relative", zIndex: 2, transform: `translateY(${rise}px)` }}>
          <div style={{ color: accent, fontSize: 21, fontWeight: 700 }}>
            KEY TAKEAWAYS · {String(index + 1).padStart(2, "0")}
          </div>
          <h1 style={{ fontSize: Math.round((portrait ? 48 : 58) * fScale), lineHeight: 1.15, margin: "14px 0 24px", fontWeight: 800 }}>
            {scene.title}
          </h1>
          <div style={{ display: "grid", gap: 16, maxWidth: "88%" }}>
            {scene.bullets.slice(0, 4).map((item, i) => {
              const start = i * Math.max(8, Math.floor(scene.durationInFrames / 4));
              const itemProg = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
              const isActive = i === activeStep;
              return (
                <div
                  key={`${i}-${item.slice(0, 24)}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    background: isActive ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.08)",
                    border: `1px solid ${isActive ? accent : accent + "44"}`,
                    borderRadius: 16,
                    padding: "16px 22px",
                    fontSize: Math.round((portrait ? 24 : 28) * fScale),
                    fontWeight: 600,
                    opacity: itemProg,
                    transform: `translateY(${(1 - itemProg) * 14}px)`
                  }}
                >
                  <span style={{ width: 34, height: 34, borderRadius: "50%", background: accent, color: "#0b1730", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 18, flexShrink: 0 }}>✓</span>
                  <span>{item}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <div style={{ position: "relative", zIndex: 2, color: accent, fontSize: portrait ? 20 : 22, fontWeight: 700, letterSpacing: rtl ? 0 : 4, textAlign: align === "center" ? "center" : undefined }}>
            LECTURE STUDIO · {String(index + 1).padStart(2, "0")}
          </div>

          <div style={{ position: "relative", zIndex: 2, transform: `translateY(${rise}px)`, marginTop: 22, maxWidth: portrait || align === "center" ? "100%" : "88%", textAlign: align === "center" ? "center" : undefined }}>
            <h1 style={{ fontSize: Math.round((portrait ? 50 : 62) * fScale), lineHeight: 1.15, margin: 0, fontWeight: 800, textShadow: hasMedia ? "0 4px 20px rgba(0,0,0,0.45)" : undefined }}>
              {scene.title}
            </h1>
            {scene.subtitle ? (
              <h2 style={{ color: theme.subInk, fontSize: Math.round((portrait ? 28 : 33) * fScale), lineHeight: 1.4, fontWeight: 600, marginTop: 18 }}>
                {scene.subtitle}
              </h2>
            ) : null}
          </div>

          {scene.visualKind === "process" || resolvedLayout === "diagram-visual" ? (
            <DiagramBlock scene={scene} accent={accent} rtl={rtl} portrait={portrait} frame={frame} activeStep={activeStep} palette={scene.theme?.diagramPalette?.length ? scene.theme.diagramPalette : [accent]} />
          ) : !hasMedia ? (
            <div style={{ position: "relative", zIndex: 2, marginTop: 30, display: "grid", gap: 14, maxWidth: portrait || align === "center" ? "100%" : "84%", marginInline: align === "center" ? "auto" : undefined }}>
              {scene.bullets.slice(0, 4).map((item, i) => {
                const start = i * Math.max(8, Math.floor(scene.durationInFrames / 4));
                const itemProg = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
                return (
                  <div
                    key={`${i}-${item.slice(0, 24)}`}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: align === "center" ? "center" : undefined,
                      gap: 16,
                      fontSize: Math.round((portrait ? 24 : 27) * fScale),
                      lineHeight: 1.4,
                      opacity: itemProg,
                      transform: `translateY(${(1 - itemProg) * 12}px)`
                    }}
                  >
                    <span style={{ color: accent, fontWeight: 800 }}>{String(i + 1).padStart(2, "0")}</span>
                    <span>{item}</span>
                  </div>
                );
              })}
            </div>
          ) : null}
        </>
      )}

      {scene.grammarVisual ? <GrammarLessonVisual scene={scene} durationInFrames={scene.durationInFrames} /> : null}

      <VisualLayers layers={scene.layers} width={width} />

      {caption ? (
        <div
          dir={hasArabic(caption) ? "rtl" : "ltr"}
          style={{
            position: "absolute",
            left: "7%",
            right: "7%",
            bottom: portrait ? "9.5%" : "10%",
            zIndex: 4,
            display: "flex",
            justifyContent: "center"
          }}
        >
          <div
            style={{
              background: "rgba(9, 15, 29, 0.86)",
              color: "#ffffff",
              border: "1px solid rgba(255,255,255,0.18)",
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
          bottom: "3.8%",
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
        const audioSrc = resolveRemotionSrc(scene.audioSrc);
        return (
          <Sequence key={scene.id} from={from} durationInFrames={Math.max(1, scene.durationInFrames)}>
            <>
              <SceneVisual scene={scene} index={index} />
              {audioSrc ? <Audio src={audioSrc} /> : null}
            </>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
