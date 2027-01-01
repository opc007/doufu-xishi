#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';
import {readProject} from './cdn-budget.mjs';
import sharp from 'sharp';
const args=process.argv.slice(2),get=k=>args[args.indexOf('--'+k)+1];
if(!args.includes('--project'))throw Error('Usage: audit-package.mjs --project /generated/project [--out report.json]');
const root=path.resolve(get('project')),pkg=path.join(root,'package');
const locked=JSON.parse(await fs.readFile(path.join(root,'locked-files.json'),'utf8'));
const entries=JSON.parse(await fs.readFile(path.join(root,'entry-modules.json'),'utf8'));
const errors=[],business=[];
for(const [name,expected]of Object.entries(locked)){
 const actual=createHash('sha256').update(await fs.readFile(path.join(pkg,name))).digest('hex');
 if(actual!==expected)errors.push({rule:'LOCKED_FILE_CHANGED',file:name});
}
const native=['game.js',...entries.shared];
const forbidden=new Set(['document','Image','Audio','localStorage','navigator','fetch','XMLHttpRequest','WebSocket','eval','Function']);
for(const name of native.filter(n=>!locked[n])){
 const code=await fs.readFile(path.join(pkg,name),'utf8'),ast=parse(code,{ecmaVersion:'latest',ranges:true});
 // readProject also checks unpackaged references and all visible scripts, including unlisted files.
 const scopes=analyze(ast,{ecmaVersion:2022,sourceType:'script',optimistic:true,ignoreEval:true});
 const through=scopes.globalScope.through;
 const globals=[...new Set(through.map(ref=>ref.identifier.name))];
 for(const id of globals.filter(id=>forbidden.has(id)))errors.push({rule:'BROWSER_OR_NETWORK_GLOBAL',file:name,identifier:id});
 const free=new Set(through.map(ref=>ref.identifier));
 function walk(n){
  if(!n||typeof n!=='object')return;
  if(n.type==='CallExpression' && n.callee.type==='MemberExpression'){
   const obj=n.callee.object,prop=n.callee.computed?n.callee.property.value:n.callee.property.name;
   if(obj.type==='Identifier' && obj.name==='ks' && free.has(obj))errors.push({rule:'BARE_PLATFORM_CALL',file:name,property:prop});
   if(obj.type==='Identifier' && ['window','globalThis','GameGlobal','self'].includes(obj.name) && free.has(obj) && forbidden.has(prop))errors.push({rule:'GLOBAL_WEB_API',file:name,property:prop});
  }
  if(n.type==='CallExpression' && n.callee.type==='Identifier' && n.callee.name==='require' && name!=='game.js')errors.push({rule:'REQUIRE_OUTSIDE_ENTRY',file:name});
  for(const v of Object.values(n))if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);
 }
 walk(ast);business.push({file:name,freeGlobals:globals});
}
const html=await fs.readFile(path.join(pkg,'index.html'),'utf8');
const previewModules=[...html.matchAll(/<script\s+src="([^"?]+)/g)].map(m=>m[1]);
for(const file of entries.shared)if(!previewModules.includes(file))errors.push({rule:'PREVIEW_ENTRY_MISMATCH',file});
const files=[];async function walkFiles(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())await walkFiles(p);else if(e.isFile())files.push({file:path.relative(pkg,p).split(path.sep).join('/'),bytes:(await fs.stat(p)).size});}}await walkFiles(pkg);
const bytes=list=>list.reduce((s,f)=>s+f.bytes,0),homeBytes=bytes(files.filter(f=>f.file.startsWith('res/home-asset/')));
for(const f of files.filter(f=>/\.(?:png|webp|jpe?g|gif|bmp)$/i.test(f.file))){const {width,height}=await sharp(path.join(pkg,f.file)).metadata();if(width>2048||height>2048)errors.push({rule:'IMAGE_DIMENSION_LIMIT',file:f.file,width,height});}
const cdn=await readProject(root);
const excludedBytes=cdn.cdnBytes+cdn.platformBytes,rawBytes=bytes(files),countedBytes=cdn.mainBytes;
errors.push(...cdn.errors);
const report={passed:errors.length===0,engine:'other',renderer:'Canvas2D',officialValidatorScope:'engine package file presence only; this is an additional independent audit',lockedFilesChecked:Object.keys(locked).length,business,files:files.length,rawBytes,homeBytes,platformExcludedBytes:excludedBytes,countedBytes,mainLimit:cdn.mainLimit,cdn,errors,platformDeviceVerified:false};
if(args.includes('--out'))await fs.writeFile(path.resolve(get('out')),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,business:business.map(x=>x.file)},null,2));process.exitCode=report.passed?0:1;
