import{createHash}from'node:crypto';import fs from'node:fs/promises';
export function performanceEvidence(report,{budget:limits={},minAcceptedActions=20,minSamples=120,requireAudio=false,timingModel="countdown",scrollScenes=[]}={}){
 const budget={paintP95Ms:16.67,inputP95Ms:50,longPaintMaxMs:100,frameP95Ms:34,...limits};
 for(const key of ['paintP95Ms','inputP95Ms','longPaintMaxMs','frameP95Ms'])if(!Number.isFinite(budget[key])||budget[key]<=0)throw Error('Invalid timing budget: '+key);
 const failures=[],c=report.sides?.candidate??report,m=c.measurement??c.metrics,samples=m?.samples??[];
 if(report.diagnosticOnly===true||report.notAcceptanceEvidence===true||report.notPerformanceEvidence===true)failures.push('Diagnostic output cannot satisfy acceptance');
 const stats=key=>{const a=samples.map(s=>s[key]).filter(Number.isFinite).sort((a,b)=>a-b);return{count:a.length,p95:a[Math.floor(a.length*.95)]??Infinity,max:a.at(-1)??Infinity};};
 if(!m||m.overflow!==false||m.total!==samples.length||samples.length<minSamples)failures.push('Incomplete whole-run performance samples');
 if(samples.some((s,i)=>!Number.isFinite(s.paintMs)||s.paintMs<0||!Number.isInteger(s.paintId)||(i&&s.paintId<=samples[i-1].paintId)||(s.inputMs!==undefined&&(!Number.isFinite(s.inputMs)||s.inputMs<0))))failures.push('Invalid performance samples');
 const turnBased=timingModel==='turn-based';
 if(!turnBased&&timingModel!=='countdown')failures.push('Unknown timing model');
 const bindings=c.acceptedInputBindings??(turnBased?c.inputBindings:undefined)??(c.records??[]).filter(r=>r.accepted&&r.firstPaint).map(r=>({paintId:r.firstPaint.paintId-1}));
 const actual=c.acceptedActions??c.accepted??(turnBased?bindings.filter(b=>b.target&&b.firstPaint).length:0),inputs=bindings.map(b=>samples.find(s=>s.paintId>b.paintId&&Number.isFinite(s.inputMs)));
 if(!(actual>=minAcceptedActions)||bindings.length<minAcceptedActions||inputs.some(s=>!s))failures.push('Missing accepted input to first-paint bindings');
 const a=inputs.map(s=>s?.inputMs).filter(Number.isFinite).sort((a,b)=>a-b),acceptedInput={count:a.length,p95:a[Math.floor(a.length*.95)]??Infinity,max:a.at(-1)??Infinity},paint=stats('paintMs'),input=stats('inputMs');
 if(paint.p95>budget.paintP95Ms||paint.max>budget.longPaintMaxMs||input.p95>budget.inputP95Ms||acceptedInput.p95>budget.inputP95Ms)failures.push('Performance budget exceeded');
 if(!/realtime|setSystemTime/.test(report.clock??report.clockMode??''))failures.push('Realtime clock evidence missing');
 if(!(c.endedDate>c.startedDate))failures.push('Clock did not advance');
 if(turnBased){
   if(bindings.some((b,i)=>!Number.isInteger(b.paintId)||b.paintId<0||(i&&b.paintId<=bindings[i-1].paintId) ||
       (b.firstPaint && b.firstPaint.paintId!==inputs[i]?.paintId) || (!b.target&&b.accepted!==true)) ||
       new Set(inputs.map(p=>p?.paintId)).size!==bindings.length)failures.push('Turn-based interaction evidence is incomplete');
 }else if(!(c.afterCountdown<c.beforeCountdown)||c.pausedAt!==c.pausedAfter||c.returned!==true)failures.push('Clock/countdown/pause/return regression');
 const scroll=[];
 if(!Array.isArray(scrollScenes)||new Set(scrollScenes).size!==scrollScenes.length)
   throw Error('Expected distinct motion window names');
 if(c.motionWindows&&new Set(c.motionWindows.map(w=>w.name)).size!==c.motionWindows.length)
   failures.push('Ambiguous motion windows');
 for(const name of scrollScenes){
   const scene=c.motionWindows?.find(w=>w.name===name);
   const values=scene?.intervalsMs;
   if(!scene || !Number.isFinite(scene.distancePx)||!(scene.distancePx>0) || !Array.isArray(values)||values.length<10||values.some(v=>!Number.isFinite(v)||v<=0)){
     failures.push('Missing continuous scroll window: '+name);continue;
   }
   const sorted=[...values].sort((a,b)=>a-b);
   const p95=sorted[Math.ceil(values.length*.95)-1];
   const fps=1000*values.length/values.reduce((sum,x)=>sum+x,0);
   scroll.push({name,count:values.length,p95,fps,over50ms:values.filter(n=>n>50).length});
   if(p95>budget.frameP95Ms)failures.push('Scroll interval exceeds budget: '+name);
 }
 if(report.errors?.length||report.passed!==true||Object.values(report.sides??{}).some(s=>s.passed!==true))failures.push('Runtime or functional performance failure');
 if(requireAudio){
  const audio=c.audioEvidence??report.audioEvidence??(c.traces&&{mediaCalls:c.traces.audio,errors:c.traces.audioErrors}),media=(audio?.mediaCalls??[]).some(a=>a.src&&a.volume>0&&a.muted===false&&a.playing>0),web=audio?.webAudio;
  const webPlaying=web?.state==='running'&&web.startedSources>0&&!web.errors;
  if(!Array.isArray(report.browserArguments)||!report.browserArguments.length||report.browserArguments.some(a=>/^--mute-audio(?:=|$)/.test(a))||!(media||webPlaying)||audio?.voiceStats?.errors>0||audio?.errors?.length||report.realAudioPassed===false)failures.push('Real unmuted audio evidence missing or failed');
 }
 return{passed:!failures.length,failures,paint,input,acceptedInput,scroll,timingModel,budget};
}
export async function verifyPerformance(report,options){const result=performanceEvidence(report,options);if(!options?.engineFile||report.engineSha256!==createHash('sha256').update(await fs.readFile(options.engineFile)).digest('hex')){result.failures.push('Performance runtime fingerprint missing or changed');result.passed=false;}return result;}
