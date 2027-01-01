#!/usr/bin/env node
// Build-only request trace along an existing, shared coordinate/time route.
import fs from'node:fs/promises';import path from'node:path';import{createHash}from'node:crypto';
import{startServer}from'../lib/fidelity/server.mjs';import{loadConfig,validateFlow}from'../lib/fidelity/lib/config.mjs';
const args=process.argv.slice(2),get=k=>args[args.indexOf('--'+k)+1];
if(!['config','flow','out'].every(k=>args.includes('--'+k)))throw Error('Usage: trace-startup-images.mjs --config compare.json --flow flow.json --out trace.json [--until checkpoint] [--dpr 1|2|3] [--asset-map asset-map.json]');
const out=path.resolve(get('out'));if(await fs.stat(out).catch(()=>null))throw Error('Trace output already exists; preserve previous evidence');
const config=await loadConfig(get('config')),flow=JSON.parse(await fs.readFile(path.resolve(get('flow'))));if(args.includes('--dpr')){const d=Number(get('dpr'));if(![1,2,3].includes(d))throw Error('DPR must be 1/2/3');config.viewport.deviceScaleFactor=d;}
if(flow.timing?.afterActionMs!==undefined)config.afterActionMs=flow.timing.afterActionMs;validateFlow(flow,config);
let steps=flow.steps;if(args.includes('--until')){const i=steps.findIndex(s=>s.type==='checkpoint'&&s.name===get('until'));if(i<0)throw Error('Missing original checkpoint '+get('until'));steps=steps.slice(0,i+1);}
const mapFile=path.resolve(args.includes('--asset-map')?get('asset-map'):path.join(config.candidate.root,'../asset-map.json')),mapping=JSON.parse(await fs.readFile(mapFile));
const report={diagnosticOnly:true,notAcceptanceEvidence:true,completed:false,viewport:config.viewport,flow:path.resolve(get('flow')),flowSha256:createHash('sha256').update(await fs.readFile(path.resolve(get('flow')))).digest('hex'),steps:steps.length,errors:[]},app=await startServer({port:0,artifactsDir:out+'.artifacts'});
try{
 await app.session.start(config);const page=app.session.pages.candidate.page;
 report.includeSpeculativeWarm=args.includes('--all-requests');report.firstPaintOnly=args.includes('--first-paint');await page.evaluate(({all,first})=>{const painter=window.__canvasFull?.painter,host=painter?.host;if(!host?.images)throw Error('Candidate is not the converted Canvas engine');const initial=new Set(host.images.keys()),keys=new Set(),nonLocal={};
 const uses=new Map(),proto=CanvasRenderingContext2D.prototype,drawImage=proto.drawImage;
 const canonical=src=>host.imageKey?host.imageKey(src):src;
 const readBudget=()=>window.__canvasFull.surfaceBudget?.memory();
 let peak=0;
 const sample=()=>{const snapshot=readBudget();if(snapshot)peak=Math.max(peak,snapshot.canvasBytes+snapshot.cacheBytes+snapshot.decodedBytes);};
 sample();
 proto.drawImage=function(image,...values){
   const matrix=this.getTransform();
   const w=Math.abs(values.length===2?image.width:values.at(-2))*Math.hypot(matrix.a,matrix.b);
   const h=Math.abs(values.length===2?image.height:values.at(-1))*Math.hypot(matrix.c,matrix.d);
   const prior=uses.get(image)??{draws:0,maxWidth:0,maxHeight:0};
   prior.draws++;prior.maxWidth=Math.max(prior.maxWidth,w);prior.maxHeight=Math.max(prior.maxHeight,h);uses.set(image,prior);
   return drawImage.call(this,image,...values);
 };
let warming=0,drawing=0,armed=!first;for(const method of ['node','background']){const fn=painter[method];painter[method]=function(...args){drawing++;try{return fn.apply(this,args)}finally{drawing--}}}const draw=painter.draw;painter.draw=function(...args){try{return draw.apply(this,args)}finally{sample();if(first)armed=false}};const warm=painter.warm;painter.warm=function(...args){warming++;try{return warm.apply(this,args)}finally{warming--}};window.__startupRequestTrace={initial,keys,nonLocal,
 finish(){
   proto.drawImage=drawImage;sample();
   const items=[];
   for(const [key,image] of host.images){
     if(/^(?:data:|blob:|[a-z]+:\/\/)/i.test(key))continue;
     const v=uses.get(image);
     items.push({key,width:image.width,height:image.height,rgbaBytes:image.width*image.height*4,
       preloaded:initial.has(key),draws:v?.draws??0,maxWidth:v?.maxWidth??0,maxHeight:v?.maxHeight??0,
       oversize:!!v && image.width>v.maxWidth*2 && image.height>v.maxHeight*2});
   }
   return {items,peakSampledBytes:peak,end:readBudget(),scope:'after ready, observed drawImage only; estimate, not measured device RAM'};
 },arm(){armed=true}};for(const method of['image','getImage']){const original=host[method];if(typeof original!=='function')continue;host[method]=function(src,...rest){if(armed&&(all||drawing>0&&!warming)&&typeof src==='string'&&src&&!initial.has(canonical(src))){if(/^(?:data:|blob:|[a-z]+:\/\/)/i.test(src)){const kind=src.split(':')[0];nonLocal[kind]=(nonLocal[kind]??0)+1}else keys.add(canonical(src))}return original.call(this,src,...rest)}}},{all:report.includeSpeculativeWarm,first:report.firstPaintOnly});
 for(const step of steps){if(report.firstPaintOnly&&!['wait','checkpoint'].includes(step.type))await page.evaluate(()=>window.__startupRequestTrace.arm());await app.session.perform(step);}
 await page.evaluate(()=>window.__canvasFull.settleAssets());
 const trace=await page.evaluate(()=>{const t=window.__startupRequestTrace,h=window.__canvasFull.painter.host,U=window.AIGCUtils,p=U.CanvasPort,regions=p.imageRegionsPacked?window[p.engineGlobal].decodeAssetMap(p.imageRegionsPacked):{},physical=src=>regions[src]?[regions[src].src]:p.imageTiles?.[src]?p.imageTiles[src].parts.flatMap(part=>physical(part.src)):[src];return{usage:t.finish(),initial:t.initial.size,nonLocal:t.nonLocal,images:[...t.keys].map(key=>{const image=h.images.get(key),destination=U.resolveAsset(key);return{key,destination,resourceFiles:[...new Set(physical(destination))],loaded:!!image,width:image?.width,height:image?.height}})}});
 report.usage=trace.usage;report.initialImages=trace.initial;report.nonLocalRequests=trace.nonLocal;report.images=[];
 const resources=new Map();for(const image of trace.images){if(mapping[image.key]!==image.destination||!image.loaded||![image.width,image.height].every(v=>Number.isInteger(v)&&v>0))throw Error('Missing registered/decoded traced image: '+image.key);let bytes=0;for(const destination of image.resourceFiles){if(!resources.has(destination)){const file=path.resolve(config.candidate.root,destination),rel=path.relative(config.candidate.root,file);if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('Mapped image outside package');const data=await fs.readFile(file);resources.set(destination,{destination,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}bytes+=resources.get(destination).bytes;}report.images.push({...image,bytes,decodedBytes:image.width*image.height*4});}
 report.resourceFiles=[...resources.values()];report.keys=report.images.map(i=>i.key);const ratio=config.viewport.deviceScaleFactor,density=ratio>2?3:ratio>1?2:1;report.engineSettings={startupImages:{[config.viewport.width+'x'+config.viewport.height+'@'+density]:report.keys}};report.requestBytes=report.resourceFiles.reduce((n,i)=>n+i.bytes,0);report.decodedBytes=report.images.reduce((n,i)=>n+i.decodedBytes,0);report.decodedScope='Logical image rasters; temporary tile/atlas surfaces and renderer caches are additional memory.';report.checkpoints=app.session.checkpoints.map(c=>({name:c.name,passed:c.passed,diff:c.metrics.diffRatio,stateEqual:c.stateEqual,runtimeErrors:c.runtimeErrors}));report.rawReport=path.join(app.session.outputDir,'report.json');report.diagnostics=app.session.diagnostics;
 if(Object.values(report.diagnostics).flat().some(d=>d.kind!=='warning'))throw Error('Runtime errors during startup request trace');report.completed=true;
}catch(e){report.errors.push(String(e.stack||e));process.exitCode=1;}finally{await app.close();await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2));console.log(JSON.stringify({completed:report.completed,images:report.images?.length,requestBytes:report.requestBytes,decodedBytes:report.decodedBytes,errors:report.errors,out}));}
