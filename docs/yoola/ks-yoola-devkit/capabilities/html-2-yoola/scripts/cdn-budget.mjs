#!/usr/bin/env node
import {scanScripts,isScript} from './scan-native.mjs';
import {isEntry} from './cli-entry.mjs';
// Only the size limits and path rules come from the embedded SDK. The URL
// estimate and count trigger are local planning inputs, not server limits.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {inspectMediaHost,mediaFiles,withMedia} from './media-host.mjs';
import {unzipSync} from 'fflate';
import {isZipFileIncluded} from '../vendor/yoola-devkit/scripts/package-files.mjs';

const MiB=1024*1024, limit=6*MiB;
const extensions=/\.(?:png|jpg|jpeg|webp|gif|bmp|svg|mp3|wav|ogg|m4a|aac|mp4)$/i;
export const isCdn=file=>/^res\/(?:Image|Audio|Video)\//.test(file)&&extensions.test(file);
export function policy(options={}) {
  const result={urlBytes:120,maxCdnFiles:2000,autoAtlas:true,...options};
  if(!options||Object.keys(options).some(k=>!['urlBytes','maxCdnFiles','autoAtlas'].includes(k))||
    ![result.urlBytes,result.maxCdnFiles].every(x=>Number.isSafeInteger(x)&&x>0)||
    typeof result.autoAtlas!=='boolean')throw Error('cdnPolicy expects positive integer urlBytes/maxCdnFiles and boolean autoAtlas');
  return result;
}
export async function projectPolicy(root) {
  try{return policy(JSON.parse(await fs.readFile(path.join(root,'cdn-policy.json'),'utf8')));}
  catch(e){if(e.code!=='ENOENT')throw e;return policy();}
}

export function measure(files,game,options={},issues=[]) {
  const config=policy(options),errors=[...issues],warnings=[];
  if(!game||typeof game!=='object'||Array.isArray(game))throw Error('Invalid game.json');
  const subs=game.subpackages===undefined?[]:game.subpackages;
  const preload=game.parallelPreloadSubpackages===undefined?[]:game.parallelPreloadSubpackages;
  if(!Array.isArray(subs)||!Array.isArray(preload))throw Error('Subpackage lists must be arrays');
  if('parallelPreloadSubpackges' in game)errors.push({rule:'PRELOAD_SPELLING',expected:'parallelPreloadSubpackages'});
  const parts=[];
  for(const {name,root} of subs){
    if(typeof name!=='string'||!/^[a-z\d_-]+$/i.test(name)||typeof root!=='string'||
       !/^(?:[^/\\]+\/)+$/.test(root)||root.split('/').some(s=>s==='.'||s==='..')||
       parts.some(p=>p.name===name||p.root.startsWith(root)||root.startsWith(p.root))||!files.has(root+'game.js')){
      errors.push({rule:'SUBPACKAGE_CONFIG',name,root});continue;
    }
    parts.push({name,root,bytes:0});
  }
  for(const item of preload)if(!parts.some(p=>p.name===item?.name))errors.push({rule:'UNKNOWN_PRELOAD',item});
  const byKind={Image:0,Audio:0,Video:0};
  let mainBytes=0,cdnBytes=0,cdnCount=0,keyBytes=0,platformBytes=0;
  for(const [file,bytes] of files){
    const part=parts.find(p=>file.startsWith(p.root));
    if(part){part.bytes+=bytes;continue;}
    if(file.startsWith('yoola-assets/')){platformBytes+=bytes;continue;}
    if(!isCdn(file)){mainBytes+=bytes;continue;}
    // Bytes added when replacing {} with compact {"path":"url",...}.
    keyBytes+=Buffer.byteLength(JSON.stringify(file))+3+(cdnCount?1:0);
    cdnCount++;cdnBytes+=bytes;byKind[file.split('/')[1]]++;
  }
  const totalBytes=mainBytes+parts.reduce((sum,p)=>sum+p.bytes,0);
  const scenario=urlBytes=>{
    const mappingBytes=keyBytes+cdnCount*urlBytes;
    return {urlBytes,mappingBytes,estimatedMainBytes:mainBytes+mappingBytes,
      remainingBytes:limit-mainBytes-mappingBytes,totalRemainingBytes:30*MiB-totalBytes-mappingBytes};
  };
  const estimate=scenario(config.urlBytes);
  for(const p of parts)if(p.bytes>limit)errors.push({rule:'SUBPACKAGE_BUDGET',...p});
  if(mainBytes>limit)errors.push({rule:'MAIN_PACKAGE_BUDGET',bytes:mainBytes,limit});
  if(totalBytes>30*MiB)errors.push({rule:'TOTAL_BUDGET',bytes:totalBytes,limit:30*MiB});
  const estimateOverBudget=estimate.remainingBytes<0||estimate.totalRemainingBytes<0;
  if(estimateOverBudget&&cdnCount)errors.push({rule:'CDN_ESTIMATED_OVERFLOW',...estimate});
  const countHigh=cdnCount>config.maxCdnFiles;
  if(countHigh)warnings.push({rule:'CDN_COUNT_ADVISORY',cdnCount,localTrigger:config.maxCdnFiles});
  if(files.size>65535)errors.push({rule:'SDK_ZIP_ENTRY_CAPACITY',files:files.size});
  return {passed:errors.length===0,files:files.size,mainBytes,mainLimit:limit,parts,totalBytes,
    cdnCount,byKind,cdnBytes,platformBytes,keyBytes,config,estimate,
    maxMeanUrlBytes:cdnCount?Number(((limit-mainBytes-keyBytes)/cdnCount).toFixed(2)):null,
    scenarios:[...new Set([80,100,120,160,200,config.urlBytes])].sort((a,b)=>a-b).map(scenario),
    needsOptimization:countHigh||estimateOverBudget,errors,warnings,
    note:'URL 长度和数量阈值为本地假设，最终结果以 Yoola DEBUG 构建为准。'};
}

export async function inlinePreview(pkg){

  const html=await fs.readFile(path.join(pkg,'index.html'),'utf8');
  const pattern=/<script src="preview-host\.js[^"]*"><\/script>/;
  const host=await fs.readFile(path.join(pkg,'preview-host.js'),'utf8').catch(e=>{if(e.code==='ENOENT')return null;throw e});
  // Rebuilt exports can already contain the exact preview host from a previous upload ZIP.
  if(host===null&&!pattern.test(html)&&html.includes('<script>')&&html.includes('window.__YoolaPreviewHost')&&html.includes('gameplay/assets.js'))return html;
  if(host===null||!pattern.test(html))throw Error('Missing preview host script tag');
  return html.replace(pattern,()=>'<script>\n'+host+'\n</script>');
}
export async function inventory(pkg) {
  const files=new Map(),scripts=[];
  async function walk(rel){
    for(const e of await fs.readdir(path.join(pkg,rel),{withFileTypes:true})){
      const file=rel?rel+'/'+e.name:e.name;
      if(e.isFile()&&isScript(file)&&file!=='preview-host.js')scripts.push(file);
      if(e.isDirectory())await walk(file);
      else if(e.isFile()&&isZipFileIncluded(file))files.set(file,(await fs.stat(path.join(pkg,file))).size);
    }
  }
  await walk('');
  if(files.delete('preview-host.js'))files.set('index.html',Buffer.byteLength(await inlinePreview(pkg)));
  const game=JSON.parse(await fs.readFile(path.join(pkg,'game.json'),'utf8'));
  const root=path.dirname(pkg),issues=[];
  const metadata=async name=>fs.readFile(path.join(root,name),'utf8').then(JSON.parse).catch(e=>{
    if(e.code!=='ENOENT')throw e;
    return null;
  });
  const resources=await metadata('resource-files.json');
  if(resources!==null){
    if(!Array.isArray(resources))throw Error('Invalid resource-files.json');
    const missing=resources.filter(key=>!files.has(key));
    if(missing.length)issues.push({rule:'RESOURCE_MISSING_OR_FILTERED',count:missing.length,examples:missing.slice(0,10)});
  }else if(await fs.stat(path.join(root,'.canvas-port-generated')).catch(()=>null)){
    issues.push({rule:'MISSING_RESOURCE_INVENTORY'});
  }
  const hashes=await metadata('atlas-integrity.json');
  if(hashes)for(const [key,hash] of Object.entries(hashes)){
    if(!files.has(key)||createHash('sha256').update(await fs.readFile(path.join(pkg,key))).digest('hex')!==hash)
      issues.push({rule:'ATLAS_INTEGRITY',file:key});
  }
  const mediaHost=await inspectMediaHost(files,file=>fs.readFile(path.join(pkg,file)));
  return {files,game,issues,mediaHost,scripts};
}
export async function readProject(root,options){
  const {files,game,issues,mediaHost,scripts}=await inventory(path.join(root,'package'));
  const sourceAudit=await scanScripts(scripts,name=>fs.readFile(path.join(root,'package',name)));
  return withMedia({...measure(files,game,options??await projectPolicy(root),[...issues,...sourceAudit.errors]),sourceAudit},mediaHost);
}
export async function readArchive(zip,options) {
  const files=new Map(),data=Buffer.isBuffer(zip)?zip:await fs.readFile(zip);
  if(data.length>200*MiB)throw Error('Upload archive exceeds 200 MiB');
  // Inflate only bounded scripts and manifest data, never arbitrary media.
  let scriptBytes=0;
  const selected=unzipSync(data,{filter:({name,originalSize})=>{
    if(name.endsWith('/'))return false;
    if(files.has(name)||name.includes('\\')||name.startsWith('/')||name.split('/').some(s=>!s||s==='.'||s==='..'))throw Error('Duplicate or invalid ZIP path: '+name);
    files.set(name,originalSize);
    if(isScript(name)){
      scriptBytes+=originalSize;
      if(scriptBytes>30*MiB)throw Error('JavaScript exceeds total package limit');
    }else if(name!=='game.json'&&!mediaFiles.includes(name))return false;
    if(originalSize>limit)throw Error('Oversized '+name);
    return true;
  }});
  for(const k of ['game.json','game.js','project.config.json'])if(!files.get(k))throw Error('Missing '+k);
  const game=JSON.parse(new TextDecoder().decode(selected['game.json']));
  const sourceAudit=await scanScripts(files.keys(),name=>selected[name]);
  return withMedia({...measure(files,game,options,sourceAudit.errors),sourceAudit,archiveBytes:data.length},await inspectMediaHost(files,file=>selected[file]));
}
if(isEntry(import.meta)){
  const args=process.argv.slice(2),get=k=>args.includes('--'+k)?args[args.indexOf('--'+k)+1]:undefined;
  const root=get('project'),zip=get('zip');
  if(!!root===!!zip)throw Error('Usage: cdn-budget.mjs (--project PROJECT | --zip ARCHIVE) [--out REPORT] [--url-bytes N] [--max-cdn-files N]');
  const options=root?await projectPolicy(root):policy();
  if(get('url-bytes')!==undefined)options.urlBytes=Number(get('url-bytes'));
  if(get('max-cdn-files')!==undefined)options.maxCdnFiles=Number(get('max-cdn-files'));
  const report=root?await readProject(root,options):await readArchive(zip,options);
  const json=JSON.stringify(report,null,2)+'\n';
  if(get('out'))await fs.writeFile(get('out'),json);
  process.stdout.write(json);if(!report.passed)process.exitCode=1;
}
