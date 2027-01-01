#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import {isEntry} from './cli-entry.mjs';
const moduleName='gameplay/frame-meter.js';
const entry='gameplay/start-canvas2d.js';
const asset=fileURLToPath(new URL('../assets/frame-meter.js',import.meta.url));
const stateFile='frame-meter.json';
const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
const present=async file=>fs.stat(file).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error});
export async function priorMeter(dir){
 const file=path.join(dir,stateFile);
 if(await present(file)){
   const state=await read(file);
   if(state.version!==1||!['trial','confirmed'].includes(state.mode))throw Error('Invalid '+file);
   return state.mode;
 }
 return await present(path.join(dir,'package',moduleName))?'trial':undefined;
}
export function meterMode(config,previous,requested,confirmed){
 if(config!==undefined&&config!=='trial'&&config!=='confirmed')throw Error('Expected frameMeter trial or confirmed');
 if(requested&&requested!=='trial'&&requested!=='confirmed')throw Error('Invalid frame meter mode');
 // A confirmed copy stays clean on a routine rebuild. --frame-meter can
 // explicitly start a new troubleshooting cycle after a new report.
 const mode=requested??(previous==='confirmed'?'confirmed':config??previous);
 if(mode==='confirmed'&&previous!=='confirmed'&&!confirmed)
  throw Error('Keep the meter until the user has verified smooth performance. Only then pass --user-confirmed.');
 return mode;
}
export async function writeMode(dir,mode){
 if(mode)await fs.writeFile(path.join(dir,stateFile),JSON.stringify({version:1,mode,awaitingUserCheck:mode==='trial'},null,2)+'\n');
}
export async function defaultTrial(base){
 // Custom builders may write a fresh manifest into a nested round directory.
 // Only generated conversion workspaces opt in implicitly.
 for(let dir=base;;dir=path.dirname(dir)){
  if(await present(path.join(dir,'.html-to-yoola'))){
   const state=await read(path.join(dir,'conversion.json'));
   return state.defaults?.frameMeter==='trial'?'trial':undefined;
  }
  if(dir===path.dirname(dir))return undefined;
 }
}
export async function verifyMeter(project){
 const mode=await priorMeter(project);
 if(!mode)return;
 const pkg=path.join(project,'package');
 const [g,h,e,exists]=await Promise.all([fs.readFile(path.join(pkg,'game.js'),'utf8'),fs.readFile(path.join(pkg,'index.html'),'utf8'),
    read(path.join(project,'entry-modules.json')),present(path.join(pkg,moduleName))]);
 const n=mode==='trial'?1:0;
 if(Number(exists)!==n||e.shared.filter(f=>f===moduleName).length!==n||g.split(moduleName).length!==n+1||h.split(moduleName).length!==n+1)
    throw Error('Frame meter state does not match the package and its two entry points');
 return mode;
}
export async function attachOrRemove({project,out,mode,confirmed=false}){
 if(!project||!out||!['trial','confirmed'].includes(mode))throw Error('Expected --project, --out and --mode trial|confirmed');
 const src=await fs.realpath(project),dest=path.resolve(out);
 const destReal=path.join(await fs.realpath(path.dirname(dest)),path.basename(dest));
 if(destReal===src||destReal.startsWith(src+path.sep))throw Error('Choose an independent sibling output');
 await fs.access(path.join(src,'.canvas-port-generated'));
 const pkg=path.join(src,'package');
 const [game,html,meta,previous,code,boot]=await Promise.all([
   fs.readFile(path.join(pkg,'game.js'),'utf8'),fs.readFile(path.join(pkg,'index.html'),'utf8'),
   read(path.join(src,'entry-modules.json')),priorMeter(src),fs.readFile(asset),fs.readFile(path.join(pkg,entry),'utf8')
 ]);
 meterMode(undefined,previous,mode,confirmed);
 const assets=await fs.readFile(path.join(pkg,'gameplay/assets.js'),'utf8');
 if(!assets.includes('"engineGlobal":"CanvasPortEngine"')||!meta.shared.includes(entry)||!boot.includes('U.canvasReady')||!boot.includes('host.events'))
   throw Error('Requires a CanvasPort export with the shared frame loop and input host');
 const line='require("./'+moduleName+'");\n',tag='<script src="'+moduleName+'?v=1"></script>';
 const has=meta.shared.includes(moduleName);
 if(has!==game.includes(line)||has!==html.includes(tag)||has!==await present(path.join(pkg,moduleName))||has!==(previous==='trial'))
   throw Error('Frame meter module, entries and project state disagree. Inspect the export before rebuilding.');
 const gameAnchor='require("./'+entry+'");\n';
 const indexAnchor=html.match(/<script src="gameplay\/start-canvas2d\.js(?:\?[^"]*)?"><\/script>/g);
 if(game.split(gameAnchor).length!==2||indexAnchor?.length!==1)throw Error('Ambiguous CanvasPort boot entry');
 const enabled=mode==='trial';
 let nextGame=game.replace(line,''),nextHtml=html.replace(tag,'');
 meta.shared=meta.shared.filter(name=>name!==moduleName);
 if(enabled){
  nextGame=nextGame.replace(gameAnchor,gameAnchor+line);
  nextHtml=nextHtml.replace(indexAnchor[0],indexAnchor[0]+tag);
  meta.shared.splice(meta.shared.indexOf(entry)+1,0,moduleName);
 }
 await fs.mkdir(dest);
 await fs.cp(src,dest,{recursive:true,filter:async file=>{
  if((await fs.lstat(file)).isSymbolicLink())throw Error('Unexpected project symlink '+file);
  return true;
 }});
 const dst=path.join(dest,'package');
 if(enabled)await fs.writeFile(path.join(dst,moduleName),code);
 else if(has)await fs.unlink(path.join(dst,moduleName));
 await Promise.all([fs.writeFile(path.join(dst,'game.js'),nextGame),fs.writeFile(path.join(dst,'index.html'),nextHtml),
  fs.writeFile(path.join(dest,'entry-modules.json'),JSON.stringify(meta,null,2)+'\n'),writeMode(dest,mode)]);
 await verifyMeter(dest);
 return {project:dest,mode,awaitingUserCheck:enabled,requiresReacceptance:true,platformVerified:false};
}
if(isEntry(import.meta)){
 const {values:v}=parseArgs({options:{project:{type:'string'},out:{type:'string'},mode:{type:'string'},'user-confirmed':{type:'boolean'}}});
 console.log(JSON.stringify(await attachOrRemove({project:v.project,out:v.out,mode:v.mode,confirmed:v['user-confirmed']})));
}
