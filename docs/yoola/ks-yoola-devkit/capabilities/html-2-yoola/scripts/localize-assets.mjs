#!/usr/bin/env node
import {isEntry} from './cli-entry.mjs';
import {normalizeCssVariables} from './normalize-css-variables.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';const media=/\.(?:png|jpe?g|webp|gif|svg|woff2?|ttf|otf|mp3|wav|ogg|m4a|aac|mp4)$/i;
async function files(dir){let out=[];for(const e of await fs.readdir(dir,{withFileTypes:true})){if(e.name.startsWith('.')||e.name==='node_modules')continue;const p=path.join(dir,e.name);if(e.isDirectory())out.push(...await files(p));else if(e.isFile()&&/\.(?:html?|css|m?js|json)$/i.test(e.name))out.push(p);}return out;}
export async function localizeAssets({source,report,concurrency=6,offline=false}){
 source=path.resolve(source);const texts=await files(source),urls=new Set();
 for(const file of texts)for(const m of (await fs.readFile(file,'utf8')).matchAll(/https?:\/\/[^\s"'<>`\\)]+/g))try{if(media.test(new URL(m[0]).pathname))urls.add(m[0]);}catch{}
 const directory=path.join(source,'assets/vendor');await fs.mkdir(directory,{recursive:true});const list=[...urls].sort(),mappings=[],failures=[];let cursor=0,totalBytes=0;
 // Always inventory dependencies and write a report, including fully local projects.
 if(offline){
  for(const url of list)failures.push({url,error:'Remote media unavailable in offline mode'});
 }else await Promise.all(Array.from({length:Math.min(concurrency,list.length)},async()=>{while(cursor<list.length){const url=list[cursor++],file='assets/vendor/'+createHash('sha256').update(url).digest('hex').slice(0,24)+path.extname(new URL(url).pathname).toLowerCase();let data,error;
  for(let attempt=0;attempt<3;attempt++)try{const response=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw Error('HTTP '+response.status);const advertised=Number(response.headers.get('content-length'));if(advertised>50*1024*1024)throw Error('Asset exceeds 50 MiB');data=Buffer.from(await response.arrayBuffer());if(!data.length||data.length>50*1024*1024)throw Error('Empty/oversized asset');break;}catch(e){error=e.message;}
  if(data){await fs.writeFile(path.join(source,file),data);totalBytes+=data.length;mappings.push({url,file,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}else failures.push({url,error});
 }}));
 for(const file of texts){let code=await fs.readFile(file,'utf8');for(const item of mappings){let local=item.file;if(file.endsWith('.css')){local=path.relative(path.dirname(file),path.join(source,item.file)).split(path.sep).join('/');if(!local.startsWith('.'))local='./'+local;}code=code.split(item.url).join(local);}await fs.writeFile(file,code);}
 const cssVariables=await normalizeCssVariables({source,resources:mappings.map(x=>x.file)});
 const result={offline,passed:!failures.length&&cssVariables.passed,cssVariables,source,count:mappings.length,total:list.length,bytes:totalBytes,mappings:mappings.sort((a,b)=>a.url.localeCompare(b.url)),failures};if(report)await fs.writeFile(path.resolve(report),JSON.stringify(result,null,2)+'\n');return result;
}
if(isEntry(import.meta)){const args=process.argv.slice(2),get=k=>args[args.indexOf('--'+k)+1];if(!args.includes('--source'))throw Error('Usage: localize-assets.mjs --source /working-copy [--report report.json]');const result=await localizeAssets({offline:args.includes('--offline'),source:get('source'),report:args.includes('--report')?get('report'):undefined});console.log(JSON.stringify({...result,mappings:result.mappings.length},null,2));process.exitCode=result.passed?0:1;}
