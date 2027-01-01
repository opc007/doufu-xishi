#!/usr/bin/env node
// Rebuild a separate, unaccepted candidate from an unmodified CanvasPort export.
import {isEntry} from './cli-entry.mjs';
import {parseArgs} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import {inflateSync,deflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {animatedImage} from './animated-image.mjs';
import {readProject} from './cdn-budget.mjs';
const sha = data=>createHash('sha256').update(data).digest('hex');
const json = async file=>JSON.parse(await fs.readFile(file,'utf8'));
const save = (file,x)=>fs.writeFile(file,JSON.stringify(x,null,2)+'\n');
const has = async file=>fs.lstat(file).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e});
const raw = buf=>sharp(buf).toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
const field='window.AIGCUtils.CanvasPort.imageRegionsPacked=';
const tileField='window.AIGCUtils.CanvasPort.imageTiles=';
function fieldValue(text,key,def){
 const start=text.indexOf(key);
 if(start===-1)return def;
 const tail=text.slice(start+key.length).split('\n')[0].trim();
 if(!tail.endsWith(';'))throw Error('Unsupported registry field '+key);
 return JSON.parse(tail.slice(0,-1));
}
function replaceField(text,key,value){
 const start=text.indexOf(key);
 if(start===-1)throw Error('Missing '+key);
 const end=text.indexOf('\n',start);
 return text.slice(0,start)+key+JSON.stringify(value)+';'+(end===-1?'':text.slice(end));
}
function crop(decoded,r,erase=false){
 const {data,info}=decoded,{width:w,height:h,x,y}=r;
 if(![x,y,w,h].every(Number.isSafeInteger)||x<0||y<0||!w||!h||w<0||h<0||x+w>info.width||y+h>info.height||info.channels!==4)throw Error('Invalid crop');
 const b=Buffer.alloc(w*h*4);
 for(let j=0;j<h;j++){
  const start=((y+j)*info.width+x)*4;
  data.copy(b,j*w*4,start,start+4*w);
  if(erase)data.fill(0,start,start+4*w);
 }
 return b;
}
function layout(items){
 const pages=[];
 for(const item of items.sort((a,b)=>b.height-a.height||b.width-a.width||(a.key<b.key?-1:1))){
  const {width,height}=item;
  if(width>2048||height>2048)throw Error('Unexpected region size');
  const max=Math.max(1536,width,height);
  let p=pages.find(v=>v.max===max&&(v.rows.some(r=>r.x+width<=max&&r.h>=height)||v.height+height<=max));
  if(!p){p={rows:[],width:0,height:0,items:[],max};pages.push(p)}
  let row=p.rows.find(r=>r.x+width<=max&&r.h>=height);
  if(!row){row={x:0,y:p.height,h:height};p.rows.push(row);p.height+=height}
  p.items.push({...item,x:row.x,y:row.y});row.x+=width;p.width=Math.max(row.x,p.width);
 }
 return pages;
}
async function lossless(data,width,height){
 const pipeline=()=>sharp(data,{raw:{width,height,channels:4}});
 let bytes=await pipeline().webp({lossless:true,quality:100,effort:4,exact:true}).toBuffer(),ext='webp';
 if(!(await raw(bytes)).data.equals(data)){bytes=await pipeline().png({compressionLevel:9}).toBuffer();ext='png'}
 if(!(await raw(bytes)).data.equals(data))throw Error('Lossless round trip failed');
 return {bytes,ext};
}
export async function compact({source,dest,protect=[],quality=76,alphaQuality=90,concurrency=4,allowLossy=false,maxZipBytes=null}){
 if(allowLossy!==true)throw Error('Lossy optimization requires --allow-lossy and fresh acceptance');
 if(maxZipBytes!==null&&(!Number.isSafeInteger(maxZipBytes)||maxZipBytes<1))throw Error('Invalid ZIP budget');
 if(concurrency>8)throw Error('Concurrency must be in 1..8');
 source=await fs.realpath(source);dest=path.resolve(dest);
 const out=path.join(await fs.realpath(path.dirname(dest)),path.basename(dest));
 if(out===source||out.startsWith(source+path.sep))throw Error('Output must be outside source');
 for(const n of [quality,alphaQuality,concurrency])if(!Number.isInteger(n)||n<1||n>100)throw Error('Invalid parameter');
 const allowed=['package','frame-meter.json','entry-modules.json','locked-files.json','resource-files.json','devkit-lock.json','asset-map.json','aigc-context.json','cdn-policy.json','.canvas-port-generated'];
 const base=path.join(source,'package'),pkg=path.join(dest,'package');
 if(await has(path.join(source,'lightweight.json')))throw Error('Use the original export. Do not stack lossy encodes.');
 for(const key of [...allowed,'atlas-integrity.json']){
  const f=path.join(source,key);
  if(await has(f)&&(await fs.lstat(f)).isSymbolicLink())throw Error('Symlink in source');
 }
 const old=await json(path.join(source,'resource-files.json'));
 if(!Array.isArray(old)||old.some(k=>typeof k!=='string'||!k.startsWith('res/')||k.includes('\\')||k.split('/').some(v=>v==='..'||v==='.'||!v)))throw Error('Invalid export resources');
 const resources=new Set(old);
 if(resources.size!==old.length)throw Error('Duplicate resource path');
 if(!Array.isArray(protect)||protect.some(p=>typeof p!=='string'))throw Error('Invalid protection list');
 const pinned=new Set(protect);
 await fs.mkdir(dest);
 for(const key of allowed){
  const file=path.join(source,key);
  if(await has(file))await fs.cp(file,path.join(dest,key),{recursive:true,filter:async p=>{if((await fs.lstat(p)).isSymbolicLink())throw Error('Symlink in source');return true}});
 }
 const before=await readProject(source);
 if(!before.passed)throw Error('Repair source preflight before re-encoding: '+JSON.stringify(before.errors));
 const tableFile=path.join(pkg,'gameplay/assets.js');
 let table=await fs.readFile(tableFile,'utf8');
 if(!table.includes(';U.CanvasPort=')||!table.includes(';U.resolveAsset=')||!table.includes(tileField))throw Error('Unsupported registry. Re-export with export-engine.mjs');
 const encoded=fieldValue(table,field,null), tiles=fieldValue(table,tileField,{});
 const regions=encoded?JSON.parse(inflateSync(Buffer.from(encoded,'base64'),{maxOutputLength:64*1024*1024})):{};
 const parts=new Map(),byPage=new Map();
 for(const [k,t]of Object.entries(tiles))for(const p of t.parts){
  if(!resources.has(p.src)&&!Object.hasOwn(regions,p.src))throw Error('Unknown image tile '+p.src);
  if(!parts.has(p.src))parts.set(p.src,[]);
  parts.get(p.src).push(p);
  if(pinned.has(k))pinned.add(p.src);
 }
 for(const [key,r] of Object.entries(regions)){
  if(!resources.has(r.src))throw Error('Unregistered page '+r.src);
  if(!byPage.has(r.src))byPage.set(r.src,[]);
  if(parts.has(r.src)||!['x','y','width','height'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)||!r.width||!r.height)throw Error('Invalid page region '+key);
  byPage.get(r.src).push({...r,key});
 }
 for(const k of pinned)if(!resources.has(k)&&!Object.hasOwn(regions,k)&&!Object.hasOwn(tiles,k))throw Error('Unknown protected resource '+k);
 // A moved crop must never erase a neighbor or an alias in a shared page.
 for(const [page,items] of byPage){
  if(!items.some(r=>pinned.has(r.key)))continue;
  for(const a of items)if(pinned.has(a.key)&&items.some(b=>a!==b&&a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height)){
   pinned.add(page);break;
  }
 }
 const plan=[...resources].filter(p=>/^res\/(home-asset\/)?Image\/.+\.webp$/i.test(p)||parts.has(p)&&p.endsWith('.png')).sort();
 const extracted=[],rename=new Map(),changed=[],additional=[],proof=[];
 let i=0;
 async function encode(p){
  const buf=await fs.readFile(path.join(base,p)),meta=await sharp(buf).metadata();
  if(await animatedImage(buf,meta)||meta.orientation>1||!['png','webp'].includes(meta.format))return;
  const members=byPage.get(p)||[],selected=members.filter(r=>pinned.has(r.key));
  const png=p.endsWith('.png');
  if(pinned.has(p)&&!png)return;
  if(!selected.length&&!png&&buf.length<=1700)return;
  let result;
  if(selected.length){
   if(selected.length===members.length)return;
   const decoded=await raw(buf);
   for(const r of members)if(r.x+r.width>meta.width||r.y+r.height>meta.height)throw Error('Region outside page '+r.key);
   for(const r of selected){
    const image=crop(decoded,r,true);
    extracted.push({key:r.key,width:r.width,height:r.height,image});
   }
   result=await sharp(decoded.data,{raw:decoded.info}).webp({quality,alphaQuality,effort:6,smartSubsample:true}).toBuffer();
  }else if(pinned.has(p)){
   const {data,info}=await raw(buf);
   const exact=await lossless(data,info.width,info.height);
   if(exact.ext!=='webp')return;
   result=exact.bytes;
  }else{
   result=await sharp(buf).webp({quality,alphaQuality,effort:6,smartSubsample:true}).toBuffer();
  }
  if(!selected.length&&result.length>=buf.length)return;
  const key=png?p.slice(0,-3)+'webp':p;
  if(png){
   if(resources.has(key)||Object.hasOwn(regions,key)||Object.hasOwn(tiles,key)||await has(path.join(pkg,key)))throw Error('Name collision '+key);
   rename.set(p,key);
   for(const part of parts.get(p))part.src=key;
   await fs.unlink(path.join(pkg,p));
  }
  const decoded=await sharp(result).metadata();
  if(meta.width!==decoded.width||meta.height!==decoded.height)throw Error('Bad dimensions '+key);
  await fs.writeFile(path.join(pkg,key),result);
  changed.push({from:p,to:key,before:buf.length,after:result.length,exact:pinned.has(p),sha256:sha(result)});
 }
 await Promise.all(Array.from({length:Math.min(8,concurrency)},async()=>{while(i<plan.length)await encode(plan[i++])}));
 for(const page of layout(extracted)){
  const {width,height}=page,pixels=Buffer.alloc(width*height*4);
  for(const {image,x,y,width:w,height:h} of page.items){
   for(let j=0;j<h;j++)image.copy(pixels,((y+j)*width+x)*4,j*w*4,(j+1)*w*4);
  }
  const {bytes,ext}=await lossless(pixels,width,height);
  const src='res/Image/exact/'+sha(bytes).slice(0,24)+'.'+ext;
  await fs.mkdir(path.dirname(path.join(pkg,src)),{recursive:true});
  if(!additional.includes(src)){
   await fs.writeFile(path.join(pkg,src),bytes,{flag:'wx'});
   additional.push(src);
  }
  for(const {key,x,y,width,height,image} of page.items){
   regions[key]={src,x,y,width,height};
   proof.push({key,region:regions[key],rgbaSha256:sha(image)});
  }
 }
 if(rename.size)table=replaceField(table,tileField,tiles);
 if(extracted.length)table=replaceField(table,field,deflateSync(JSON.stringify(regions),{level:9}).toString('base64'));
 await fs.writeFile(tableFile,table);
 const inventory=old.map(p=>rename.get(p)||p).concat(additional);
 await save(path.join(dest,'resource-files.json'),inventory);
 if(encoded){
  const integrity={};
  for(const k of [...byPage.keys(),...additional])integrity[k]=sha(await fs.readFile(path.join(pkg,k)));
  await save(path.join(dest,'atlas-map.json'),regions);
  await save(path.join(dest,'atlas-integrity.json'),integrity);
  await save(path.join(dest,'atlas-proof.json'),proof);
 }
 const after=await readProject(dest);
 await save(path.join(dest,'cdn-preflight.json'),after);
 const report={maxZipBytes,beforeBytes:before.mainBytes+before.cdnBytes+before.platformBytes,quality,alphaQuality,effort:6,resourcesBefore:old.length,resourcesAfter:inventory.length,protected:pinned.size,additional,exactRegions:proof.length,renamedTiles:rename.size,changed:changed.sort((a,b)=>a.from.localeCompare(b.from,'en')),requiresAcceptance:true,platformVerified:false};
 await save(path.join(dest,'lightweight.json'),report);
 if(!after.passed)throw Error('Preflight failed: '+JSON.stringify(after.errors));
 return {...report,changed:changed.length,afterBytes:after.mainBytes+after.cdnBytes+after.platformBytes};
}

if(isEntry(import.meta)){
 const str={type:'string'};
 const {values:v}=parseArgs({options:{project:str,out:str,protect:str,quality:str,'alpha-quality':str,'max-zip-bytes':str,concurrency:str,'allow-lossy':{type:'boolean'}}});
 if(!v.project||!v.out)throw Error('Usage: compact-resources.mjs --project EXPORT --out NEW --allow-lossy [--quality 76 --alpha-quality 90 --protect keys.json --max-zip-bytes N]');
 const result=await compact({source:v.project,dest:v.out,protect:v.protect?await json(v.protect):[],allowLossy:v['allow-lossy'],
   maxZipBytes:v['max-zip-bytes']==null?null:Number(v['max-zip-bytes']),quality:Number(v.quality??76),alphaQuality:Number(v['alpha-quality']??90),concurrency:Number(v.concurrency??4)});
 console.log(JSON.stringify(result,null,2));
}
