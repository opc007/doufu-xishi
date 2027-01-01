#!/usr/bin/env node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {resolveDevkit} from './resolve-devkit.mjs';
import {inlinePreview,readProject,readArchive,projectPolicy} from './cdn-budget.mjs';
import {optimizeProject} from './auto-atlas.mjs';
import {verifyMeter} from './frame-meter.mjs';
import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';

const {values}=parseArgs({options:{
  project:{type:'string'},out:{type:'string'},devkit:{type:'string'},frozen:{type:'boolean'}
}});
if(!values.project||!values.out)throw Error('Usage: build-upload.mjs --project /project --out /package.zip [--devkit /ks-yoola-devkit] [--frozen]');
const source=path.resolve(values.project),out=path.resolve(values.out);
const frameMeter=await verifyMeter(source);
const lock=await fs.readFile(path.join(source,'devkit-lock.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
const devkit=await resolveDevkit({project:source,explicit:values.devkit,locked:values.devkit?undefined:lock,expectedVersion:lock?.version,expectedSkillSha256:lock?.skillSha256});
const config=await projectPolicy(source),frozen=values.frozen===true;
const light=await fs.readFile(path.join(source,'lightweight.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e});
if(light&&!frozen)throw Error('Re-accept lightweight projects and use complete-conversion.mjs for the frozen build.');
const maxBytes=light?.maxZipBytes;
if(maxBytes!=null&&(!Number.isSafeInteger(maxBytes)||maxBytes<1))throw Error('Invalid ZIP budget');
const stage=await fs.mkdtemp(path.join(os.tmpdir(),'canvas-yoola-upload-')),pkg=path.join(stage,'package');
const reportPath=out+'.preflight.json';
const record=report=>fs.writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
try{
  await fs.mkdir(path.dirname(out),{recursive:true});
  await fs.cp(path.join(source,'package'),pkg,{recursive:true,filter:async src=>{
    if((await fs.lstat(src)).isSymbolicLink())throw Error('Unexpected symlink in package: '+src);
    return !['index.html','preview-host.js'].includes(path.relative(path.join(source,'package'),src));
  }});
  await fs.writeFile(path.join(pkg,'index.html'),await inlinePreview(path.join(source,'package')));
  for(const name of ['.canvas-port-generated','aigc-context.json','resource-files.json','asset-map.json','atlas-integrity.json']){
    await fs.copyFile(path.join(source,name),path.join(stage,name)).catch(e=>{if(e.code!=='ENOENT')throw e;});
  }
  const owned=await fs.stat(path.join(source,'.canvas-port-generated')).catch(()=>null);
  let preflight;
  if(owned&&!frozen)preflight=await optimizeProject(stage,config);
  else{
    const before=await readProject(stage,config);
    preflight={before,after:before,changed:false};
  }
  const {after}=preflight;
  const report={...preflight,frozen,frameMeter:frameMeter??'absent',requiresReacceptance:preflight.changed,platformVerified:false};
  await record(report);
  if(!after.passed)throw Error('Upload budget rejected. See '+reportPath+' and run prepare-upload.mjs before acceptance: '+JSON.stringify(after.errors));
  if(after.warnings.length)console.warn(JSON.stringify(after.warnings));
  if(preflight.changed)console.warn('Auto-packed staging copy only. For acceptance, run prepare-upload.mjs then capture the new candidate.');
  const tmp=path.join(stage,'upload.zip');
  const result=JSON.parse(execFileSync(process.execPath,[path.join(devkit.root,'scripts/build-zip.mjs'),'--dir',stage,'--out',tmp],{encoding:'utf8'}));
  const archive=await readArchive(tmp,config);
  report.archive=archive;
  report.zipBytes=(await fs.stat(tmp)).size;
  if(maxBytes!=null){
    report.maxZipBytes=maxBytes;
    report.sizePassed=report.zipBytes<=maxBytes;
    if(!report.sizePassed){
      await record(report);
      throw Error('Final ZIP size exceeds requested bytes. Build a fresh candidate from the original and re-accept.');
    }
  }
  await record(report);
  if(!archive.passed)throw Error('Final ZIP rejected before delivery or upload. See '+reportPath+' '+JSON.stringify(archive.errors.slice(0,5)));
  if(JSON.stringify(archive.mediaHost)!==JSON.stringify(after.mediaHost)||['files','mainBytes','totalBytes','cdnCount','keyBytes','cdnBytes','platformBytes'].some(k=>archive[k]!==after[k]))
    throw Error('Final ZIP does not match preflight: '+reportPath);
  const target=await fs.mkdtemp(path.join(path.dirname(out),'.yoola-'));
  try{
    const partial=path.join(target,'upload.zip');
    await fs.copyFile(tmp,partial);await fs.rename(partial,out);
  }finally{await fs.rm(target,{recursive:true,force:true});}
  report.sha256=createHash('sha256').update(await fs.readFile(out)).digest('hex');
  await record(report);
  console.log(JSON.stringify({
    ...result, output: out, cdnCount: archive.cdnCount,
    estimatedRemainingBytes: archive.estimate.remainingBytes, preflight: reportPath,
    requiresReacceptance: preflight.changed, sha256: report.sha256, platformVerified: false,
    success: result.success
  }));
}finally{await fs.rm(stage,{recursive:true,force:true});}
