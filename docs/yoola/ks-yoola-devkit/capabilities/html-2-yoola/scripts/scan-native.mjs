import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {checkNativeScript} from './check-upload-source.mjs';

export const isScript=name=>/\.[cm]?js$/i.test(name);
const sdkRoot=new URL('../vendor/yoola-devkit/Template/',import.meta.url);
const digest=b=>createHash('sha256').update(b).digest('hex');
const trusted=new Map();
async function sdkHash(name){
 // No path-only exemptions or trust in the game's own locked-files.json.
 if(!/^(?:kwaiadapter\.js|kwaiOpenApi\/[\w-]+\.js|kwaiStandard\/(?:core|loaders)\/[\w-]+\.js)$/.test(name))return;
 if(!trusted.has(name)){
  const bytes=await fs.readFile(new URL(name,sdkRoot)).catch(e=>{if(e.code!=='ENOENT')throw e});
  trusted.set(name,bytes?digest(bytes):null);
 }
 return trusted.get(name);
}
export async function scanScripts(names,read){
 const checked=[],sdk=[],errors=[];
 for(const file of [...names].filter(isScript).sort()){
  const bytes=await read(file),known=await sdkHash(file);
  if(known&&known===digest(bytes)){sdk.push(file);continue}
  checked.push(file);
  let source;
  try{source=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  catch{errors.push({rule:'SCRIPT_ENCODING',file,line:1,column:1});continue}
  errors.push(...checkNativeScript(source,file));
 }
 return {passed:!errors.length,checked,sdk,errors};
}
