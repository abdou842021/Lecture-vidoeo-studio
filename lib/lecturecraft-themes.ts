export const LECTURECRAFT_THEME_IDS = ["clear-light", "calm-blue", "high-contrast", "dark-lecture"] as const;
export type LectureCraftThemeId = typeof LECTURECRAFT_THEME_IDS[number];
export type LectureCraftTheme = {
  id: LectureCraftThemeId; label: string; background: string; surface: string;
  foreground: string; muted: string; accent: string; rule: string; diagramPalette: readonly string[];
};
export const LECTURECRAFT_THEMES: Record<LectureCraftThemeId, LectureCraftTheme> = {
  "clear-light": { id:"clear-light", label:"Clear light", background:"#f7f9ff", surface:"#ffffff", foreground:"#18243a", muted:"#4969b2", accent:"#3159c9", rule:"#d7dfef", diagramPalette:["#3159c9","#0f8b78","#b7791f","#7253b8"] },
  "calm-blue": { id:"calm-blue", label:"Calm blue", background:"#edf4fb", surface:"#ffffff", foreground:"#17324d", muted:"#52718e", accent:"#176b9b", rule:"#c8d9e8", diagramPalette:["#176b9b","#397d75","#a66a32","#6856a5"] },
  "high-contrast": { id:"high-contrast", label:"High contrast", background:"#ffffff", surface:"#ffffff", foreground:"#111827", muted:"#303f55", accent:"#003fba", rule:"#9aa8ba", diagramPalette:["#003fba","#006b50","#8a3d00","#542b91"] },
  "dark-lecture": { id:"dark-lecture", label:"Dark lecture", background:"#111827", surface:"#1f2937", foreground:"#f8fafc", muted:"#c0cee0", accent:"#8db5ff", rule:"#42516a", diagramPalette:["#426ed1","#168f79","#b7791f","#8063c4"] }
};
export function getLectureCraftTheme(id?: string): LectureCraftTheme {
  return id && id in LECTURECRAFT_THEMES ? LECTURECRAFT_THEMES[id as LectureCraftThemeId] : LECTURECRAFT_THEMES["clear-light"];
}
function linearize(channel: number): number { const value=channel/255; return value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4; }
function luminance(hex: string): number {
  const value=hex.replace("#","");
  if (!/^[0-9a-f]{6}$/i.test(value)) return 0;
  const c=[0,2,4].map(i=>linearize(Number.parseInt(value.slice(i,i+2),16)));
  return .2126*c[0]! + .7152*c[1]! + .0722*c[2]!;
}
export function lectureCraftContrastRatio(foreground: string, background: string): number {
  const values=[luminance(foreground),luminance(background)].sort((a,b)=>b-a);
  return (values[0]!+.05)/(values[1]!+.05);
}
