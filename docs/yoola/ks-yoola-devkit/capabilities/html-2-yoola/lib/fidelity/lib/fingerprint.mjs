import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const hash=data=>createHash('sha256').update(data).digest('hex');
export async function fingerprintBuild(root){
 root=path.resolve(root);
 const files=[],media=[];
 async function walk(dir){
  for(const e of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   if(e.name.startsWith('.')||e.name==='node_modules')continue;
   const p=path.join(dir,e.name),file=path.relative(root,p).split(path.sep).join('/');
   if(e.isDirectory()){await walk(p);continue}
   if(!e.isFile())continue;
   const runtime=/\.(?:m?js|html?|css)$/i.test(e.name);
   if(!runtime&&!file.startsWith('res/')&&!/^(game|project\.config)\.json$/.test(file))continue;
   const entry={file,sha256:hash(await fs.readFile(p))};
   (runtime?files:media).push(entry);
  }
 }
 await walk(root);
 // Only include the digest of the full asset list in each screenshot report.
 const mediaSha256=hash(JSON.stringify(media));
 return {algorithm:'sha256',scope:'runtime HTML/CSS/JS, game configuration and res/ contents',files,mediaSha256,mediaCount:media.length,sha256:hash(JSON.stringify({files,mediaSha256}))};
}
