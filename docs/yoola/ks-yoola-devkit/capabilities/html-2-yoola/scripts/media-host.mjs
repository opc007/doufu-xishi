// Recognize trusted template bytes without executing code from a project or ZIP.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const host='gameplay/yoola-host.js', voices='kwaiOpenApi/kwai-audio-voices.js', touch='kwaiOpenApi/kwai-touch.js';
export const mediaFiles=[host,voices,touch];
const sha=data=>createHash('sha256').update(data).digest('hex');
const template=file=>new URL('../assets/'+path.posix.basename(file),import.meta.url);
const expected=Object.fromEntries(await Promise.all(mediaFiles.map(async file=>[file,sha(await fs.readFile(template(file)))])));
// These two files were shipped together by the 0.7.0 exporter.
const previous={
  [host]:'53d77d4e309cc7793d5d6ff1f1e8f87b421669bbf124d31010d8680e810ae8c9',
  [voices]:'26675f5a80342be79666784ff8669d968424b8c378ed6ed208bd4ae4ca72aab2',
  [touch]:'c5af930621f78993fbdeb93131a1cbb3ff9fa5a5dee134d5d5a613cb0748b66c'
};

export async function inspectMediaHost(files,read){
  if(!files.has(host))return {status:'unknown'};
  const hashes={};
  for(const file of mediaFiles)if(files.has(file))hashes[file]=sha(await read(file));
  const matches=known=>mediaFiles.every(file=>known[file]===hashes[file]);
  const status=matches(expected)?'session-template':matches(previous)?'legacy-persistent':'custom';
  return {status,hashes,scope:'Template fingerprints only. Native behavior requires a mapped CDN test.'};
}

export function withMedia(report,mediaHost){
  report.mediaHost=mediaHost;
  if(mediaHost.status==='legacy-persistent' && report.byKind.Image+report.byKind.Audio>0){
    report.warnings.push({rule:'PERSISTENT_MEDIA_CACHE',action:'Run prepare-upload.mjs on the original export to create a separate candidate, then re-test.'});
  }
  return report;
}

// Called only on a newly created copy, never during frozen packaging.
export async function upgradeMediaCopy(root){
  const pkg=path.join(root,'package');
  const read=file=>fs.readFile(path.join(pkg,file));
  const files=new Set();
  for(const file of mediaFiles){
    const stat=await fs.lstat(path.join(pkg,file)).catch(e=>{if(e.code!=='ENOENT')throw e;});
    if(stat?.isFile())files.add(file);
  }
  const {status}=await inspectMediaHost(files,read);
  const result={from:status,changed:false};
  if(status!=='legacy-persistent')return result;
  const lock=JSON.parse(await fs.readFile(path.join(root,'locked-files.json'),'utf8'));
  if([host,voices].some(file=>Object.hasOwn(lock,file)))throw Error('Cannot replace a locked host file');
  for(const file of [host,voices])await fs.copyFile(template(file),path.join(pkg,file));
  return {...result,changed:true,files:[host,voices]};
}
