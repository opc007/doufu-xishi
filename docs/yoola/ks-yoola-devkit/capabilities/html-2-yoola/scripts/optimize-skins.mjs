#!/usr/bin/env node
import {animatedImage} from './animated-image.mjs';
import {isEntry} from './cli-entry.mjs';
import fs from'node:fs/promises';import path from'node:path';import{createHash}from'node:crypto';import sharp from'sharp';
const sha=b=>createHash('sha256').update(b).digest('hex');
const resourceField=(k,v)=>['file','foregroundFile','before','after','foreground'].includes(k)&&typeof v==='string'&&/\.(png|webp|jpe?g)$/i.test(v);
export async function optimizeSkins({input,out,reportFile}){
 input=await fs.realpath(input);out=path.resolve(out);if(!path.relative(input,out).startsWith('..')||!path.relative(out,input).startsWith('..'))throw Error('Use a separate sibling directory for optimized materials');
 if(await fs.stat(out).catch(()=>null))throw Error('Optimized output already exists; use a fresh directory');
 const tables=[],refs=new Set();
 const visit=(v,fn)=>{if(!v||typeof v!=='object')return;for(const[k,a]of Object.entries(v)){if(resourceField(k,a))fn(v,k,a);else visit(a,fn);}};
 for(const name of ['skins.generated.js','skins-2x.generated.js','skins-3x.generated.js']){
  const source=await fs.readFile(path.join(input,name),'utf8').catch(e=>{if(e.code==='ENOENT')return null;throw e;});if(source===null)continue;
  const data=JSON.parse(source.replace(/^export const skins\s*=\s*/,'').replace(/;\s*$/,''));tables.push({name,data});visit(data,(_,__,a)=>refs.add(a));
 }
 if(!tables.length)throw Error('No material tables found');await fs.mkdir(out,{recursive:true});
 const report={version:1,passed:false,method:'lossless-webp-exact-or-original; byte-for-byte decoded RGBA and dimensions',encoder:{lossless:true,exact:true,effort:6},files:[]},mapping={},occupied=new Map(),queue=[...refs].sort();
 await Promise.all(Array.from({length:4},async()=>{while(queue.length){
  const rel=queue.shift(),file=await fs.realpath(path.resolve(input,rel));if(path.relative(input,file).startsWith('..')||path.isAbsolute(rel))throw Error('Material path leaves input: '+rel);
  const bytes=await fs.readFile(file),raw=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const webp=await sharp(bytes).webp({lossless:true,exact:true,effort:6}).toBuffer(),decoded=await sharp(webp).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const equal=raw.data.equals(decoded.data)&&raw.info.width===decoded.info.width&&raw.info.height===decoded.info.height;
  const use=equal&&webp.length<bytes.length&&!await animatedImage(bytes,await sharp(bytes).metadata()),output=use?webp:bytes,ext=use?'.webp':path.extname(rel).toLowerCase();
  const outputHash=sha(output),dest='images/'+outputHash.slice(0,24)+ext;if(occupied.has(dest)&&occupied.get(dest)!==outputHash)throw Error('Material filename hash collision: '+dest);occupied.set(dest,outputHash);await fs.mkdir(path.dirname(path.join(out,dest)),{recursive:true});await fs.writeFile(path.join(out,dest),output);mapping[rel]=dest;
  report.files.push({source:rel,output:dest,sourceSha256:sha(bytes),outputSha256:sha(output),rgbaSha256:sha(raw.data),width:raw.info.width,height:raw.info.height,inputBytes:bytes.length,outputBytes:output.length,rgbaEqual:true,webpRgbaEqual:equal,encoding:use?'lossless-webp':'original'});
 }}));
 for(const{name,data}of tables){visit(data,(v,k,a)=>v[k]=mapping[a]);await fs.writeFile(path.join(out,name),'export const skins='+JSON.stringify(data)+';\n');}
 for(const name of ['font-metrics.json','font-metrics-2x.json','font-metrics-3x.json'])await fs.copyFile(path.join(input,name),path.join(out,name)).catch(e=>{if(e.code!=='ENOENT')throw e;});
 report.files.sort((a,b)=>a.source.localeCompare(b.source));report.inputBytes=report.files.reduce((s,x)=>s+x.inputBytes,0);report.outputBytes=report.files.reduce((s,x)=>s+x.outputBytes,0);report.converted=report.files.filter(x=>x.encoding==='lossless-webp').length;report.mapping=mapping;report.passed=true;
 await fs.writeFile(path.join(out,'lossless-report.json'),JSON.stringify(report,null,2)+'\n');if(reportFile){await fs.mkdir(path.dirname(path.resolve(reportFile)),{recursive:true});await fs.writeFile(reportFile,JSON.stringify(report,null,2)+'\n');}return report;
}
if(isEntry(import.meta)){const a=process.argv.slice(2),get=k=>a[a.indexOf('--'+k)+1];if(!a.includes('--input')||!a.includes('--out'))throw Error('Usage: optimize-skins.mjs --input /materials --out /fresh-materials [--report /report.json]');const r=await optimizeSkins({input:get('input'),out:get('out'),reportFile:a.includes('--report')?get('report'):undefined});console.log(JSON.stringify({passed:r.passed,files:r.files.length,inputBytes:r.inputBytes,outputBytes:r.outputBytes,converted:r.converted}));}
