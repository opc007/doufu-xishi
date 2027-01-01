#!/usr/bin/env node
import {seedNative,renderer as nativeRenderer} from './native-contract.mjs';
import {performancePolicy} from './performance-policy.mjs';
import {parseArgs} from 'node:util';
import {defaultComparison,visualLimit} from '../lib/fidelity/lib/visual-policy.mjs';
import {isEntry} from './cli-entry.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';import {fileURLToPath} from 'node:url';import {localizeAssets} from './localize-assets.mjs';import {resolveDevkit} from './resolve-devkit.mjs';
const skill=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function walk(root){let out=[];for(const e of await fs.readdir(root,{withFileTypes:true})){if(e.name.startsWith('.')||e.name==='node_modules')continue;const p=path.join(root,e.name);if(e.isSymbolicLink())throw Error('Snapshot requires a real local asset, not a symlink: '+p);if(e.isDirectory())out.push(...await walk(p));else if(e.isFile())out.push(p);}return out;}
export async function startConversion({input,out,offline=false,visualProfile='balanced',renderer='native'}){
 if(!['native','compat'].includes(renderer))throw Error('Expected --renderer native or compat');
 const direct=renderer==='native';
 const maxDiffRatio=visualLimit(visualProfile);
 input=await fs.realpath(path.resolve(input));if((await fs.stat(input)).isDirectory())input=path.join(input,'index.html');if(!/\.html?$/i.test(input))throw Error('Provide the actual HTML entry or a directory containing index.html');await fs.access(input);
 const sourceRoot=path.dirname(input),name=path.basename(sourceRoot),version=JSON.parse(await fs.readFile(path.join(skill,'package.json'),'utf8')).version;
 if(!out){const base=path.join(path.dirname(sourceRoot),name+'-Yoola');out=base;for(let n=2;await fs.stat(out).catch(()=>null);n++)out=base+'-'+n;}
 out=path.resolve(out);{let parent=out,tail=[];while(!await fs.stat(parent).catch(()=>null)){tail.unshift(path.basename(parent));parent=path.dirname(parent);}out=path.join(await fs.realpath(parent),...tail);}if(out===sourceRoot||out.startsWith(sourceRoot+path.sep))throw Error('Choose an independent sibling output directory');
 if(await fs.stat(out).catch(()=>null))throw Error('Output exists; read its conversion.json to continue, or choose a fresh directory');
 const original=path.join(out,'source/original'),reference=path.join(out,'source/reference'),candidate=path.join(out,'source/candidate');await fs.mkdir(original,{recursive:true});await fs.mkdir(path.join(out,'reports'),{recursive:true});
 const pending=[input],copied=new Set();
 while(pending.length){const file=pending.shift(),relative=path.relative(sourceRoot,file);if(copied.has(relative))continue;copied.add(relative);const dest=path.join(original,relative);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(file,dest);
  if(!/\.(html?|css|m?js|json)$/i.test(file))continue;
  const text=await fs.readFile(file,'utf8');const paths=[...text.matchAll(/(?:["']|url\(\s*)([^"'<>\s()]+\.(?:html?|css|m?js|json|png|jpe?g|webp|gif|svg|woff2?|ttf|otf|mp3|wav|ogg|m4a|aac|mp4)(?:[?#][^"'<>\s()]*)?)["')]/gi)].map(m=>m[1]);
  for(const rel of paths){if(/^(?:[a-z]+:|\/\/|#)/i.test(rel))continue;const base=file.endsWith('.css')?path.dirname(file):sourceRoot,resolved=path.resolve(base,rel.replace(/^\//,'').split(/[?#]/)[0]);if(!resolved.startsWith(sourceRoot+path.sep))continue;const stat=await fs.stat(resolved).catch(()=>null);if(!stat?.isFile())continue;const first=path.relative(sourceRoot,resolved).split(path.sep)[0];if(first!==path.basename(resolved)&&first!=='node_modules')pending.push(...await walk(path.join(sourceRoot,first)));else pending.push(resolved);}
 }
 const inputs=[];for(const relative of [...copied].sort()){const data=await fs.readFile(path.join(original,relative));inputs.push({path:relative,bytes:data.length,sha256:hash(data)});}
 await fs.writeFile(path.join(out,'reports/source-inputs.json'),JSON.stringify({sourceRoot,entry:path.basename(input),files:inputs},null,2)+'\n');await fs.cp(original,reference,{recursive:true});
 const resources=await localizeAssets({source:reference,offline,report:path.join(out,'reports/resources.json')});await fs.cp(reference,candidate,{recursive:true});
 const diagnostics=[];for(const file of await walk(candidate)){if(!/\.(?:m?js|html?|css)$/i.test(file))continue;const text=await fs.readFile(file,'utf8');for(const [capability,pattern]of [['legacy-network',/\b(?:fetch|XMLHttpRequest|WebSocket)\b/],['web-audio',/\b(?:AudioContext|webkitAudioContext)\b/],['dynamic-script',/\.src\s*=\s*["'][^"']+\.js/],['module-or-worker',/\b(?:import\s|export\s|new\s+Worker)/]])if(pattern.test(text))diagnostics.push({file:path.relative(candidate,file),capability});}
 const devkit=await resolveDevkit({project:sourceRoot,skillRoot:skill}),context={version:1,skillVersion:version,name,input,sourceRoot,entry:path.basename(input),output:out,phase:resources.passed?'adapt-and-record':'localize',resources:{passed:resources.passed,count:resources.count??0},devkit,diagnostics,defaults:{renderer:direct?nativeRenderer:'scene-canvas2d',frameMeter:'trial',preserveGameplay:true,creationMode:'已有包体 - 做快手互动玩法适配',viewport:{width:390,height:844},dprs:[1,2,3],visualProfile,performancePolicy,comparison:{...defaultComparison,profile:visualProfile,maxDiffRatio}},next:(direct?'Fill native-plan.json from original source, implement native/game.js, measure visible rows and build-native before export. ':'Use the scene compiler and review adapters. ')+'Keep the trial FPS meter in interactive builds until the user explicitly confirms smoothness. Set performance budgets before coding. Remeasure any existing release separately. For scene mode only, compare overlayCache auto/off independently of scrollCache. For all renderers report every motion window, first drag, input, memory and hit targets. Measure the first playable build and recheck every rendering change against identical inputs. Reject costly cosmetic gains even within budget. Keep gameplay, legibility, state, touch and per-checkpoint fidelity intact. Use compare-candidates for tradeoffs. Implement adapters and real state hooks, replay flows, verify motion and complete guarded packaging. Initialization alone is not acceptance.'};
 await fs.writeFile(path.join(out,'conversion.json'),JSON.stringify(context,null,2)+'\n');await fs.writeFile(path.join(out,'.html-to-yoola'),'Generated independent conversion workspace. Original snapshot is immutable.\n');
 const template={name,output:'yoola',frameMeter:'trial',engineGlobal:'CanvasPortEngine',engineSettings:{immediateReady:true},modules:[{source:'build/engine.js',destination:'gameplay/engine.js'}],assetRoots:[{source:'source/candidate',prefix:'',destination:'res/Image/game'}],homeAssets:[],resourceOverrides:{}};
 if(direct)await seedNative(out,template);
 else await fs.writeFile(path.join(out,'manifest.template.json'),JSON.stringify(template,null,2)+'\n');
 return context;
}
if(isEntry(import.meta)){
 const {values,positionals}=parseArgs({allowPositionals:true,options:{
  out:{type:'string'},offline:{type:'boolean'},renderer:{type:'string'},'visual-profile':{type:'string'}
 }});
 if(positionals.length!==1)throw Error('Usage: start-conversion.mjs /source/index.html [--out /new/directory] [--offline] [--renderer native|compat] [--visual-profile balanced|performance|strict]');
 const result=await startConversion({input:positionals[0],out:values.out,offline:values.offline,renderer:values.renderer,visualProfile:values['visual-profile']});
 console.log(JSON.stringify(result,null,2));
}
