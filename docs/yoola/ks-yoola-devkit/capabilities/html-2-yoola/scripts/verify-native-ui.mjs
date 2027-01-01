#!/usr/bin/env node
// Offline smoke test. Browser measurement belongs to the reference, never to
// the native UI. The two sides share input coordinates and the original rules.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {execFileSync} from 'node:child_process';
import {PNG} from 'pngjs';
import {smokeFixture} from '../tests/fixtures/native-boot.mjs';
import {unzipSync} from 'fflate';
import {startConversion} from './start-conversion.mjs';
import {buildNative} from './build-native.mjs';
import {read,json,sha} from './native-contract.mjs';
import {startServer} from '../lib/fidelity/server.mjs';
import {loadConfig} from '../lib/fidelity/lib/config.mjs';
import {defaultComparison} from '../lib/fidelity/lib/visual-policy.mjs';

const {values}=parseArgs({options:{out:{type:'string'}}});
if(!values.out)throw Error('Usage: node scripts/verify-native-ui.mjs --out /new/folder');
const out=path.resolve(values.out),src=path.join(out,'reference'),work=path.join(out,'migration'),pkg=path.join(work,'yoola');
await fs.mkdir(out);await fs.mkdir(src);
const run=(s,...args)=>execFileSync(process.execPath,[fileURLToPath(new URL(s,import.meta.url)),...args],{encoding:'utf8'});
const picture=new PNG({width:32,height:32});
for(let i=0;i<32*32;i++)picture.data.set(i%32<16?[40,100,155,255]:[83,178,139,255],i*4);
await fs.writeFile(src+'/symbol.png',PNG.sync.write(picture));
await fs.writeFile(src+'/rules.js','export const next = n => (n * 3 + 1) % 101;');
await fs.writeFile(src+'/index.html',`<!DOCTYPE html><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8">
<style>body{margin:0;background:#f5f3e9;touch-action:none;user-select:none}button{position:absolute;left:20px;top:45px;width:146px;height:56px;border:none;border-radius:0;font:20px sans-serif;color:white;background:#225549}
img{position:absolute;top:54px;left:192px}section{position:absolute;top:145px;left:16px;width:268px;height:240px;overflow:hidden}
div{height:40px;font:18px/40px sans-serif;color:#142c30;padding-left:16px;background:#e1e7e5}div:nth-child(even){background:white}</style>
<button></button><img src="symbol.png"><section></section>
<script type="module">
import {next} from './rules.js';
function value(n){ return n+2; }
const b=document.querySelector('button'),box=document.querySelector('section');
let n=Number(localStorage.getItem('counter')),y;
const update=()=>b.textContent='Score '+n;update();
b.onclick=()=>{n=value(next(n));localStorage.setItem('counter',String(n));update();};
for(let i=0;i<1000;i++){const row=document.createElement('div');row.textContent='Row '+(i+1);box.appendChild(row);}
box.onpointerdown=e=>{y=e.clientY+box.scrollTop;box.setPointerCapture(e.pointerId)};
box.onpointermove=e=>{if(y!==undefined)box.scrollTop=Math.max(0,y-e.clientY-6)};
box.onpointerup=box.onpointercancel=()=>{y=undefined};
window.__fidelity={ready:true,getState:()=>({score:n,top:box.scrollTop})};
</script>`);
await startConversion({input:src,out:work,offline:true});
const plan=await read(work+'/native-plan.json');
plan.logic=[{id:'action',file:'rules.js'},{id:'award',file:'index.html',script:1,symbols:['value']}];
plan.scrollScenes=['rows'];
await json(work+'/native-plan.json',plan);
const manifest=await read(work+'/manifest.json');
manifest.engineSettings.startupImages=['symbol.png'];manifest.homeAssets=['symbol.png'];
await json(work+'/manifest.json',manifest);
await fs.writeFile(work+'/native/game.js',`
import {next} from 'original:action';
import {value} from 'original:award';
import {createScroller} from 'native:scroll';
export function createGame(api){
 const {host,invalidate}=api,scroller=createScroller(api);
 const image=host.images.get('symbol.png');
 let n=Number(host.storageGet('counter')),pressed=false;
 const hit=e=>e.x>=20&&e.x<166&&e.y>=45&&e.y<101;
 return {
  layout(){scroller.configure(240,40000);},
  paint(c,v){
    c.fillStyle='#f5f3e9';c.fillRect(0,0,v.width,v.height);
    c.fillStyle='#225549';c.fillRect(20,45,146,56);
    c.font='20px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='white';c.fillText('Score '+n,93,73);
    c.drawImage(image,192,54);
    c.save();c.beginPath();c.rect(16,145,268,240);c.clip();
    const section=scroller.rows(40,1000);
    c.font='18px sans-serif';c.textAlign='left';
    for(let i=section.first,y=145+section.y;i<section.end;i++,y+=40){
      c.fillStyle=i%2?'white':'#e1e7e5';c.fillRect(16,y,268,40);
      c.fillStyle='#142c30';c.fillText('Row '+(i+1),32,y+20);
    }
    c.restore();
  },
  input(type,e){
    if(type==='start'){
      pressed=hit(e);
      if(e.x>=16&&e.x<284&&e.y>=145&&e.y<385)scroller.start(e.y);
    }else if(type==='move')scroller.move(e.y);
    else if(type==='cancel'){pressed=false;scroller.cancel();}
    else if(type==='end'){
      if(scroller.active)scroller.end(e.y);
      if(pressed&&hit(e)){n=value(next(n));host.storageSet('counter',String(n));invalidate();}
      pressed=false;
    }else return false;
    return true;
  },
  getState:()=>({score:n,top:scroller.offset}),dispose:()=>scroller.cancel()
 };
}
`);
const proof=await buildNative(work);
run('./export-engine.mjs','--config',work+'/manifest.json');
await fs.writeFile(pkg+'/package/creator-checklist.txt','Offline migration fixture only. No platform upload.\n');
run('./audit-package.mjs','--project',pkg,'--out',out+'/audit.json');
const zip=out+'/sample.zip';
run('./build-upload.mjs','--project',pkg,'--out',zip,'--frozen');
const data=unzipSync(await fs.readFile(zip));
assert.equal(sha(data['gameplay/engine.js']),proof.engineSha256);
assert(data['gameplay/frame-meter.js']&&data['game.js']);
const originalIcon=await fs.readFile(src+'/symbol.png');
assert.equal(sha(data[(await read(pkg+'/asset-map.json'))['symbol.png']]),sha(originalIcon));
const nativeBoot=await smokeFixture(data);
const chromiumOptions=process.env.YOOLA_CHROMIUM_BIN?{executablePath:process.env.YOOLA_CHROMIUM_BIN}:{};
const server=await startServer({port:0,artifactsDir:out+'/browser',chromiumOptions}),lab=server.session;
const summary={passed:false,diagnosticOnly:true,nativeBoot,engineSha256:proof.engineSha256,deviceVerified:false,platformVerified:false,renderer:proof.renderer,shared:proof.shared,originalModules:proof.logic.length,originalIcon:true,points:[]};
try{
 for(const [width,height,dpr] of [[360,740,1],[390,844,2],[430,932,3]]){
  const config={name:'Native UI '+dpr,reference:{root:work+'/source/reference',entry:'index.html',ready:'section div'},
    candidate:{root:pkg+'/package',entry:'index.html',ready:'canvas[data-ready=true]'},
    viewport:{width,height,deviceScaleFactor:dpr,isMobile:true},clock:'controlled',seed:178,readyBeforeBoot:true,bootMs:350,
    afterActionMs:120,settleAssets:true,network:{allowedHosts:[]},
    comparison:{...defaultComparison,regions:[{name:'score',x:20,y:45,width:146,height:56,maxDiffRatio:.10}]}};
  const file=out+'/dpr-'+dpr+'.json';await json(file,config);
  await lab.start(await loadConfig(file));
  const check=async(name,score,top)=>{
    await lab.perform({type:'checkpoint',name});
    const p=lab.checkpoints.at(-1),state=p.candidate.state;
    const result={width,height,dpr,name,score:state?.score,top:state?.top,diff:p.metrics.diffRatio,region:p.metrics.regions[0].diffRatio,stateEqual:p.stateEqual,errors:p.runtimeErrors,passed:p.passed};
    summary.points.push(result);console.log(JSON.stringify(result));
    assert.equal(state?.score,score);assert.equal(state?.top,top);
    assert(p.stateEqual&&p.passed&&p.runtimeErrors===0);
  };
  await check('initial',0,0);
  const tap=()=>lab.perform({type:'tap',input:'touch',x:83,y:68});
  await tap();await check('action',3,0);
  const touch=(phase,y)=>lab.perform({type:'touch',phase,x:110,y});
  await touch('start',345);await touch('move',292);await touch('move',213);await touch('cancel',213);
  await check('drag-cancel',3,126);
  await tap();await check('continue',12,126);
  await lab.perform({type:'reload'});await check('restore',12,0);
 }
 summary.passed=true;
}finally{
 await server.close();
 await json(out+'/summary.json',summary);
}
