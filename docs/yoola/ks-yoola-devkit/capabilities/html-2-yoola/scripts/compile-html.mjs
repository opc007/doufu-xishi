#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {parseDocument} from 'htmlparser2';
import {getOuterHTML} from 'domutils';
import {build} from 'esbuild';
import {parse} from 'acorn';
import {checkNativeScript} from './check-upload-source.mjs';
import {transform} from './transform-business.mjs';
import {packRuntimeData} from './pack-data.mjs';
import {lowerRuntime,lowerScenes,sceneTokenizerPlugin} from './lower-scenes.mjs';
const argv=process.argv.slice(2),option=k=>argv[argv.indexOf('--'+k)+1];
if(!argv.includes('--input') || !argv.includes('--out'))throw Error('Usage: compile-html.mjs --input /project/index.html --out /new/build');
const input=path.resolve(option('input')),source=path.dirname(input),out=path.resolve(option('out'));
if(out===source || source.startsWith(out+path.sep))throw Error('Output must not replace the source project');
const materialRoot=argv.includes('--skins')?path.resolve(option('skins')):null;
if(materialRoot){
 if(!(await fs.stat(materialRoot).catch(()=>null))?.isDirectory())throw Error('Explicit material directory does not exist: '+materialRoot);
 const names=await fs.readdir(materialRoot);
 if(!names.some(n=>/^(?:skins(?:-[23]x)?\.generated\.js|font-metrics(?:-[23]x)?\.json)$/.test(n)))throw Error('Explicit material directory contains no material tables or font metrics: '+materialRoot);
}
const runtime=path.join(out,'runtime');
if(await fs.stat(runtime).catch(()=>null))throw Error('Output runtime exists; choose a new output directory');
const self=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
await fs.cp(path.join(self,'assets/runtime'),runtime,{recursive:true});
const markup=await fs.readFile(input,'utf8');
let raw=parseDocument(markup);
// htmlparser2 preserves omitted document elements. Reconstruct browser
// insertion modes only when needed, keeping explicit source documents intact.
const htmlRoot=raw.children.find(node=>node.name==='html');
const normalizedDocument=!['head','body'].every(name=>htmlRoot?.children.some(node=>node.name===name));
if(normalizedDocument){
 const {parse,serialize}=await import('parse5');
 raw=parseDocument(serialize(parse(markup)));
}
const scripts=[],sheets={};let inline=0;
const initial=[],dynamicModules=[];
function rebaseCss(css,key){return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g,(whole,quote,url)=>{if(url.startsWith('/')&&!url.startsWith('//'))return 'url('+JSON.stringify(url.slice(1))+')';if(/^(?:[a-z]+:|\/\/|#)/i.test(url.trim()))return whole;return 'url('+JSON.stringify(path.posix.normalize(path.posix.join(path.posix.dirname(key),url.trim())))+')';});}
function localPath(p){if(/^(?:[a-z]+:|\/\/|\/)/i.test(p))throw Error('Localize external or absolute resource first: '+p);const f=path.resolve(source,p.split(/[?#]/)[0]);if(!f.startsWith(source+path.sep))throw Error('Resource escapes input root: '+p);return f;}
async function scan(n){
 if(n.name==='script'){
   if(n.attribs.type==='module')throw Error('ES module input needs a project adapter/bundling stage');
   const src=n.attribs.src,key=src?src.replace(/^\.\//,'').split(/[?#]/)[0]:'inline-'+inline++;
   const code=src?await fs.readFile(localPath(src),'utf8'):(n.children||[]).map(c=>c.data||'').join('');
   if(/\b(?:fetch|XMLHttpRequest|WebSocket)\b|\b(?:eval|Function)\s*\(/.test(code))throw Error('Unsupported network/dynamic-code dependency in '+key);
   scripts.push({key,original:code,code:transform(code)});initial.push(key);n.remove=true;
 }
 if(n.name==='style'){sheets['inline-style-'+Object.keys(sheets).length]=(n.children||[]).map(c=>c.data||'').join('');n.remove=true;}
 if(n.name==='link' && n.attribs.rel==='stylesheet'){
   const key=n.attribs.href.replace(/^\.\//,'').split(/[?#]/)[0];sheets[key]=rebaseCss(await fs.readFile(localPath(n.attribs.href),'utf8'),key);
 }
 for(const c of n.children||[])await scan(c);
}
for(const n of raw.children)await scan(n);
// Collect only literal local script loads. They remain lazy modules and execute
// through the scene runtime's loader, never eval/Function or a browser element.
for(let i=0;i<scripts.length;i++){
 const ast=parse(scripts[i].original,{ecmaVersion:'latest',sourceType:'script'}),found=new Set();
 const literalPrefix=n=>typeof n?.value==='string'?n.value:n?.type==='BinaryExpression'&&n.operator==='+'?literalPrefix(n.left):'';
 const visit=n=>{if(!n||typeof n!=='object')return;
  if(n.type==='AssignmentExpression'&&n.left?.type==='MemberExpression'&&((!n.left.computed&&n.left.property.name==='src')||n.left.property.value==='src')&&/\.js(?:[?#]|$)/i.test(literalPrefix(n.right)))found.add(literalPrefix(n.right));
  if(n.type==='CallExpression'&&n.callee?.type==='MemberExpression'&&n.callee.property.name==='setAttribute'&&n.arguments[0]?.value==='src'&&typeof n.arguments[1]?.value==='string'&&/\.js(?:[?#]|$)/i.test(n.arguments[1].value))found.add(n.arguments[1].value);
  for(const v of Object.values(n))if(Array.isArray(v))v.forEach(visit);else if(v&&typeof v==='object')visit(v);
 };visit(ast);
 for(const src of found){const key=src.replace(/^\.\//,'').split(/[?#]/)[0];if(scripts.some(s=>s.key===key))continue;const code=await fs.readFile(localPath(src),'utf8');if(/\b(?:fetch|XMLHttpRequest|WebSocket)\b|\b(?:eval|Function)\s*\(/.test(code))throw Error('Unsupported network/dynamic-code dependency in '+key);scripts.push({key,original:code,code:transform(code)});dynamicModules.push(key);}
}

function prune(n){n.children=(n.children||[]).filter(c=>!c.remove);n.children.forEach(prune);}raw.children.forEach(prune);
// Inline style sheets are loaded explicitly; linked sheets are loaded by the
// retained scene tree's link nodes. Neither invokes a browser style engine.
const prelude='const UI=env.ui,GameGlobal=env.global,Device=env.device,Storage=env.storage,StyleOf=env.styleOf,ImageFactory=env.Image,AudioFactory=env.Audio,UiEventFactory=env.Event,Location=env.location,NoDatabase=undefined;';
let sourceCode=`export const initial=${JSON.stringify(initial)};export const modules={\n`;
for(const s of scripts)sourceCode+=`${JSON.stringify(s.key)}:function(env){${prelude}\n${s.code}\n},\n`;
sourceCode+='};\n';
await fs.writeFile(path.join(runtime,'source.generated.js'),sourceCode);
const inlineCss=Object.entries(sheets).filter(([k])=>k.startsWith('inline-style-')).map(([,v])=>v).join('\n');
let scene=raw.children.map(n=>getOuterHTML(n)).join('');
if(inlineCss)scene=scene.replace(/<head([^>]*)>/i,`<head$1><link rel="stylesheet" href="inline.css">`);
if(inlineCss)sheets['inline.css']=inlineCss;
await fs.writeFile(path.join(runtime,'data.generated.js'),`export const html=${JSON.stringify(scene)};export const sheets=${JSON.stringify(sheets)};export const assetFiles=[];\n`);
if(argv.includes('--skins'))for(const name of ['skins.generated.js','skins-2x.generated.js','skins-3x.generated.js']){
 const file=path.join(materialRoot,name);
 if(await fs.stat(file).catch(()=>null))await fs.copyFile(file,path.join(runtime,name));
}
if(argv.includes('--skins')){
 const metrics={normalMetrics:{},lineMetrics:{},textWidths:{}};
 for(const suffix of ['', '-2x','-3x']){
  const file=path.join(materialRoot,`font-metrics${suffix}.json`);
  const data=await fs.readFile(file,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(data){Object.assign(metrics.normalMetrics,data.normalMetrics);Object.assign(metrics.lineMetrics,data.lineMetrics);}
 }
 const widths=await fs.readFile(path.join(materialRoot,'text-widths.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(widths){if(widths.version!==1||widths.completed!==true||widths.errors?.length||!widths.textWidths||typeof widths.textWidths!=='object'||Array.isArray(widths.textWidths))throw Error('Invalid exact text width measurements');for(const [font,table]of Object.entries(widths.textWidths)){if(!font||!table||typeof table!=='object'||Array.isArray(table)||Object.values(table).some(v=>!Number.isFinite(v)||v<0))throw Error('Invalid measured font width table');}metrics.textWidths=widths.textWidths;}
 await fs.writeFile(path.join(runtime,'font-metrics.generated.js'),'export const normalMetrics='+JSON.stringify(metrics.normalMetrics)+',lineMetrics='+JSON.stringify(metrics.lineMetrics)+',textWidths='+JSON.stringify(metrics.textWidths)+';\n');
}
await lowerRuntime(runtime);
const packing=await packRuntimeData(runtime);
await build({entryPoints:[path.join(runtime,'entry.js')],bundle:true,minify:true,format:'iife',globalName:'CanvasPortEngine',platform:'browser',target:'es2020',nodePaths:[path.join(self,'node_modules')],outfile:path.join(out,'engine.js'),footer:{js:'globalThis.CanvasPortEngine=CanvasPortEngine;'},legalComments:'external',plugins:[sceneTokenizerPlugin]});
const bundled=path.join(out,'engine.js');await fs.writeFile(bundled,lowerScenes(await fs.readFile(bundled,'utf8'),{diagnostics:true}));
const issues=checkNativeScript(await fs.readFile(bundled,'utf8'),'engine.js').filter(e=>['DOM_CSS_HTML','BROWSER_MARKUP','BROWSER_GLOBAL','SCRIPT_PARSE'].includes(e.rule));
if(issues.length){
 await fs.writeFile(path.join(out,'source-errors.json'),JSON.stringify({passed:false,issues},null,2));
 throw Error('Unresolved browser dependencies. See source-errors.json: '+JSON.stringify(issues.slice(0,3)));
}
const materialTables=packing.filter(p=>/^skins(?:-[23]x)?\.generated\.js$/.test(p.file)).map(p=>({file:p.file,keys:p.keys,variants:p.variants})),materialFiles=[];
if(materialRoot)for(const file of ['skins.generated.js','skins-2x.generated.js','skins-3x.generated.js','font-metrics.json','font-metrics-2x.json','font-metrics-3x.json','text-widths.json']){const data=await fs.readFile(path.join(materialRoot,file)).catch(e=>{if(e.code==='ENOENT')return null;throw e});if(data)materialFiles.push({file,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}
await fs.writeFile(path.join(out,'compile-report.json'),JSON.stringify({entry:input,normalizedDocument,materialRoot,materialTables,materialFiles,modules:scripts.map(s=>s.key),initial,dynamicModules,sheets:Object.keys(sheets),engineGlobal:'CanvasPortEngine',engineSettings:{immediateReady:true},packing,limitations:['CSS/layout subset; run reference comparisons before acceptance','WebAudio, async loaders, workers, modules and special browser capabilities need explicit adapters']},null,2));
console.log(JSON.stringify({output:out,modules:scripts.length,renderer:'Canvas2D',materialRoot,materialTables,acceptance:'pending pixel/state/input checks'}));
