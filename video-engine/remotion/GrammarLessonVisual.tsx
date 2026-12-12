import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { VideoScene } from "./types";

const arabic = (value: string) => /[\\u0600-\\u06FF]/.test(value);

function Reader({ negative, frame, accent, ink }: { negative: boolean; frame: number; accent: string; ink: string }) {
  return (
    <svg viewBox="0 0 300 300" style={{ width: "100%", height: "100%" }} aria-label="Illustration of a learner reading">
      <path d="M35 265 H265" stroke={ink} opacity=".25" strokeWidth="4" />
      <circle cx="150" cy="74" r="43" fill="#d8a77f" />
      <path d="M108 67 Q112 12 175 32 L197 79 Q158 54 108 67" fill={ink} />
      <path d="M100 132 Q150 105 200 132 L230 260 H70 Z" fill={accent} />
      <g transform={`rotate(${negative ? 0 : Math.sin(frame / 18) * 2} 150 200)`}>
        <path d="M52 170 Q100 145 150 178 Q200 145 248 170 V244 Q200 224 150 252 Q100 224 52 244 Z" fill="#fff" stroke={ink} strokeWidth="4" />
        <path d="M150 178 V252 M72 190 L130 199 M72 211 L130 220 M170 199 L228 190 M170 220 L228 211" stroke="#8290a5" strokeWidth="3" fill="none" />
      </g>
      {negative ? <path d="M55 155 L245 255" stroke="#d94b55" strokeWidth="12" strokeLinecap="round" /> : null}
    </svg>
  );
}

export const GrammarLessonVisual: React.FC<{ scene: VideoScene; durationInFrames: number }> = ({ scene, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const visual = scene.grammarVisual;
  if (!visual) return null;
  const portrait = height > width;
  const theme = scene.theme ?? { background: "#f7f9ff", surface: "#fff", foreground: "#18243a", muted: "#4969b2", accent: "#3159c9", rule: "#d7dfef" };
  const enter = spring({ frame, fps, config: { damping: 24, stiffness: 110 } });
  const fade = interpolate(frame, [Math.max(0, durationInFrames - 10), durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const isExample = ["affirmative", "negative", "question"].includes(visual.stage);
  const answerAt = (visual.answer?.revealAtMs ?? 0) * fps / 1000;
  const answerVisible = Boolean(visual.answer && frame >= answerAt);
  const baseFont = portrait ? 22 : 30;
  const panel: React.CSSProperties = { background: theme.surface, border: `1px solid ${theme.rule}`, borderRadius: 18, padding: portrait ? "15px 18px" : "22px 28px", boxShadow: "0 12px 35px rgba(20,35,60,.10)" };
  const rowGap = visual.stage === "usage" ? 24 : 15;
  const items = scene.bullets.slice(0, 5);
  const translations = visual.translations ?? [];
  const arabicStyle: React.CSSProperties = { color: theme.muted, fontSize: baseFont * .72, lineHeight: 1.55, direction: "rtl", textAlign: "right", marginTop: 8 };
  const progress = Math.min(1, frame / Math.max(1, durationInFrames));

  return (
    <AbsoluteFill dir="ltr" style={{ zIndex: 3, background: theme.background, color: theme.foreground, padding: portrait ? "7% 6% 12%" : "5.5% 6% 9%", fontFamily: "'Noto Sans Arabic', Inter, Arial, sans-serif", opacity: fade, overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, borderBottom: `2px solid ${theme.rule}`, paddingBottom: 12, color: theme.muted, fontSize: portrait ? 11 : 17, fontWeight: 800, letterSpacing: 2 }}>
        <span>ENGLISH LAB</span><span>PRESENT CONTINUOUS</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 18, marginTop: portrait ? 22 : 34, opacity: enter, transform: `translateY(${(1-enter)*24}px)` }}>
        <h1 style={{ fontSize: portrait ? 31 : 48, lineHeight: 1.12, margin: 0, fontWeight: 850, maxWidth: "68%" }}>{scene.title}</h1>
        {scene.subtitle ? <div dir={arabic(scene.subtitle) ? "rtl" : "ltr"} style={{ color: theme.accent, fontSize: portrait ? 15 : 23, fontWeight: 700, textAlign: "right", maxWidth: "40%" }}>{scene.subtitle}</div> : null}
      </div>

      {visual.stage === "title" ? (
        <div style={{ display: "grid", gridTemplateColumns: portrait ? "1fr" : "1.2fr .8fr", gap: 18, alignItems: "center", flex: 1, minHeight: 0, marginTop: 18 }}>
          <div><div style={{ fontSize: portrait ? 34 : 62, fontWeight: 900, color: theme.accent }}>In progress.</div><div style={{ fontSize: baseFont, marginTop: 14 }}>{items[0] ?? scene.narration}</div><div dir="rtl" style={arabicStyle}>{translations[0] ?? ""}</div><div style={{ height: 8, background: theme.rule, borderRadius: 20, marginTop: 32, overflow: "hidden" }}><div style={{ width: `${progress*100}%`, height: "100%", background: theme.accent }} /></div><small style={{ color: theme.muted }}>NOW</small></div>
          <div style={{ height: portrait ? 180 : "100%", minHeight: 150 }}><Reader frame={frame} negative={false} accent={theme.accent} ink={theme.foreground} /></div>
        </div>
      ) : visual.stage === "formula" ? (
        <div style={{ display: "grid", gridTemplateColumns: portrait ? "1fr" : "repeat(3,1fr)", gap: 14, alignItems: "center", flex: 1, marginTop: 20 }}>
          {items.slice(0,3).map((item,i)=><div key={i} style={{...panel, textAlign:"center", opacity:spring({frame:Math.max(0,frame-i*13),fps,config:{damping:22}})}}><div style={{fontSize:portrait?24:36,fontWeight:850,color:theme.accent}}>{item}</div><div dir="rtl" style={arabicStyle}>{translations[i]??""}</div></div>)}
          <div style={{gridColumn:portrait?"auto":"1 / -1",fontSize:baseFont,fontWeight:800,color:theme.accent}}>I am · She / He / It is · You / We / They are</div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: isExample && !portrait ? "1fr .45fr" : "1fr", gap: 18, alignItems: "center", flex: 1, minHeight: 0, marginTop: 20 }}>
          <div style={{ display: "grid", gap: rowGap }}>
            {items.map((item,i)=>{
              const reveal=spring({frame:Math.max(0,frame-i*14),fps,config:{damping:24}});
              return <div key={i} style={{...panel,opacity:reveal,transform:`translateX(${(1-reveal)*20}px)`}}>
                <div dir={arabic(item)?"rtl":"ltr"} style={{fontSize:baseFont,fontWeight:isExample?800:650,lineHeight:1.35}}>{item}</div>
                {translations[i] ? <div dir="rtl" style={arabicStyle}>{translations[i]}</div> : null}
              </div>;
            })}
            {visual.stage === "practice" ? <div style={{...panel,minHeight:portrait?74:100}}>
              {answerVisible ? <div style={{opacity:Math.min(1,(frame-answerAt+1)/12)}}><div style={{fontSize:baseFont,fontWeight:850,color:"#16845b"}}>✓ {visual.answer?.english}</div><div dir="rtl" style={arabicStyle}>{visual.answer?.arabic}</div></div> : <div style={{fontSize:baseFont,color:theme.muted}}>Think: which form should you use?</div>}
              <div style={{height:6,background:theme.rule,marginTop:12,borderRadius:8,overflow:"hidden"}}><div style={{height:"100%",width:`${Math.max(0,1-frame/Math.max(1,answerAt))*100}%`,background:theme.accent}}/></div>
            </div> : null}
          </div>
          {isExample ? <div style={{height:portrait?130:"100%",minHeight:120}}><Reader frame={frame} negative={visual.stage==="negative"} accent={theme.accent} ink={theme.foreground}/>{visual.stage==="question"?<div style={{textAlign:"center",fontSize:48,fontWeight:900,color:theme.accent}}>?</div>:null}</div> : null}
        </div>
      )}
      <div style={{ position: "absolute", left: "6%", right: "6%", bottom: "3.5%", height: 5, background: theme.rule, borderRadius: 8, overflow: "hidden" }}><div style={{ width: `${progress*100}%`, height: "100%", background: theme.accent }} /></div>
      <div style={{ position: "absolute", left: "6%", right: "6%", bottom: "1%", display: "flex", justifyContent: "space-between", color: theme.muted, fontSize: portrait ? 9 : 13, fontWeight: 700 }}><span>PRESENT CONTINUOUS · EN / AR</span><span>{visual.stage === "practice" ? "KEEP PRACTISING" : "LEARN · NOTICE · USE"}</span></div>
    </AbsoluteFill>
  );
};
