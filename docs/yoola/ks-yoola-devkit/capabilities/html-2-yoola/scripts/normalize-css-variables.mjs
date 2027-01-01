#!/usr/bin/env node
import {isEntry} from './cli-entry.mjs';
import fs from'node:fs/promises';import path from'node:path';import postcss from'postcss';
export async function normalizeCssVariables({source,resources=[]}){
 source=await fs.realpath(source);const known=new Set(resources),rewrites=[],unresolved=[];
 async function visit(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){if(e.name.startsWith('.')||e.name==='node_modules')continue;const file=path.join(dir,e.name);if(e.isDirectory())await visit(file);else if(e.isFile()&&file.endsWith('.css')){
  const raw=await fs.readFile(file,'utf8'),ast=postcss.parse(raw,{from:file}),pending=[];
  ast.walkDecls(d=>{if(d.prop.startsWith('--'))pending.push(d);});
  for(const d of pending){const found=[...d.value.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)];for(const m of found){const value=m[2].trim();if(/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(value))continue;const [name,suffix]=value.match(/^([^?#]*)(.*)$/).slice(1),target=path.resolve(name.startsWith('/')?source:path.dirname(file),name.startsWith('/')?name.slice(1):name),rel=path.relative(source,target).split(path.sep).join('/');if(!known.has(rel))continue;if(rel.startsWith('..')||!(await fs.stat(target).catch(()=>null))?.isFile()){unresolved.push({file:path.relative(source,file),property:d.prop,url:value});continue;}const next='/'+rel+suffix;if(next===value)continue;d.value=d.value.split(m[0]).join('url('+JSON.stringify(next)+')');rewrites.push({file:path.relative(source,file),property:d.prop,from:value,to:next,resource:rel});}}
  if(rewrites.some(r=>r.file===path.relative(source,file)))await fs.writeFile(file,ast.toString());
 }}}
 await visit(source);return{passed:!unresolved.length,rewrites,unresolved};
}
if(isEntry(import.meta)){const a=process.argv.slice(2),i=a.indexOf('--source');if(i<0)throw Error('Usage: normalize-css-variables.mjs --source /working-copy');const m=a.indexOf('--manifest');if(m<0)throw Error('Supply --manifest with the original localization mappings');const data=JSON.parse(await fs.readFile(a[m+1],'utf8'));const r=await normalizeCssVariables({source:a[i+1],resources:(data.mappings??[]).map(x=>x.file)});console.log(JSON.stringify(r,null,2));process.exitCode=r.passed?0:1;}
