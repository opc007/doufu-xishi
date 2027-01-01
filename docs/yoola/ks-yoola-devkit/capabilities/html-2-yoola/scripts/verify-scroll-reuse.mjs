#!/usr/bin/env node
// Offline, portable control experiment. No site login or platform upload.
import {chromium} from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import {isEntry} from './cli-entry.mjs';
const run=promisify(execFile);
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const token=()=> 'n'+randomBytes(5).toString('hex');
function fixture(kind) {
  const [scroller,line,heading,name,live]=[token(),token(),token(),token(),token()];
  const page=kind==='page',panel=kind==='panel',short=kind==='small';
  const length=short?3:panel?68:90;
  const rows=Array.from({length},(_,i)=>'<button class="'+line+'" id="'+name+i+'"><span>Item '+i+'</span></button>').join('');
  const contents='<header class="'+heading+'">Live controls</header>'+
    (panel?'<div>'+rows+'</div>':rows)+(kind==='mixed'?'<canvas id="'+live+'" width="70" height="32"></canvas>':'')+
    '<footer>End</footer>';
  const tag=panel?'aside':'section';
  const body=page?contents:'<'+tag+' id="'+scroller+'">'+contents+'</'+tag+'>';
  const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+
    '*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:#edf3ef}body{font:14px/18px Arial}'+
    '#'+scroller+'{overflow-y:auto;background:#ffffff;'+(page?'':'width:298px;height:338px;margin:11px;border-radius:9px;')+(panel?'position:fixed;left:8px;top:18px;z-index:2;':'')+'}'+
    '.'+heading+'{height:30px;position:sticky;top:0;z-index:5;color:white;background:#243654}'+
    '.'+line+'{display:block;width:100%;text-align:left;padding:4px 10px;border:0;color:#142536;background:#faf9ec;height:37px;font:14px/18px Arial}'+
    '.'+line+':nth-child(3n){background:#dfece8}footer{height:22px;position:sticky;bottom:0;z-index:3;color:#323232;background:#f2dcac}'+
    '</style></head><body'+(page?' id="'+scroller+'"':'')+'>'+body+
    '<script>var chosen="";document.addEventListener("click",e=>{const button=e.target.closest("button");if(button)chosen=button.id});window.__fidelity={getState:()=>chosen};</script></body></html>';
  return {html,selectors:{scroller,name,live}};
}
async function evaluate({kind,selectors,ratio}) {
  const make=()=>{const c=document.createElement('canvas');c.width=1;c.height=1;return c;};
  const instances=[];
  for(const off of [true,false]) {
    const screen=make(), ctx=screen.getContext('2d'), callbacks=new Map();
    let now=0,seq=0;const counts={texts:0,blits:0};
    for (const [method,key] of [['fillText','texts'],['drawImage','blits']]) {
      const fn=ctx[method];ctx[method]=function(...args){counts[key]++;return fn.apply(this,args)};
    }
    const host={canvas:screen,makeCanvas:make,size:()=>({width:360,height:610,dpr:ratio}),now:()=>now,
      frame:fn=>{callbacks.set(++seq,fn);return seq},cancelFrame:i=>callbacks.delete(i),bind:events=>host.events=events};
    const engine=await window.CanvasPortEngine.start(host,{immediateReady:true,preloadImages:false,renderProfile:{scrollCache:off?'off':'auto'}});
    const node=engine.tree.byId(selectors.scroller);
    const tick=(count=1)=>{for(let i=0;i<count;i++){
      now+=16;const batch=[...callbacks.values()];callbacks.clear();batch.forEach(fn=>fn(now));
    }};
    const sample=()=>{counts.texts=counts.blits=0;engine.draw();return {data:ctx.getImageData(0,0,screen.width,screen.height).data,texts:counts.texts,blits:counts.blits}};
    instances.push({engine,host,node,tick,sample,callbacks});
  }
  const [base,cached]=instances;
  let worst=0,changed=0;
  const record={kind,ratio,checks:[],hitProbes:0,initial:{class:cached.node.name,content:cached.node.contentHeight,viewport:cached.node.box.height},liveText:0,cachedText:0};
  function compare(stage,count=false){
    const [a,b]=instances.map(i=>i.sample());let peak=0,delta=0;
    for(let j=0;j<a.data.length;j++){
      const d=Math.abs(a.data[j]-b.data[j]);if(d>peak)peak=d;if(d>2)delta++;
    }
    if(count){record.liveText+=a.texts;record.cachedText+=b.texts;}
    worst=Math.max(worst,peak);changed+=delta;
    // Keep raw channel error counts including anti-aliased edges. The two
    // raster paths may round an edge differently after transparent composition.
    let pixels=0;
    for(let i=0;i<a.data.length;i+=4){
      if(Math.abs(a.data[i]-b.data[i])>2 || Math.abs(a.data[i+1]-b.data[i+1])>2 ||
         Math.abs(a.data[i+2]-b.data[i+2])>2 || Math.abs(a.data[i+3]-b.data[i+3])>2)pixels++;
    }
    record.checks.push({stage,peak,delta,pixels,ratio:pixels/(a.data.length/4),at:cached.node.scrollTop,base:a.texts,cached:b.texts,blits:b.blits});
    const box=cached.node.rect();
    for(let y=2;y<box.height;y+=13){
      const hits=instances.map(i=>i.engine.painter.hit(box.x+60,box.y+y)?.closest('button')?.id);
      if(hits[0]!==hits[1])throw Error('Different row at '+stage+' Y='+y);
      record.hitProbes++;
    }
    if(base.node.scrollTop!==cached.node.scrollTop)throw Error('Scroll position changed: '+stage);
  }
  function offset(y) {
    for(const i of instances){i.node.scrollTop=y;i.tick(18);}
  }
  instances.forEach(i=>i.tick(18));
  compare('initial');
  const max=Math.max(0,cached.node.scrollHeight-cached.node.clientHeight);
  if(kind!=='small'){
    if(max<500)throw Error('Expected a long page: '+JSON.stringify(record.initial));
    for(const y of [32,88,159,313,Math.floor(max/2),max,0]){offset(y);compare('offset-'+y,true);}
    offset(13.25);compare('fractional');
    offset(0);
    const pos=cached.node.rect(),x=pos.x+50,y=pos.y+222;
    for(const {host,tick} of instances){host.events.start({x,y});tick();host.events.move({x,y:y-84});tick();host.events.cancel({x,y:y-84});tick(20);}
    compare('gesture');
    if(cached.node.scrollTop<=0)throw Error('Gesture did not move content');
    for(const i of instances){
      const {host,tick}=i;host.events.start({x,y});host.events.end({x,y});tick(8);
    }
    const selected=instances.map(i=>i.engine.global.__fidelity.getState());
    if(!selected[0]||selected[0]!==selected[1])throw Error('Hit testing diverged '+JSON.stringify(selected));
    record.hitTest=true;
    const old=cached.sample().data;
    for(const i of instances){
      const target=i.engine.tree.byId(selected[0]);
      target.text='Changed entry';target.paint.backgroundColor='#872b4d';i.tick(20);
    }
    if(!cached.sample().data.some((v,i)=>old[i]!==v))throw Error('Mutation did not become visible');
    compare('updated');
    if(kind==='mixed'){
      offset(max);
      const before=cached.sample().data;
      for(const i of instances){
        const c=i.engine.tree.byId(selectors.live).getContext('2d');
        c.fillStyle='#f00';c.fillRect(0,0,70,32);i.tick(2);
      }
      compare('live-canvas');
      if(!cached.sample().data.some((v,i)=>before[i]!==v))throw Error('Live canvas was frozen');
    }
    for(const i of instances){i.host.onVisibility(true);i.tick(4);}
    if(cached.engine.scrollCache.stats.bytes)throw Error('Hidden cache retained');
    for(const i of instances){i.host.onVisibility(false);i.tick(22);}
    compare('restore');
  }
  record.stats={...cached.engine.scrollCache.stats};
  if(kind!=='small' && !record.stats.bytes)throw Error('No reusable tiles '+JSON.stringify(record));
  cached.host.memoryPressure();cached.tick(5);compare('memory');
  if(cached.engine.scrollCache.stats.bytes)throw Error('Memory warning retained data');
  for(const i of instances){if(i.engine.tree.errors.length)throw Error(String(i.engine.tree.errors[0]));i.engine.dispose();}
  return {...record,worst,changed};
}
export async function verifyScroll(out,ratios=[1,2,3]){
  const options={headless:true,chromiumSandbox:true};
  if(process.env.LAB_BROWSER_CHANNEL)options.channel=process.env.LAB_BROWSER_CHANNEL;
  else if(!await fs.stat(chromium.executablePath()).catch(e=>{if(e.code!=='ENOENT')throw e;return null}))options.channel='chrome';
  const browser=await chromium.launch(options);
  const report={diagnosticOnly:true,deviceVerified:false,browser:browser.version(),results:[]};
  try{
    for(const kind of ['page','panel','mixed','small']){
      const dir=path.join(out,kind),{html,selectors}=fixture(kind);
      await fs.mkdir(dir,{recursive:true});
      const input=path.join(dir,'source.html');await fs.writeFile(input,html);
      await run(process.execPath,[path.join(root,'scripts/compile-html.mjs'),'--input',input,'--out',path.join(dir,'build')]);
      const page=await browser.newPage();
      try{
        await page.addScriptTag({path:path.join(dir,'build/engine.js')});
        for(const ratio of ratios){
          const r=await page.evaluate(evaluate,{kind,selectors,ratio});
          report.results.push(r);
          // A full-frame bound much tighter than the normal conversion target.
          assert(r.checks.every(c=>c.ratio<=.001 && c.peak<=96),JSON.stringify(r));
          if(kind==='small')assert.equal(r.stats.builds,0);
          else {assert(r.stats.hits>0);assert(r.cachedText<r.liveText/2);}
        }
      }finally{await page.close()}
    }
    report.passed=true;
  }finally{await browser.close();await fs.writeFile(path.join(out,'scroll-check.json'),JSON.stringify(report,null,2));}
  return report;
}
if(isEntry(import.meta)){
 const args=process.argv.slice(2);
 if(!args.includes('--out'))throw Error('Usage: node scripts/verify-scroll-reuse.mjs --out /new/results');
 const report=await verifyScroll(path.resolve(args[args.indexOf('--out')+1]));
 console.log(JSON.stringify(report.results.map(r=>[r.kind,r.ratio,r.stats.hits,r.liveText,r.cachedText,r.worst])));
}
