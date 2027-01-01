#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {upgradeMediaCopy} from './media-host.mjs';
import {optimizeProject} from './auto-atlas.mjs';
import {projectPolicy,policy} from './cdn-budget.mjs';
const args=process.argv.slice(2),get=k=>args.includes('--'+k)?args[args.indexOf('--'+k)+1]:undefined;
if(!get('project')||!get('out'))throw Error('Usage: prepare-upload.mjs --project EXPORTED_PROJECT --out NEW_PROJECT [--url-bytes N] [--max-cdn-files N]');
const source=await fs.realpath(get('project')),dest=path.resolve(get('out'));
const parent=await fs.realpath(path.dirname(dest));
if(parent===source||parent.startsWith(source+path.sep))throw Error('Output must be outside the source project');
await fs.access(path.join(source,'.canvas-port-generated'));
const options=await projectPolicy(source);
if(get('url-bytes')!==undefined)options.urlBytes=Number(get('url-bytes'));
if(get('max-cdn-files')!==undefined)options.maxCdnFiles=Number(get('max-cdn-files'));
policy(options);
await fs.mkdir(dest);
for(const name of ['.canvas-port-generated','package','frame-meter.json','asset-map.json','resource-files.json','atlas-map.json','atlas-proof.json','atlas-integrity.json','locked-files.json','entry-modules.json','devkit-lock.json','aigc-context.json']){
  const file=path.join(source,name);
  if(!await fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e;}))continue;
  await fs.cp(file,path.join(dest,name),{recursive:true,filter:async file=>{
    if((await fs.lstat(file)).isSymbolicLink())throw Error('Unsupported symlink in export: '+file);
    return true;
  }});
}
await fs.writeFile(path.join(dest,'cdn-policy.json'),JSON.stringify(options,null,2)+'\n');
const mediaUpgrade=await upgradeMediaCopy(dest);
const report=await optimizeProject(dest,options);
report.mediaUpgrade=mediaUpgrade;
report.changed ||= mediaUpgrade.changed;
await fs.writeFile(path.join(dest,'cdn-preflight.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({dest,mediaUpgrade,changed:report.changed,cdnCount:report.after.cdnCount,remainingBytes:report.after.estimate.remainingBytes,
  warnings:report.after.warnings,errors:report.after.errors,requiresAcceptance:true}));
if(!report.after.passed)process.exitCode=1;
