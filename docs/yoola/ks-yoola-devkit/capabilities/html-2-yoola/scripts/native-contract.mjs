import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {checkNativeScript} from './check-upload-source.mjs';

export const sha = bytes=>createHash('sha256').update(bytes).digest('hex');
export const read = async file=>JSON.parse(await fs.readFile(file,'utf8'));
export const json = (file,data)=>fs.writeFile(file,JSON.stringify(data,null,2)+'\n');
export const exists = async file=>fs.stat(file).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e});
export const renderer='native-canvas2d';
export const media=/\.(?:png|jpe?g|webp|gif|bmp|svg|woff2?|ttf|otf|mp3|wav|ogg|m4a|aac|mp4)$/i;

export async function seedNative(root,template){
  await fs.mkdir(path.join(root,'native'));
  const assets=[];
  async function collect(dir,prefix=''){
    for(const item of await fs.readdir(dir,{withFileTypes:true})){
      const name=prefix+item.name;
      if(item.isDirectory())await collect(path.join(dir,item.name),name+'/');
      if(item.isFile()&&media.test(name))assets.push({key:name,sha256:sha(await fs.readFile(path.join(dir,item.name)))});
    }
  }
  await collect(path.join(root,'source/candidate'));
  const manifest={...template,nativeUI:1,engineSettings:{renderer}};
  await Promise.all([
    json(path.join(root,'manifest.template.json'),manifest),
    json(path.join(root,'manifest.json'),manifest),
    json(path.join(root,'reports/native-assets.json'),assets),
    json(path.join(root,'native-plan.json'),{version:1,renderer,logic:[],adaptations:[],assetChanges:[],scrollScenes:[]})
  ]);
}
export async function localFile(root,name){
  if(typeof name!=='string'||!name||name.includes('\\')||path.posix.normalize(name)!==name||name.startsWith('../')||path.isAbsolute(name))throw Error('Expected a project-relative file: '+name);
  const file=path.resolve(root,name);
  if(!file.startsWith(root+path.sep)||await fs.realpath(file)!==file)throw Error('File must stay in its workspace: '+name);
  return file;
}
export function assertManifest(c){
  if(c.nativeUI!==1||c.engineGlobal!=='CanvasPortEngine'||c.engineSettings?.renderer!==renderer||
     c.modules?.length!==1||c.modules[0].destination!=='gameplay/engine.js'||c.modules[0].source!=='build/engine.js')
    throw Error('Use the native manifest and import project modules from native/game.js');
  if(c.output!=='yoola')throw Error('Native output must stay in the current workspace under yoola');
}
export function validatePlan(plan){
  if(plan.version!==1||plan.renderer!==renderer||!Array.isArray(plan.logic)||plan.logic.length===0)
    throw Error('Declare original logic in native-plan.json before bundling');
  const ids=new Set();
  for(const m of plan.logic){
    if(typeof m.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(m.id)||ids.has(m.id))throw Error('Missing or duplicate original module: '+m.id);
    ids.add(m.id);
    if(!/\.(?:m?js|html?)$/i.test(m.file))throw Error('Invalid source extension: '+m.file);
    const html=/\.html?$/i.test(m.file);
    if(m.symbols!==undefined){
      if(m.lines!==undefined||m.expose!==undefined||html!==(m.script!==undefined))throw Error('Use symbols alone for JS or symbols with script for HTML');
    }else if((html&&!m.lines)||m.script!==undefined)throw Error('Select inline logic by script + symbols or original lines: '+m.file);
    if(m.expose!==undefined&&(!Array.isArray(m.expose)||!m.expose.every(key=>typeof key==='string'&&/^[$A-Z_a-z][$\w]*$/.test(key))))throw Error('Invalid export names in '+m.id);
  }
  if(!Array.isArray(plan.scrollScenes)||plan.scrollScenes.some(n=>typeof n!=='string'||!n.trim())||new Set(plan.scrollScenes).size!==plan.scrollScenes.length)throw Error('Declare the distinct continuous scrolling scenarios');
  for(const list of [plan.adaptations,plan.assetChanges]){
    if(!Array.isArray(list)||list.some(item=>!item?.reason?.trim()||!item?.key?.trim()))throw Error('Document each adaptation or derived asset with key and reason');
  }
}
export function selectLogic(item,source){
  let body=source;
  if(item.lines!==undefined){
    if(!Array.isArray(item.lines)||!item.lines.length)throw Error('Empty source ranges for '+item.id);
    const lines=source.split(/\r?\n/);let last=0;
    body=item.lines.map(r=>{
      if(!Array.isArray(r)||r.length!==2||!r.every(Number.isInteger)||r[0]<=last||r[1]<r[0]||r[1]>lines.length)throw Error('Overlapping or invalid original range in '+item.id);
      last=r[1];return lines.slice(r[0]-1,r[1]).join('\n');
    }).join('\n');
  }
  if(!body.trim())throw Error('No original code selected in '+item.id);
  return body+(item.expose?.length?'\nexport {'+item.expose.join(',')+'};':'');
}
export async function verifySources(root){
  const index=await read(path.join(root,'reports/source-inputs.json'));
  const files=new Map();
  for(const entry of index.files){
    const filename=await localFile(path.join(root,'source/original'),entry.path);
    if(sha(await fs.readFile(filename))!==entry.sha256)throw Error('Original source changed: '+entry.path);
    files.set(entry.path,filename);
  }
  return files;
}
export async function verifyNativeBuild(root,config) {
  root=await fs.realpath(root);
  assertManifest(config);
  const report=await read(path.join(root,'reports/native-build.json'));
  if(report.renderer!==renderer||!report.logic?.length||report.logic.some(m=>!(m.bytesInOutput>0)))throw Error('Original module evidence missing');
  await verifySources(root);
  for(const [file,value] of Object.entries(report.inputs)){
    if(sha(await fs.readFile(await localFile(root,file)))!==value)throw Error('Rebuild after changing '+file);
  }
  const engine=await fs.readFile(path.join(root,'build/engine.js'));
  if(sha(engine)!==report.engineSha256)throw Error('Native engine changed since build');
  const failures=checkNativeScript(engine.toString(),'gameplay/engine.js');
  if(failures.length)throw Error('Browser/API dependency in native engine: '+JSON.stringify(failures));
  return report;
}
export async function verifyNativeExport(root,folder,report){
  const engine=await fs.readFile(path.join(folder,'package/gameplay/engine.js'));
  if(sha(engine)!==report.engineSha256)throw Error('Exported engine does not match the native build');
  const keys=await read(path.join(folder,'asset-map.json'));
  const plan=await read(path.join(root,'native-plan.json'));
  const changes=new Map(plan.assetChanges.map(item=>[item.key,item]));
  const assets=await read(path.join(root,'reports/native-assets.json'));
  const c=await read(path.join(root,'manifest.json'));
  for(const {key,sha256} of assets){
    const change=changes.get(key);
    if(change?.unused===true)continue;
    if(!Object.hasOwn(keys,key))throw Error('Missing original asset mapping: '+key);
    if(!change){
      const candidate=await localFile(path.join(root,'source/candidate'),key);
      if(sha(await fs.readFile(candidate))!==sha256)throw Error('Unrecorded asset change: '+key);
      const source=c.assetRoots.find(s=>key.startsWith(s.prefix));
      if(c.resourceOverrides?.[key]||!source||path.resolve(root,source.source,key.slice(source.prefix.length))!==candidate)throw Error('Document asset replacement: '+key);
    }
  }
  return {renderer,version:1,engineSha256:report.engineSha256,logic:report.logic,scrollScenes:plan.scrollScenes,
    assetMapSha256:sha(await fs.readFile(path.join(folder,'asset-map.json'))),assetsChecked:assets.length,
    reportSha256:sha(await fs.readFile(path.join(root,'reports/native-build.json')))};
}

// Formal delivery is stricter than a local development ZIP. Keep it tied to
// the engine, the frozen inputs and the interactions picked before coding.
export async function verifyNativeDelivery(project,plan,planDir) {
  const folder=await fs.realpath(project),root=path.dirname(folder);
  const receipt=path.join(folder,'native-evidence.json');
  const exported=path.join(folder,'package/gameplay/assets.js');
  const workspace=await read(path.join(root,'conversion.json')).catch(e=>{if(e.code!=='ENOENT')throw e});
  const mode=workspace?.defaults?.renderer===renderer||await exists(receipt)||await exists(path.join(root,'native-plan.json'))||
    (await exists(exported)&&(await fs.readFile(exported,'utf8')).includes('"renderer":"native-canvas2d"'));
  if(!mode)return;
  if(folder!==path.join(root,'yoola'))throw Error('Expected the native workspace export under yoola');
  if(!await exists(receipt))throw Error('Native migration receipt missing');
  const config=await read(path.join(root,'manifest.json'));
  const build=await verifyNativeBuild(root,config);
  const actual=await verifyNativeExport(root,folder,build),saved=await read(receipt);
  if(JSON.stringify(actual)!==JSON.stringify(saved))throw Error('Stale native migration receipt');
  const dprs=new Set(plan.suites.map(s=>s.dpr));
  if(![1,2,3].every(n=>dprs.has(n)))throw Error('Native migration requires representative DPR 1/2/3 replays');
  const required=['native','performance'];
  const engine=await fs.realpath(path.join(folder,'package/gameplay/engine.js'));
  for(const kind of required) {
    const checks=(plan.checks??[]).filter(c=>c.kind===kind);
    if(!checks.length)throw Error('Native migration requires '+kind+' evidence');
    for(const check of checks) {
      if(!check.engineFile||await fs.realpath(path.resolve(planDir,check.engineFile))!==engine)
        throw Error('Expected '+kind+' evidence from the delivered native engine');
    }
  }
  const tested=new Set(plan.checks.filter(c=>c.kind==='performance').flatMap(c=>c.scrollScenes??[]));
  for(const label of actual.scrollScenes)if(!tested.has(label))throw Error('Missing declared scroll scenario: '+label);
}
