#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {startServer} from '../lib/fidelity/server.mjs';
import {loadConfig,validateFlow} from '../lib/fidelity/lib/config.mjs';
import {sampleReferenceMotion,advanceMotion,armReferenceMotion} from '../lib/fidelity/lib/motion.mjs';
const args=process.argv.slice(2),get=name=>args[args.indexOf('--'+name)+1];
if(!args.includes('--config')||!args.includes('--flow')||!args.includes('--out'))throw Error('Usage: check-motion.mjs --config compare.json --flow action.json --out reports [--samples 0,16,32,80,160,190,280,360,450]');
const config=await loadConfig(path.resolve(get('config'))),flow=JSON.parse(await fs.readFile(path.resolve(get('flow')),'utf8'));
validateFlow(flow,config);config.reducedMotion='no-preference';config.screenshotAnimations='allow';const afterActionMs=flow.timing?.afterActionMs??config.afterActionMs;config.afterActionMs=0;
const samples=(args.includes('--samples')?get('samples'):'0,16,32,80,160,190,280,360,450').split(',').map(Number);
if(samples.some((v,i)=>!Number.isFinite(v)||v<0||v>30000||i&&v<samples[i-1]))throw Error('Samples must be sorted milliseconds in 0..30000');
const app=await startServer({port:0,artifactsDir:path.resolve(get('out'))});
try{
 await app.session.start(config);await armReferenceMotion(app.session.pages.reference.page);await sampleReferenceMotion(app.session.pages.reference.page);
 // Asset decode may require wall time. Freeze the compositor immediately after
 // input, before waiting for assets, so a short transition cannot finish unseen.
 const settle=config.settleAssets;config.settleAssets=false;
 for(const [index,step]of flow.steps.entries()){
  if(step.type==='wait')await advanceMotion(app.session,step.ms);
  else {
    await app.session.perform(step);await sampleReferenceMotion(app.session.pages.reference.page);
    // Preparatory navigation must receive its normal presentation frames.
    // Only the final action is sampled from t=0 without auto-settling time.
    if(index<flow.steps.length-1&&step.type!=='checkpoint')await advanceMotion(app.session,afterActionMs);
    config.settleAssets=settle;await app.session.settleAssets();config.settleAssets=false;
  }
 }
 let previous=0;
 for(const time of samples){await advanceMotion(app.session,time-previous);previous=time;config.settleAssets=settle;await app.session.perform({type:'checkpoint',name:`motion +${time}ms`});config.settleAssets=false;}
 const checks=app.session.checkpoints;console.log(JSON.stringify({report:app.session.outputDir,samplingQuantumMs:16,passed:checks.every(c=>c.passed),checkpoints:checks.map(c=>({name:c.name,diff:c.metrics.diffRatio,stateEqual:c.stateEqual,errors:c.runtimeErrors,passed:c.passed}))},null,2));
 if(checks.some(c=>!c.passed))process.exitCode=1;
}finally{await app.close();}
