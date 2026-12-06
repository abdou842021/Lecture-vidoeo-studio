import {NextRequest,NextResponse} from "next/server";
export const runtime="nodejs"; export const maxDuration=120;
export async function POST(request:NextRequest){
 try{
  const key=process.env.XAI_API_KEY;if(!key)return NextResponse.json({error:"Grok is not connected. Add XAI_API_KEY to the server environment and redeploy."},{status:503});
  const body=await request.json();const source=typeof body?.text==="string"?body.text.trim():"";const language=body?.language==="Arabic"?"Arabic":body?.language==="English"?"English":"the same language as the source";
  if(source.length<80)return NextResponse.json({error:"Improve the lecture before creating slides."},{status:400});if(source.length>120000)return NextResponse.json({error:"The lecture exceeds the 120,000-character slide planning limit."},{status:413});
  const system=`You are an expert instructional presentation designer. Convert the improved lecture into a clear teaching slide deck in ${language}. Return ONLY valid JSON: {"slides":[{"title":"...","subtitle":"...","bullets":["..."],"speakerNotes":"...","visual":"..."}]}. Create 6-14 slides as appropriate: title, objectives, logically sequenced explanation, summary and review. Each slide has 2-5 concise bullets. Speaker notes should explain naturally, not repeat bullets. visual suggests a suitable diagram/comparison/process/timeline, not an image claim. Preserve facts; never invent unsupported information.`;
  const r=await fetch("https://api.x.ai/v1/chat/completions",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:JSON.stringify({model:process.env.XAI_MODEL||"grok-3-mini",temperature:.2,response_format:{type:"json_object"},messages:[{role:"system",content:system},{role:"user",content:source}]}),signal:AbortSignal.timeout(100000)});
  const p=await r.json().catch(()=>null);if(!r.ok)return NextResponse.json({error:p?.error?.message||"The slide planner returned HTTP "+r.status},{status:502});
  const raw=p?.choices?.[0]?.message?.content;if(typeof raw!=="string"||!raw.trim())throw Error("The AI returned an empty slide plan.");
  const parsed=JSON.parse(raw);if(!Array.isArray(parsed?.slides))throw Error("The AI slide plan has an invalid structure.");
  const slides=parsed.slides.slice(0,20).map((s:any)=>({title:String(s?.title||"Untitled slide").slice(0,180),subtitle:String(s?.subtitle||"").slice(0,240),bullets:Array.isArray(s?.bullets)?s.bullets.slice(0,6).map((x:unknown)=>String(x).slice(0,500)):[],speakerNotes:String(s?.speakerNotes||"").slice(0,1800),visual:String(s?.visual||"").slice(0,300)})).filter((s:any)=>s.bullets.length);
  if(slides.length<2)throw Error("The AI did not produce enough valid slides.");return NextResponse.json({slides});
 }catch(e){console.error("Slide generation failed:",e);return NextResponse.json({error:e instanceof Error?e.message:"Slide generation failed."},{status:500});}
}