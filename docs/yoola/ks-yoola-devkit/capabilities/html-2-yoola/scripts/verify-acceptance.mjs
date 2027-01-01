#!/usr/bin/env node
import {exists,verifyNativeDelivery,renderer as nativeRenderer} from './native-contract.mjs';
import {checkPolicy,validVisualMetrics} from '../lib/fidelity/lib/visual-policy.mjs';
import {isEntry} from './cli-entry.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';import {fingerprintBuild}from'../lib/fidelity/lib/fingerprint.mjs';import{verifyPerformance}from'./verify-performance.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
export async function verifyAcceptance(planFile,expectedRoot,{save=true}={}){
 const root=path.dirname(path.resolve(planFile)),plan=JSON.parse(await fs.readFile(planFile,'utf8')),failures=[],evidence=[];
 if(plan.version!==1||!plan.inputs?.length||!plan.suites?.length)throw Error('Acceptance plan requires version:1, immutable inputs, and nonempty suites');
 // Preserve an explicit strict workspace even if a copied suite or plan omits its profile.
 const workspace=await fs.readFile(path.join(root,'conversion.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e});
 const native=workspace?.defaults?.renderer===nativeRenderer||await exists(path.join(root,'native-plan.json'))||await exists(path.join(root,'yoola/native-evidence.json'));
 if(native){
  const target=path.join(root,'yoola/package');
  if(expectedRoot&&await fs.realpath(expectedRoot)!==await fs.realpath(target))throw Error('Native delivery must use this workspace export');
  expectedRoot=target;
 }
 if(expectedRoot)await verifyNativeDelivery(path.dirname(path.resolve(expectedRoot)),plan,root);
 const expected=expectedRoot?await fingerprintBuild(expectedRoot):null;
 const strict=workspace?.defaults?.visualProfile==='strict'||plan.visualProfile==='strict';
 if(strict && plan.visualProfile!==undefined && plan.visualProfile!=='strict')failures.push('Strict workspace profile changed');
 for(const i of plan.inputs){const file=path.resolve(root,i.file);if(digest(await fs.readFile(file))!==i.sha256)failures.push('Input changed: '+i.file);}
 for(const suite of plan.suites){
  if(!suite.checkpoints?.length||![1,2,3].includes(suite.dpr))throw Error('Each pixel suite requires exact checkpoint names and DPR1/2/3');
  const report=JSON.parse(await fs.readFile(path.resolve(root,suite.report),'utf8')),c=report.config?.comparison;
  if(report.diagnosticOnly===true||report.notAcceptanceEvidence===true||report.notPerformanceEvidence===true)failures.push('Diagnostic output is not acceptance: '+suite.report);
  const declared=suite.visualProfile ?? plan.visualProfile;
  if((strict&&declared!==undefined&&declared!=='strict')||
    ((strict||declared==='strict')&&report.config?.visualProfile!==undefined&&report.config.visualProfile!=='strict'))
    failures.push('Strict profile changed: '+suite.report);
  const policy=checkPolicy(c,strict?'strict':declared,suite.regions);
  if(!policy)failures.push('Changed/missing pixel gate: '+suite.report);
  if(report.config?.viewport?.deviceScaleFactor!==suite.dpr)failures.push('Wrong DPR: '+suite.report);
  if(suite.motion&&(!report.config.motionSampling||report.config.screenshotAnimations!=='allow'||report.config.reducedMotion!=='no-preference'))failures.push('Motion clock missing: '+suite.report);
  for(const name of suite.checkpoints){const point=report.checkpoints?.find(p=>p.name===name);if(!point||!validVisualMetrics(point.metrics,policy)||point.stateEqual!==true||point.runtimeErrors!==0||point.passed!==true)failures.push('Failed/missing point: '+suite.report+' / '+name);else evidence.push({profile:policy.profile,limit:policy.limit,suite:suite.name,dpr:suite.dpr,name,diff:point.metrics.diffRatio});}
  if(report.passed!==true)failures.push('Report has failures: '+suite.report);
  const stamped=report.environment?.candidateBuild;if(!stamped)failures.push('Runtime fingerprint missing: '+suite.report);else if(stamped){if(expected&&stamped.sha256!==expected.sha256)failures.push('Delivery runtime differs from captured project: '+suite.report);
 const current=await fingerprintBuild(report.config.candidate.root);if(current.sha256!==stamped.sha256)failures.push('Runtime changed since capture: '+suite.report);}
 }
 for(const check of plan.checks??[]){const report=JSON.parse(await fs.readFile(path.resolve(root,check.report),'utf8'));if(report.diagnosticOnly===true||report.notAcceptanceEvidence===true||report.notPerformanceEvidence===true)failures.push('Diagnostic output is not acceptance: '+check.report);if(report.passed!==true)failures.push('Failed supporting check: '+check.report);if(check.engineFile&&report.engineSha256!==digest(await fs.readFile(path.resolve(root,check.engineFile))))failures.push('Supporting engine changed since capture: '+check.report);if(check.kind==='performance'){if(!check.engineFile)failures.push('Performance engineFile missing: '+check.report);else{const p=await verifyPerformance(report,{...check,engineFile:path.resolve(root,check.engineFile)});for(const f of p.failures)failures.push(check.report+': '+f);}}}
 const result={version:1,passed:failures.length===0,createdAt:new Date().toISOString(),planSha256:digest(await fs.readFile(planFile)),points:evidence.length,evidence,failures,platformVerified:false};
 if(save&&plan.out)await fs.writeFile(path.resolve(root,plan.out),JSON.stringify(result,null,2)+'\n');return result;
}
if(isEntry(import.meta)){const p=process.argv[2];if(!p)throw Error('Usage: verify-acceptance.mjs /workspace/acceptance-plan.json');const result=await verifyAcceptance(p);console.log(JSON.stringify(result,null,2));process.exitCode=result.passed?0:1;}
