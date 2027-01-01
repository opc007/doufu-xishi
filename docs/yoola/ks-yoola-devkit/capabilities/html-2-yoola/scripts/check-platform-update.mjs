#!/usr/bin/env node
import {isEntry} from './cli-entry.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {resolveDevkit} from './resolve-devkit.mjs';
const ownRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function checkPlatformUpdate({skillRoot=ownRoot,offline=false,fetcher=fetch}={}){
 const sdk=await resolveDevkit({project:skillRoot,skillRoot}),meta=JSON.parse(await fs.readFile(path.join(sdk.root,'UPSTREAM.json'),'utf8'));
 const result={bundledVersion:sdk.version,checked:false,remoteVersion:null,updateAvailable:null,versionCheckUrl:meta.versionCheckUrl,action:'use-pinned-snapshot'};
 if(offline)return {...result,note:'Offline check: bundled SDK integrity verified; remote version not checked.'};
 try{
  const response=await fetcher(meta.versionCheckUrl,{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('HTTP '+response.status);
  const raw=await response.text(),data=JSON.parse(raw),version=String(data.version??'').replace(/^v/,'');
  if(!/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version))throw Error('Invalid platform version response');
  return {...result,checked:true,remoteVersion:version,updateAvailable:version!==sdk.version,action:version===sdk.version?'use-pinned-snapshot':'review-update-in-separate-copy',note:'This check never replaces the bundled SDK or project lock.'};
 }catch(error){return {...result,error:error.message,note:'Remote check unavailable; keep the integrity-checked pinned SDK and report the unverified update status.'};}
}
if(isEntry(import.meta)){const args=process.argv.slice(2);if(args.some(x=>x!=='--offline'))throw Error('Usage: node check-platform-update.mjs [--offline]');console.log(JSON.stringify(await checkPlatformUpdate({offline:args.includes('--offline')}),null,2));}
