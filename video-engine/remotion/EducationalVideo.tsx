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
import { getLessonTheme } from "../../lib/lesson-themes";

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
  palette: readonly string[];
  rtl: boolean;
  portrait: boolean;
  frame: number;
  activeStep: number;
}> = ({ scene, accent, palette, rtl, portrait, frame, activeStep }) => {
  const mode = scene.diagramType ?? "flowchart";
  const itemColor = (index: number) => palette[index % palette.length] ?? accent;
  const items = scene.bullets.slice(0, 4);
  const stepDelay = Math.max(8, Math.floor(scene.durationInFrames / Math.max(1, items.length + 1)));

  const itemAnim = (i: number) => {
    const start = Math.min(scene.durationInFrames - 10, i * stepDelay);
    const prog = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    return {
      opacity: prog,
      transform: `translateY(${(1 - prog) * 18}px) scale(${i === activeStep ? 1.03 : 1})`,
      boxShadow: i === activeStep ? `0 0 28px ${itemColor(i)}44` : undefined
    };
  };

  if (scene.diagram && scene.diagram.nodes.length >= 1) {
    const nodes = scene.diagram.nodes.slice(0, 12).map((node, index, all) => ({
      ...node,
      x: node.x ?? (12 + 76 * index / Math.max(1, all.length - 1)),
      y: node.y ?? (index % 2 === 0 ? 34 : 68),
    }));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const edges = scene.diagram.edges.filter((edge) => byId.has(edge.from) && byId.has(edge.to)).slice(0, 16);
    const cueTimeMs = frame * 1000 / 30;
    const activeNode = [...(scene.cues ?? [])]
      .filter((cue) => cue.atMs <= cueTimeMs && cue.kind === "highlight-node")
      .at(-1)?.target;
    return <svg viewBox="0 0 1000 560" role="img" aria-label={scene.title} style={{ position: "relative", zIndex: 2, width: "100%", maxHeight: portrait ? 620 : 480, overflow: "visible", marginTop: 18 }}>
      <defs><marker id={`arrow-${scene.id.replace(/[^a-z0-9]/gi, "")}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0 L9 5 L0 10" fill="none" stroke="rgba(255,255,255,.8)" strokeWidth="1.5" /></marker></defs>
      {edges.map((edge, index) => {
        const from = byId.get(edge.from)!;
        const to = byId.get(edge.to)!;
        const progress = interpolate(frame, [index * 5, index * 5 + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return <g key={`${edge.from}-${edge.to}-${index}`} opacity={progress}>
          <line x1={from.x! * 10} y1={from.y! * 5.6} x2={to.x! * 10} y2={to.y! * 5.6} stroke="rgba(255,255,255,.75)" strokeWidth="4" markerEnd={`url(#arrow-${scene.id.replace(/[^a-z0-9]/gi, "")})`} />
          {edge.label && <text x={(from.x! + to.x!) * 5} y={(from.y! + to.y!) * 2.8 - 14} textAnchor="middle" fill="white" fontSize="18">{edge.label}</text>}
        </g>;
      })}
      {nodes.map((node, index) => {
        const progress = interpolate(frame, [index * 7, index * 7 + 16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const highlighted = activeNode === node.id;
        return <g key={node.id} opacity={progress} transform={`translate(${node.x! * 10} ${node.y! * 5.6}) scale(${0.85 + progress * 0.15})`}>
          <rect x="-108" y="-40" width="216" height="80" rx="18" fill={itemColor(index)} stroke={highlighted ? "#ffffff" : "transparent"} strokeWidth={highlighted ? 7 : 0} />
          <text textAnchor="middle" dominantBaseline="middle" fill="#fff" fontSize="22" fontWeight="700">{node.label.slice(0, 34)}</text>
        </g>;
      })}
    </svg>;
  }

  if (mode === "comparison") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gridTemplateColumns: portrait ? "1fr" : "1fr 1fr", gap: 18, marginTop: 30 }}>
        {items.map((item, i) => (
          <div
            key={`${i}-${item.slice(0, 24)}`}
            style={{
              border: `2px solid ${i === activeStep ? itemColor(i) : itemColor(i) + "66"}`,
              borderRadius: 18,
              background: i === activeStep ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.07)",
              padding: 20,
              ...itemAnim(i)
            }}
          >
            <div style={{ color: itemColor(i), fontSize: 18, fontWeight: 800, marginBottom: 8 }}>{i % 2 === 0 ? "A" : "B"} · {i + 1}</div>
            <div style={{ fontSize: portrait ? 24 : 26, fontWeight: 600, lineHeight: 1.35 }}>{item}</div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "timeline") {
    return (
      <div style={{ position: "relative", zIndex: 2, display: "grid", gap: 14, marginTop: 28, borderInlineStart: `4px solid ${palette[0] ?? accent}`, paddingInlineStart: 22 }}>
        {items.map((item, i) => (
          <div
            key={`${i}-${item.slice(0, 24)}`}
            style={{
              background: i === activeStep ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
              border: i === activeStep ? `1px solid ${itemColor(i)}` : "1px solid transparent",
              borderRadius: 14,
              padding: "14px 18px",
              ...itemAnim(i)
            }}
          >
            <span style={{ color: itemColor(i), fontWeight: 800, fontSize: 18, marginInlineEnd: 10 }}>#{i + 1}</span>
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
              border: `2px solid ${i === activeStep ? itemColor(i) : itemColor(i) + "55"}`,
              borderRadius: 16,
              background: i === activeStep ? "rgba(22,38,72,0.75)" : "rgba(15,23,42,0.45)",
              padding: 18,
              fontSize: portrait ? 23 : 25,
              fontWeight: 600,
              ...itemAnim(i)
            }}
          >
            <div style={{ color: itemColor(i), fontSize: 16, fontWeight: 800, marginBottom: 6 }}>KEY CARD {i + 1}</div>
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
              border: `2px solid ${i === activeStep ? itemColor(i) : itemColor(i) + "66"}`,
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
            <span style={{ color: itemColor(i), fontSize: 17, display: "block" }}>{i + 1}</span>
            {item}
          </div>
          {i < arr.length - 1 ? <div style={{ color: itemColor(i), fontSize: 34 }}>{portrait ? "↓" : rtl ? "←" : "→"}</div> : null}
        </React.Fragment>
      ))}
    </div>
  );
};

const GrammarVisualBlock: React.FC<{ scene: VideoScene; frame: number; fps: number; portrait: boolean; accent: string }> = ({ scene, frame, fps, portrait, accent }) => {
  const visual = scene.grammarVisual!;
  const elapsedMs = frame * 1000 / fps;
  const revealAnswer = visual.stage === "practice" && visual.answer && elapsedMs >= visual.answer.revealAtMs;
  const stageLabels: Record<string, string> = {
    title: "LESSON OVERVIEW", usage: "WHEN TO USE IT", formula: "BUILD THE FORMULA",
    affirmative: "AFFIRMATIVE FORM", negative: "NEGATIVE FORM", question: "QUESTION FORM",
    spelling: "SPELLING RULES", keywords: "KEY EXPRESSIONS", practice: "TRY IT YOURSELF"
  };
  const rows = scene.bullets.slice(0, 6);
  return <div style={{ position: "relative", zIndex: 3, width: "100%", display: "grid", gap: portrait ? 14 : 18, marginTop: 24 }}>
    <div style={{ color: accent, fontSize: portrait ? 17 : 20, fontWeight: 850, letterSpacing: 2 }}>{stageLabels[visual.stage] ?? "LANGUAGE LAB"}</div>
    {visual.stage === "formula" ? <div style={{ display: "grid", gridTemplateColumns: portrait ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 12 }}>
      {rows.map((row, index) => <div key={index} style={{ background: "rgba(255,255,255,.11)", border: `2px solid ${accent}88`, borderRadius: 16, padding: portrait ? 15 : 22, textAlign: "center" }}><div style={{ color: accent, fontSize: 16, fontWeight: 800 }}>{index + 1}</div><div style={{ fontSize: portrait ? 22 : 30, fontWeight: 800 }}>{row}</div><div dir="rtl" style={{ marginTop: 8, fontSize: portrait ? 17 : 21, opacity: .9 }}>{visual.translations[index] ?? ""}</div></div>)}
    </div> : <div style={{ display: "grid", gap: 12 }}>
      {rows.map((row, index) => {
        const start = index * Math.max(7, Math.floor(scene.durationInFrames / Math.max(2, rows.length + 1)));
        const progress = interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return <div key={index} style={{ opacity: progress, transform: `translateY(${(1 - progress) * 14}px)`, display: "grid", gridTemplateColumns: "36px 1fr", gap: 12, alignItems: "start", padding: portrait ? "12px 14px" : "16px 20px", borderRadius: 14, background: "rgba(255,255,255,.10)", borderInlineStart: `4px solid ${accent}` }}>
          <span style={{ color: accent, fontWeight: 900, fontSize: 20 }}>{index + 1}</span>
          <div><div style={{ fontSize: portrait ? 20 : 27, fontWeight: 700, lineHeight: 1.3 }}>{row}</div>{visual.translations[index] ? <div dir="rtl" style={{ marginTop: 6, fontSize: portrait ? 16 : 20, color: "rgba(255,255,255,.82)" }}>{visual.translations[index]}</div> : null}</div>
        </div>;
      })}
    </div>}
    {visual.stage === "practice" && visual.answer ? <div style={{ marginTop: 8, border: `2px solid ${accent}`, borderRadius: 16, padding: 18, background: "rgba(255,255,255,.10)", textAlign: "center" }}>
      {revealAnswer ? <><div style={{ color: accent, fontSize: 15, fontWeight: 850 }}>ANSWER</div><div style={{ fontSize: portrait ? 22 : 30, fontWeight: 800 }}>{visual.answer.english}</div><div dir="rtl" style={{ fontSize: portrait ? 18 : 22, marginTop: 8 }}>{visual.answer.arabic}</div></> : <div style={{ fontSize: portrait ? 19 : 24, fontWeight: 750 }}>Pause and think before revealing the answer.</div>}
    </div> : null}
  </div>;
};

const SceneVisual: React.FC<{ scene: VideoScene; index: number }> = ({ scene, index }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const portrait = height > width;
  const transitionFrames = Math.max(1, Math.min(90, scene.transitionDurationFrames ?? 18));
  const transitionProgress = interpolate(frame, [0, Math.min(transitionFrames, scene.durationInFrames / 3)], [0, 1], {
    extrapolateRight: "clamp"
  });
  const opacity = scene.transition === "fade" ? transitionProgress : 1;
  const rise = scene.transition === "slide"
    ? interpolate(frame, [0, Math.min(22, scene.durationInFrames / 2)], [44, 0], { extrapolateRight: "clamp" })
    : 0;
  const scale = scene.transition === "zoom"
    ? interpolate(frame, [0, Math.min(transitionFrames, scene.durationInFrames / 3)], [1.08, 1], { extrapolateRight: "clamp" })
    : 1;
  const motion = (scene.motionKeyframes?.length ? scene.motionKeyframes : [{ at: 0, x: 0, y: 0, scale: 1, opacity: 1 }, { at: 1, x: 0, y: 0, scale: 1.07, opacity: 1 }]).slice(0, 12).map((key) => ({ ...key, at: Math.max(0, Math.min(1, key.at)) })).sort((a, b) => a.at - b.at);
  const motionStops = motion.length > 1 ? motion : [{ ...motion[0], at: 0 }, { ...motion[0], at: 1 }];
  const motionProgress = Math.max(0, Math.min(1, frame / Math.max(1, scene.durationInFrames)));
  const motionInput = motionStops.map((key) => key.at);
  const motionX = interpolate(motionProgress, motionInput, motionStops.map((key) => key.x), { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const motionY = interpolate(motionProgress, motionInput, motionStops.map((key) => key.y), { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const motionScale = interpolate(motionProgress, motionInput, motionStops.map((key) => key.scale), { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const motionOpacity = interpolate(motionProgress, motionInput, motionStops.map((key) => key.opacity), { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const kenBurnsScale = interpolate(frame, [0, Math.max(1, scene.durationInFrames)], [1.0, 1.07], {
    extrapolateRight: "clamp"
  });
  const clipPath = scene.transition === "wipe"
    ? `inset(0 ${100 - transitionProgress * 100}% 0 0)`
    : undefined;
  const hasMedia = Boolean(scene.mediaSrc);
  const lessonTheme = scene.themeId ? getLessonTheme(scene.themeId) : undefined;
  const accent = scene.accent ?? lessonTheme?.accent ?? "#82aaff";
  const resolvedLayout: SceneLayout =
    scene.layout ??
    (scene.visualKind === "process" ? "diagram-visual" : scene.visualKind === "title" ? "hero-title" : hasMedia ? "split-media" : "fullscreen-cinematic");

  const themeKey = hasMedia && resolvedLayout !== "split-media" ? "navy" : (scene.background ?? "navy");
  const legacyTheme = BACKGROUNDS[themeKey] ?? BACKGROUNDS.navy;
  const theme = lessonTheme
    ? { bg: lessonTheme.background, ink: lessonTheme.foreground, subInk: lessonTheme.muted }
    : legacyTheme;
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
        opacity: opacity * motionOpacity,
        transform: `translate(${motionX}px, ${motionY}px) scale(${scale * motionScale})`,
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

      {scene.grammarVisual ? <GrammarVisualBlock scene={scene} frame={frame} fps={fps} portrait={portrait} accent={accent} /> : resolvedLayout === "split-media" && hasMedia ? (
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
            <DiagramBlock scene={scene} accent={accent} palette={lessonTheme?.diagramPalette ?? [accent]} rtl={rtl} portrait={portrait} frame={frame} activeStep={activeStep} />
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
              background: scene.captionTheme === "outline" ? "rgba(9,15,29,0.28)" : scene.captionTheme === "highlight" ? accent : "rgba(9, 15, 29, 0.86)",
              color: scene.captionTheme === "highlight" ? "#101827" : "#ffffff",
              border: scene.captionTheme === "outline" ? "2px solid rgba(255,255,255,0.88)" : "1px solid rgba(255,255,255,0.18)",
              borderRadius: 14,
              padding: "13px 24px",
              fontSize: portrait ? 26 : 30,
              fontWeight: 600,
              lineHeight: 1.45,
              textAlign: "center",
              maxWidth: "92%",
              boxShadow: scene.captionTheme === "outline" ? "0 3px 16px rgba(0,0,0,0.4)" : "0 10px 30px rgba(0,0,0,0.35)",
              textShadow: scene.captionTheme === "outline" ? "0 2px 5px rgba(0,0,0,0.95)" : undefined
            }}
          >
            {caption}
          </div>
        </div>
      ) : null}

      {(() => {
        const cue = [...(scene.cues ?? [])].filter((item) => item.atMs <= frame * 1000 / 30 && item.text && ["show-title", "show-bullet", "show-caption"].includes(item.kind)).at(-1);
        if (!cue?.text) return null;
        return <div dir={hasArabic(cue.text) ? "rtl" : "ltr"} style={{ position: "absolute", left: "8%", right: "8%", top: cue.kind === "show-title" ? "7%" : undefined, bottom: cue.kind === "show-title" ? undefined : "7%", zIndex: 6, textAlign: "center", padding: "12px 20px", borderRadius: 14, background: "rgba(9,15,29,.9)", color: "#fff", fontSize: portrait ? 22 : 26, fontWeight: 700 }}>{cue.text}</div>;
      })()}
      {scene.layers?.slice().sort((a, b) => a.zIndex - b.zIndex).map((layer) => (
        <div
          key={layer.id}
          dir={hasArabic(layer.text) ? "rtl" : "ltr"}
          style={{
            position: "absolute",
            left: `${layer.x}%`,
            top: `${layer.y}%`,
            width: `${layer.width}%`,
            minHeight: `${layer.height}%`,
            boxSizing: "border-box",
            display: "flex",
            alignItems: "center",
            justifyContent: layer.align === "left" ? "flex-start" : layer.align === "right" ? "flex-end" : "center",
            textAlign: layer.align,
            padding: "1.1% 1.4%",
            color: layer.color,
            background: layer.backgroundColor === "transparent" ? "transparent" : layer.backgroundColor,
            opacity: Math.max(0, Math.min(1, layer.opacity)),
            borderRadius: layer.kind === "callout" ? 18 : 8,
            fontSize: Math.max(12, Math.min(72, layer.fontSize)),
            fontWeight: layer.kind === "callout" ? 800 : 650,
            transform: `rotate(${layer.rotation}deg)`,
            zIndex: 5 + Math.max(0, Math.min(50, layer.zIndex)),
            overflowWrap: "anywhere",
            pointerEvents: "none",
            boxShadow: layer.kind === "callout" ? "0 8px 28px rgba(0,0,0,.22)" : undefined
          }}
        >
          {layer.text}
        </div>
      ))}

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

const SceneAudio: React.FC<{ src: string; scene: VideoScene }> = ({ src, scene }) => {
  const frame = useCurrentFrame();
  const volume = (currentFrame: number) => {
    const base = Math.max(0, Math.min(1.5, scene.audioVolume ?? 1));
    const fadeIn = Math.max(0, Math.min(180, scene.audioFadeInFrames ?? 0));
    const fadeOut = Math.max(0, Math.min(180, scene.audioFadeOutFrames ?? 0));
    const inGain = fadeIn ? Math.min(1, currentFrame / fadeIn) : 1;
    const outGain = fadeOut ? Math.min(1, Math.max(0, (scene.durationInFrames - currentFrame) / fadeOut)) : 1;
    return base * inGain * outGain;
  };
  return <Audio src={src} volume={volume(frame)} />;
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
              {audioSrc ? <SceneAudio src={audioSrc} scene={scene} /> : null}
            </>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
