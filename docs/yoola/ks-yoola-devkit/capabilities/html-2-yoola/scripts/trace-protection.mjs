#!/usr/bin/env node
// Diagnostic redraw only. Never write a fidelity report for these samples.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {parseArgs} from 'node:util';
import {isEntry} from './cli-entry.mjs';
import {startServer} from '../lib/fidelity/server.mjs';
import {loadConfig,validateFlow} from '../lib/fidelity/lib/config.mjs';
import {armReferenceMotion,sampleReferenceMotion,advanceMotion} from '../lib/fidelity/lib/motion.mjs';

export function drawnKeys(){
 const e=window.__canvasFull, painter=e?.painter, host=painter?.host??window.__yoolaHost, U=window.AIGCUtils;
 if(!host?.images||!U?.resolveAsset||typeof e.draw!=='function')throw Error('CanvasPort redraw hooks unavailable. Use explicit registered keys.');
 const reverse=new Map([...host.images].map(([k,v])=>[v,k])),keys=new Set();
 const proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage,skin=painter?.skin;
 const add=k=>{if(k&&!/^data:/i.test(k))keys.add(U.resolveAsset(k))};
 try{
  proto.drawImage=function(image,...args){if(reverse.has(image))add(reverse.get(image));return draw.call(this,image,...args)};
  if(typeof skin==='function')painter.skin=function(...args){
   const r=skin.apply(this,args);
   if(r){add(r.file);add(r.foregroundFile)}
   return r;
  };
  e.renderPower?.release?.();e.overlayCache?.release?.();
  e.draw();
 }finally{
  proto.drawImage=draw;
  if(typeof skin==='function')painter.skin=skin;
 }
 return [...keys].sort();
}
const read=async f=>JSON.parse(await fs.readFile(f,'utf8'));
export async function trace(v){
 if(!v.config||!v.flow||!v.out)throw Error('Usage: trace-protection.mjs --config compare.json --flow flow.json --out keys.json [--checkpoint NAME | --report report.json] [--samples 0,16,32] [--merge keys.json]');
 const config=await loadConfig(v.config),flow=await read(v.flow);
 const names=new Set(v.checkpoint??[]),report=v.report?await read(v.report):null;
 if(report){
  for(const p of report.checkpoints)if(p.metrics?.diffRatio>(report.config.comparison?.maxDiffRatio??config.comparison.maxDiffRatio))names.add(p.name);
  if(!names.size)throw Error('No pixel failures in report');
  config.viewport.deviceScaleFactor=report.config.viewport.deviceScaleFactor;
 }
 if(v.dpr)config.viewport.deviceScaleFactor=Number(v.dpr);
 if(![1,2,3].includes(config.viewport.deviceScaleFactor))throw Error('DPR must be 1, 2 or 3');
 if(report&&['width','height','deviceScaleFactor'].some(k=>report.config.viewport[k]!==config.viewport[k]))throw Error('Trace viewport differs from failing run');
 const samples=v.samples?.split(',').map(Number);
 if(samples?.some((n,i)=>!Number.isFinite(n)||n<0||n>30000||i&&n<=samples[i-1]))throw Error('Expected strictly increasing motion samples in 0..30000 ms');
 config.reducedMotion='no-preference';config.screenshotAnimations='allow';config.motionSampling=true;
 validateFlow(flow,config);
 const normal=flow.timing?.afterActionMs??config.afterActionMs;
 config.afterActionMs=samples?0:normal;
 const base=v.merge?await read(v.merge):[];
 if(!Array.isArray(base)||base.some(k=>typeof k!=='string'))throw Error('Invalid prior key list');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'canvas-trace-'));
 const app=await startServer({port:0,artifactsDir:dir});
 const seen=new Set(),keys=new Set(base);
 try{
  await app.session.start(config);
  const session=app.session,ref=session.pages.reference.page;
  const capture=async name=>{
   if(names.size&&!names.has(name))return;
   await session.settleAssets();
   const frame=await session.pages.candidate.page.evaluate(drawnKeys);
   if(!frame.length)throw Error('No registered images observed at '+name);
   for(const key of frame)keys.add(key);
   seen.add(name);
  };
  if(samples){await armReferenceMotion(ref);await sampleReferenceMotion(ref)}
  const settle=config.settleAssets;
  for(const [i,step] of flow.steps.entries()){
   if(step.type==='checkpoint'){await capture(step.name);continue}
   if(!samples){await session.perform(step);continue}
   config.settleAssets=false;
   if(step.type==='wait')await advanceMotion(session,step.ms);
   else{
    await session.perform(step);
    await sampleReferenceMotion(ref);
    if(i<flow.steps.length-1)await advanceMotion(session,normal);
    config.settleAssets=settle;await session.settleAssets();
   }
   config.settleAssets=settle;
  }
  let last=0;
  for(const ms of samples??[]){await advanceMotion(session,ms-last);last=ms;await capture('motion +'+ms+'ms')}
  for(const name of names)if(!seen.has(name))throw Error('Unmatched checkpoint '+name);
  if(!seen.size)throw Error('No samples matched');
  await fs.writeFile(v.out,JSON.stringify([...keys].sort(),null,2)+'\n',{flag:'wx'});
  return {diagnosticOnly:true,notAcceptanceEvidence:true,frames:[...seen],protected:keys.size};
 }finally{await app.close();await fs.rm(dir,{recursive:true,force:true})}
}
if(isEntry(import.meta)){
 const str={type:'string'};
 const {values}=parseArgs({options:{config:str,flow:str,out:str,dpr:str,report:str,merge:str,samples:str,checkpoint:{...str,multiple:true}}});
 console.log(JSON.stringify(await trace(values)));
}
