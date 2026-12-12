import type { StudioScene } from "@/lib/lecturecraft-parity";

export const LESSON_THEME_IDS = ["clear-light","calm-blue","high-contrast","dark-lecture"] as const;
export type LessonThemeId = (typeof LESSON_THEME_IDS)[number];
export type LessonTheme = {id:LessonThemeId;label:string;background:string;surface:string;foreground:string;muted:string;accent:string;rule:string;diagramPalette:readonly string[]};
export const LESSON_THEMES:Record<LessonThemeId,LessonTheme>={
 "clear-light":{id:"clear-light",label:"Clear light",background:"#f7f9ff",surface:"#ffffff",foreground:"#18243a",muted:"#4969b2",accent:"#3159c9",rule:"#d7dfef",diagramPalette:["#3159c9","#0f8b78","#b7791f","#7253b8"]},
 "calm-blue":{id:"calm-blue",label:"Calm blue",background:"#edf4fb",surface:"#ffffff",foreground:"#17324d",muted:"#52718e",accent:"#176b9b",rule:"#c8d9e8",diagramPalette:["#176b9b","#397d75","#a66a32","#6856a5"]},
 "high-contrast":{id:"high-contrast",label:"High contrast",background:"#ffffff",surface:"#ffffff",foreground:"#111827",muted:"#303f55",accent:"#003fba",rule:"#9aa8ba",diagramPalette:["#003fba","#006b50","#8a3d00","#542b91"]},
 "dark-lecture":{id:"dark-lecture",label:"Dark lecture",background:"#111827",surface:"#1f2937",foreground:"#f8fafc",muted:"#c0cee0",accent:"#8db5ff",rule:"#42516a",diagramPalette:["#426ed1","#168f79","#b7791f","#8063c4"]}
};
export function getLessonTheme(id?:string):LessonTheme{return id&&id in LESSON_THEMES?LESSON_THEMES[id as LessonThemeId]:LESSON_THEMES["clear-light"];}
function luminance(hex:string):number{
 const normalized=hex.replace("#","");if(!/^[0-9a-f]{6}$/i.test(normalized))return 0;
 const channels=[0,2,4].map(i=>{const c=Number.parseInt(normalized.slice(i,i+2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
 return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
}
export function contrastRatio(foreground:string,background:string):number{
 const [light,dark]=[luminance(foreground),luminance(background)].sort((a,b)=>b-a);return (light+.05)/(dark+.05);
}
export type ScenePreset={id:string;name:string;description:string;title:string;duration:string;kind:StudioScene["kind"];layout:string;bullets:string[];visualText:string;background:string;transition:string;themeId:LessonThemeId;diagramType?:"flowchart"|"comparison"|"timeline"|"cards"};
export const SCENE_PRESETS:readonly ScenePreset[]=[
 {id:"lesson-opening",name:"Lesson opening",description:"A clear title and a short introduction.",title:"Lesson introduction",duration:"00:08",kind:"title",layout:"hero-title",bullets:["Introduce the topic","Explain why it matters"],visualText:"Introduction",background:"light",transition:"fade",themeId:"clear-light"},
 {id:"key-ideas",name:"Key ideas",description:"Organize the main points into readable cards.",title:"Key ideas",duration:"00:12",kind:"text",layout:"recap-checklist",bullets:["First key idea","Second key idea","Third key idea"],visualText:"Main points",background:"light",transition:"fade",themeId:"calm-blue"},
 {id:"definition",name:"Definition",description:"Give one concept the space it deserves.",title:"Core definition",duration:"00:09",kind:"caption",layout:"quote-spotlight",bullets:["Write the essential definition here"],visualText:"Definition",background:"light",transition:"fade",themeId:"high-contrast"},
 {id:"process-flow",name:"Process / sequence",description:"Explain a process from beginning to result.",title:"How the process works",duration:"00:14",kind:"diagram",layout:"diagram-visual",diagramType:"flowchart",bullets:["Starting point","Main step","Outcome"],visualText:"Process overview",background:"blue",transition:"slide",themeId:"calm-blue"},
 {id:"comparison",name:"Comparison",description:"Compare two ideas using parallel visual nodes.",title:"Compare two ideas",duration:"00:12",kind:"diagram",layout:"diagram-visual",diagramType:"comparison",bullets:["Option A","Option B"],visualText:"Compare and contrast",background:"light",transition:"fade",themeId:"high-contrast"},
 {id:"cause-effect",name:"Cause and effect",description:"Connect a cause to its mechanism and outcome.",title:"Cause and effect",duration:"00:13",kind:"diagram",layout:"diagram-visual",diagramType:"flowchart",bullets:["Cause","Mechanism","Effect"],visualText:"Cause → effect",background:"blue",transition:"slide",themeId:"calm-blue"},
 {id:"worked-example",name:"Worked example",description:"Walk through a practical example step by step.",title:"Worked example",duration:"00:16",kind:"text",layout:"recap-checklist",bullets:["Identify what is given","Apply the rule","Check the result"],visualText:"Step-by-step example",background:"light",transition:"fade",themeId:"clear-light"},
 {id:"recap",name:"Lesson recap",description:"Finish with a concise review of the essentials.",title:"What to remember",duration:"00:10",kind:"text",layout:"recap-checklist",bullets:["The most important idea","A useful supporting point","One thing to remember"],visualText:"Key takeaways",background:"navy",transition:"fade",themeId:"dark-lecture"}
];
export function createSceneFromPreset(preset:ScenePreset,id:string):StudioScene{
 return {id,title:preset.title,duration:preset.duration,kind:preset.kind,description:"",visualText:preset.visualText,background:preset.background,transition:preset.transition,bullets:[...preset.bullets],layout:preset.layout,themeId:preset.themeId,...(preset.diagramType?{diagramType:preset.diagramType}:{})};
}
