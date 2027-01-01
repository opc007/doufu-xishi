#!/usr/bin/env node
// Review existing immutable builds without repacking, deploying or writing
// into the source reports. Reject comparisons with drifting inputs or budgets.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import {isEntry} from './cli-entry.mjs';
import {verifyAcceptance} from './verify-acceptance.mjs';
import {compareCosts,performancePolicy} from './performance-policy.mjs';
import {verifyPerformance} from './verify-performance.mjs';
import {fingerprintBuild} from '../lib/fidelity/lib/fingerprint.mjs';

const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
const digest=v=>createHash('sha256').update(v).digest('hex');
const fingerprint=v=>digest(JSON.stringify(v));
const critical=point=>point.metrics.regions?.map(r=>({name:r.name,diff:r.diffRatio}))??[];
function visualEvidence(suite,report){
 const points=suite.checkpoints.map(name=>report.checkpoints.find(c=>c.name===name));
 return points.map((point,index)=>({suite:suite.name,name:suite.checkpoints[index],dpr:suite.dpr,
   diff:point?.metrics?.diffRatio??null,state:point?.stateEqual===true,errors:point?.runtimeErrors??null,
   regions:point?critical(point):[]}));
}
async function inspect(spec,dir){
 if(!spec.name||!spec.plan||!spec.package)throw Error('Each variant needs name, plan and package');
 const pkg=path.resolve(dir,spec.package),file=path.resolve(dir,spec.plan),home=path.dirname(file);
 const [plan,build,gate]=await Promise.all([read(file),fingerprintBuild(pkg),verifyAcceptance(file,pkg,{save:false})]);
 const checks=plan.checks?.filter(c=>c.kind==='performance')??[];
 if(!checks.length)throw Error('Missing performance evidence: '+spec.name);
 const problems=gate.failures.slice();
 const [suites,perf]=await Promise.all([
   Promise.all(plan.suites.map(async s=>{
     const r=await read(path.resolve(home,s.report));
     const {viewport,seed,epoch,clock,comparison,afterActionMs,bootMs}=r.config;
     const expected=s.checkpoints.map(name=>r.checkpoints.find(p=>p.name===name));
     const expectedHash=fingerprint(expected.map(p=>[p?.name,p?.referenceImageSha256,p?.reference?.state]));
     if(!r.flowHash||expected.some(p=>!p?.referenceImageSha256||p?.reference?.state==null||p?.candidate?.state==null||
        !isDeepStrictEqual(p.reference.state,p.candidate.state)))problems.push('Missing flow or state mismatch: '+s.name);
     return {points:visualEvidence(s,r),context:{suite:s.name,dpr:s.dpr,points:s.checkpoints,regions:s.regions??[],
       viewport,seed,epoch,clock,afterActionMs,bootMs,comparison,browser:r.environment?.browser,
       reference:expectedHash,flow:r.flowHash}};
   })),
   Promise.all(checks.map(async c=>{
     const r=await read(path.resolve(home,c.report)),side=r.sides?.candidate??r;
     const profile=await verifyPerformance(r,{...c,engineFile:path.resolve(home,c.engineFile)});
     if(!build.files.some(f=>f.sha256===r.engineSha256))problems.push('Performance engine outside captured build: '+c.report);
     if(!r.viewport||!r.browserVersion||!r.workloadId)problems.push('Missing viewport, browserVersion or workloadId: '+c.report);
     const counter=side.peakSurfaceBytes;
     if(counter!=null&&(!Number.isSafeInteger(counter)||counter<0))problems.push('Invalid surface memory: '+c.report);
     return {metrics:{paint:profile.paint,input:profile.acceptedInput,allInput:profile.input,scroll:profile.scroll,peakSurfaceBytes:counter??null},
       context:{workload:r.workloadId,source:r.environmentKind??'local',device:r.deviceLabel??null,
         viewport:r.viewport,cpuRate:r.cpuRate??1,browser:r.browserVersion,budget:profile.budget,
         timingModel:profile.timingModel,minSamples:c.minSamples??120,minActions:c.minAcceptedActions??20,
         requireAudio:c.requireAudio??false,scenes:c.scrollScenes??[],clock:r.clock??r.clockMode}};
   }))
 ]);
 const points=suites.flatMap(s=>s.points);
 const context={inputs:plan.inputs.map(i=>i.sha256).sort(),suites:suites.map(s=>s.context),perf:perf.map(p=>p.context)};
 const valid=points.filter(p=>Number.isFinite(p.diff));
 const worst=valid.slice().sort((a,b)=>b.diff-a.diff)[0];
 const maximum=x=>x.length?Math.max(...x):null;
 return {context,entry:{name:spec.name,hash:build.sha256,eligible:problems.length===0,problems,
   points:points.length,worst,meanDiff:valid.length?valid.reduce((a,p)=>a+p.diff,0)/valid.length:null,
   maxRegionDiff:maximum(valid.flatMap(p=>p.regions.map(r=>r.diff))),
   worstInputP95Ms:maximum(perf.map(p=>p.metrics.input.p95)),
   worstPaintP95Ms:maximum(perf.map(p=>p.metrics.paint.p95)),
   worstIntervalP95Ms:maximum(perf.flatMap(p=>p.metrics.scroll.map(s=>s.p95))),
   performance:perf.map(p=>p.metrics)}};
}
export function rankEvidence(runs){
 if(runs.length<2||new Set(runs.map(r=>r.entry.name)).size!==runs.length)throw Error('Need distinct named candidates');
 const baseline=runs[0].context;
 if(runs.some(r=>!isDeepStrictEqual(baseline,r.context)))throw Error('Incomparable reference, flow, device, input or budget');
 const entries=runs.map(r=>r.entry);
 const eligible=entries.filter(c=>c.eligible);
 const {comparisons,regressions}=compareCosts(eligible,baseline.perf);
 const candidates=entries.map(c=>({...c,regressions:regressions.get(c.name)??null}));
 const loaded=candidates.filter(c=>c.eligible&&!c.regressions.length);
 // Fidelity breaks ties only within the performance envelope of every workload.
 const criteria=c=>[c.maxRegionDiff??0,c.worst.diff,c.meanDiff,c.worstIntervalP95Ms??0,c.worstInputP95Ms,c.worstPaintP95Ms];
 loaded.sort((a,b)=>{
   const x=criteria(a),y=criteria(b);
   for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]-y[i];
   return 0;
 });
 return {diagnosticOnly:true,deviceVerified:false,baseline:candidates[0].name,selected:loaded[0]?.name??null,
   outcome:loaded.length?'eligible':eligible.length?'tradeoff-retest':'needs-work',
   performancePolicy,comparisons,candidates};
}
export async function compareCandidates(config){
 const spec=await read(config);
 if(!Array.isArray(spec.candidates))throw Error('Expected candidates array');
 return rankEvidence(await Promise.all(spec.candidates.map(c=>inspect(c,path.dirname(config)))));
}
if(isEntry(import.meta)){
 const {values:v}=parseArgs({options:{config:{type:'string'},out:{type:'string'}}});
 if(!v.config||!v.out)throw Error('Usage: node scripts/compare-candidates.mjs --config comparison.json --out ranking.json');
 const result=await compareCandidates(path.resolve(v.config));
 await fs.writeFile(v.out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({out:v.out,selected:result.selected,outcome:result.outcome}));
 if(!result.selected)process.exitCode=1;
}
