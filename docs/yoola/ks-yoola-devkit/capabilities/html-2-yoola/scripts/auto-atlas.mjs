import {animatedImage} from './animated-image.mjs';
// Operates only on generated projects or private staging copies. Never edit the
// source game's files. New crops are checked after encoding, before substitution.
import fs from 'node:fs/promises';
import path from 'node:path';
import {deflateSync,inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {withMedia} from './media-host.mjs';
import {inventory,measure,projectPolicy} from './cdn-budget.mjs';

const field='window.AIGCUtils.CanvasPort.imageRegionsPacked=';
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
const order=(a,b)=>a.localeCompare(b,'en')||(a<b?-1:a>b?1:0);
const json=async file=>JSON.parse(await fs.readFile(file,'utf8'));
const save=(file,value)=>fs.writeFile(file,JSON.stringify(value,null,2)+'\n');
function readState(table){
  // Read only the known JSON fields of our own exporter, never execute game JS.
  const port=table.match(/;U\.CanvasPort=(\{.*?\});U\.resolveAsset=/s);
  const tiles=table.match(/^window\.AIGCUtils\.CanvasPort\.imageTiles=(\{.*\});$/m);
  if(!port||!tiles)throw Error('Unknown asset registry format. Re-export with export-engine.mjs.');
  const i=table.indexOf(field);
  const previous=i<0?{}:JSON.parse(inflateSync(Buffer.from(JSON.parse(table.slice(i+field.length).trim().replace(/;$/,'')),'base64'),{maxOutputLength:64*1024*1024}));
  return {settings:JSON.parse(port[1]).settings,tiles:JSON.parse(tiles[1]),previous,base:(i<0?table:table.slice(0,i)).trimEnd()};
}

function layout(items,max){
  const pages=[];
  for(const item of items){
    if(item.width>max||item.height>max)continue;
    let page=pages.find(p=>p.rows.some(r=>r.width+item.width<=max&&r.height>=item.height)||p.height+item.height<=max);
    if(!page){page={height:0,rows:[],items:[]};pages.push(page);}
    let row=page.rows.find(r=>r.width+item.width<=max&&r.height>=item.height);
    if(!row){row={y:page.height,width:0,height:item.height};page.rows.push(row);page.height+=item.height;}
    page.items.push({...item,x:row.width,y:row.y});row.width+=item.width;
  }
  return pages;
}
async function parallel(items,concurrency,run){
  const results=[];let next=0;
  const workers=Array.from({length:Math.min(concurrency,items.length)},async()=>{
    while(next<items.length){const i=next++;results[i]=await run(items[i],i);}
  });
  const failed=(await Promise.allSettled(workers)).find(v=>v.status==='rejected');
  if(failed)throw failed.reason;
  return results;
}
async function encodePage(page,stem,compact){
  if(page.items.length<(compact?2:4))return;
  const width=Math.max(...page.rows.map(r=>r.width)),height=page.height;
  const pixels=Buffer.alloc(width*height*4);
  for(const item of page.items){
    const rgba=await sharp(item.file).toColourspace('srgb').ensureAlpha().raw().toBuffer();
    const line=item.width*4;
    if(rgba.length!==line*item.height)throw Error('Unexpected decoded size: '+item.key);
    item.digest=hash(rgba);
    for(let y=0;y<item.height;y++)rgba.copy(pixels,((item.y+y)*width+item.x)*4,y*line,(y+1)*line);
  }
  const raw={width,height,channels:4},input=()=>sharp(pixels,{raw});
  let src=stem+'.webp',bytes=await input().webp({lossless:true,exact:true,effort:2,quality:100,alphaQuality:100}).toBuffer();
  let decoded=await sharp(bytes).ensureAlpha().raw().toBuffer();
  if(!decoded.equals(pixels)){
    if(!compact)return;
    src=stem+'.png';bytes=await input().png({compressionLevel:9}).toBuffer();
    decoded=await sharp(bytes).ensureAlpha().raw().toBuffer();
    if(!decoded.equals(pixels))throw Error('Atlas re-decode mismatch: '+src);
  }
  const oldBytes=page.items.reduce((n,i)=>n+i.bytes,0);
  if(compact?(page.items.length<6&&bytes.length>oldBytes*2):bytes.length>oldBytes*1.2)return;
  const checks=page.items.map(({key,x,y,width:w,height:h,digest})=>{
    const cropped=createHash('sha256');
    for(let r=0;r<h;r++){
      const start=((y+r)*width+x)*4;
      cropped.update(decoded.subarray(start,start+w*4));
    }
    if(cropped.digest('hex')!==digest)throw Error('Atlas crop mismatch: '+key);
    return {key,region:{src,x,y,width:w,height:h},rgbaSha256:digest};
  });
  return {src,bytes,oldBytes,checks};
}
export async function optimizeProject(root,options){
  const pkg=path.join(root,'package'),tableFile=path.join(pkg,'gameplay/assets.js');
  const config=options??await projectPolicy(root);
  const {files,game,issues,mediaHost}=await inventory(pkg);
  const before=withMedia(measure(files,game,config,issues),mediaHost);
  const report={before,after:before,changed:false,packedTextures:0,addedPages:0,passes:[]};
  if(!before.needsOptimization||!config.autoAtlas)return report;
  if(before.errors.some(e=>!['CDN_ESTIMATED_OVERFLOW','SDK_ZIP_ENTRY_CAPACITY'].includes(e.rule)))return report;
  if(!files.has('gameplay/assets.js')||!files.has('gameplay/engine.js')||
     !(await fs.readFile(path.join(pkg,'gameplay/engine.js'),'utf8')).includes('decodeAssetMap')||
     !files.has('gameplay/start-canvas2d.js')||
     !(await fs.readFile(path.join(pkg,'gameplay/start-canvas2d.js'),'utf8')).includes('imageRegionsPacked')){
    report.skipped='No compatible CanvasPort region decoder. Keep standalone assets.';return report;
  }
  const {base,previous,settings,tiles}=readState(await fs.readFile(tableFile,'utf8'));
  const mapping=await json(path.join(root,'asset-map.json'));
  const resources=await json(path.join(root,'resource-files.json'));
  const registered=new Set(Object.values(mapping)),physical=new Set(resources);
  const keys=Object.values(settings?.startupImages??{}).flat();
  const protectedPaths=new Set(keys.map(k=>mapping[k]??k));
  report.startupPaths=protectedPaths.size;
  for(const tile of Object.values(tiles))for(const part of tile.parts)protectedPaths.add(part.src);
  for(const [key,r] of Object.entries(previous)){
    if(!files.has(r.src))throw Error('Missing existing atlas page: '+r.src);
    protectedPaths.add(r.src);protectedPaths.add(key);
  }
  const groups=new Map(),used=new Set(files.keys());
  for(const [key,bytes] of files){
    if(!key.startsWith('res/Image/')||!/\.(png|webp)$/i.test(key)||!registered.has(key)||
       !physical.has(key)||protectedPaths.has(key)||before.parts.some(p=>key.startsWith(p.root)))continue;
    const dir=path.posix.dirname(key);
    if(!groups.has(dir))groups.set(dir,[]);
    groups.get(dir).push({file:path.join(pkg,key),key,bytes});
  }
  const sorted=[...groups].filter(([,items])=>items.length>1).sort((a,b)=>b[1].length-a[1].length||order(a[0],b[0]));
  const regions={...previous},proof=[],accepted=[];
  let nextTable,inventoryNow=new Map(files);
  const temp=await fs.mkdtemp(path.join(root,'.atlas-'));
  try{
    for(const [dir,items] of sorted){
      if(!report.after.needsOptimization)break;
      const decoded=await parallel(items,12,async item=>{
        const {width,height,pages=1,orientation=1,depth,format}=await sharp(item.file).metadata();
        if(await animatedImage(item.file,{pages,format})||orientation!==1||depth!=='uchar'||!['webp','png'].includes(format)||!width||!height)return;
        return {...item,width,height};
      });
      const candidates=decoded.filter(Boolean).sort((a,b)=>b.height-a.height||b.width-a.width||order(a.key,b.key));
      // Large fresh sets get a size-conscious pass. Dense packing on the
      // remainder reuses the same runtime and preserves any older atlas pages.
      const passes=candidates.length>config.maxCdnFiles&&!Object.keys(previous).length?[1536,1280]:[1280];
      for(const max of passes){
        if(!report.after.needsOptimization)break;
        const pages=layout(candidates.filter(i=>!regions[i.key]),max);
        const prefix=max===1536?'res/Image/atlas-canvas':'res/Image/extra';
        let folder=prefix,num=1;
        while([...used].some(k=>k===folder||k.startsWith(folder+'/'))||before.parts.some(p=>(folder+'/').startsWith(p.root))){
          if(before.parts.some(p=>prefix.startsWith(p.root)))throw Error('Atlas output conflicts with a subpackage');
          folder=prefix+'-'+num++;
        }
        const output=await parallel(pages,4,async(page,index)=>{
          const result=await encodePage(page,folder+'/'+String(index).padStart(4,'0'),max===1280);
          if(!result)return;
          const dest=path.join(temp,result.src);
          await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,result.bytes);
          return {...result,sha256:hash(result.bytes),bytes:result.bytes.length};
        });
        const batch=output.filter(Boolean);
        if(!batch.length)continue;
        const proposed={...regions},nextFiles=new Map(inventoryNow);
        for(const {src,bytes,checks} of batch){
          nextFiles.set(src,bytes);
          for(const {key,region} of checks){proposed[key]=region;nextFiles.delete(key);}
        }
        const ordered=Object.fromEntries(Object.entries(proposed).sort(([a],[b])=>order(a,b)));
        const encoded=deflateSync(Buffer.from(JSON.stringify(ordered)),{level:9}).toString('base64');
        const table=base+'\n\n'+field+JSON.stringify(encoded)+';\n';
        nextFiles.set('gameplay/assets.js',Buffer.byteLength(table));
        const after=withMedia(measure(nextFiles,game,config),mediaHost);
        if(after.cdnCount>=report.after.cdnCount||after.estimate.estimatedMainBytes>=report.after.estimate.estimatedMainBytes)continue;
        for(const page of batch){
          used.add(page.src);accepted.push(page);
          for(const row of page.checks){regions[row.key]=row.region;proof.push(row);}
        }
        inventoryNow=nextFiles;nextTable=table;report.after=after;
        report.passes.push({dir,max,pages:batch.length,remainingCdnFiles:after.cdnCount});
      }
    }
    if(!accepted.length){report.skipped='No eligible lossless packing improves the estimated budget.';return report;}
    for(const {src} of accepted){
      const dest=path.join(pkg,src);
      await fs.mkdir(path.dirname(dest),{recursive:true});
      await fs.copyFile(path.join(temp,src),dest,fs.constants.COPYFILE_EXCL);
    }
    const newFiles=[...new Set([...resources.filter(k=>!regions[k]),...Object.values(regions).map(r=>r.src)])];
    await save(path.join(root,'atlas-map.json'),regions);
    await save(path.join(root,'resource-files.json'),newFiles);
    const optional=async(name,fallback)=>json(path.join(root,name)).catch(e=>{if(e.code!=='ENOENT')throw e;return fallback;});
    const hashes=await optional('atlas-integrity.json',{});
    for(const page of accepted)hashes[page.src]=page.sha256;
    await save(path.join(root,'atlas-integrity.json'),hashes);
    const priorProof=await optional('atlas-proof.json',[]);
    await save(path.join(root,'atlas-proof.json'),[...priorProof,...proof]);
    await fs.writeFile(tableFile,nextTable);
    for(const {key} of proof)await fs.unlink(path.join(pkg,key));
    const {files:actual,issues:invalid}=await inventory(pkg);
    if(invalid.length||actual.size!==inventoryNow.size||[...actual].some(([k,n])=>inventoryNow.get(k)!==n))throw Error('Atlas output inventory mismatch');
    return {...report,changed:true,packedTextures:proof.length,addedPages:accepted.length,
      rgbaVerified:proof.length,originalBytes:accepted.reduce((n,v)=>n+v.oldBytes,0),
      atlasBytes:accepted.reduce((n,v)=>n+v.bytes,0),totalRegions:Object.keys(regions).length};
  }finally{await fs.rm(temp,{recursive:true,force:true});}
}
