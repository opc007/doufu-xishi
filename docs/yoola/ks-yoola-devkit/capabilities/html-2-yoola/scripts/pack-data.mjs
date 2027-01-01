import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {deflateSync} from 'node:zlib';
// Compress declarative data only. Executable functions remain ordinary JS;
// startup only inflates JSON and never evaluates source text.
const moduleSource=data=>{const encoded=deflateSync(Buffer.from(JSON.stringify(data)),{level:9}).toString('base64');return `import {unpack} from './packed-data.js';const data=unpack(${JSON.stringify(encoded)});`+Object.keys(data).map(k=>`export const ${k}=data.${k};`).join('')+'\n';};
export async function packRuntimeData(directory) {
 const sizes=[],names=['skins.generated.js','skins-2x.generated.js','skins-3x.generated.js'],tables=[],before=[];
 for(const name of names){const p=path.join(directory,name);before.push((await fs.stat(p)).size);tables.push((await import(pathToFileURL(p).href+'?source='+Date.now())).skins);}
 // Keep equal-state density variants adjacent inside the deflate window.
 // Per-density key order and every variant/property are retained verbatim.
 const rows=[],indexes=new Map(),order=tables.map((table,dpr)=>Object.keys(table).map(key=>{let i=indexes.get(key);if(i===undefined){i=rows.length;indexes.set(key,i);rows.push([key,null,null,null]);}rows[i][dpr+1]=table[key];return i;}));
 const shared=moduleSource({rows,order}),facades=names.map((_,i)=>`import {rows,order} from './skins-all.generated.js';export const skins=Object.fromEntries(order[${i}].map(i=>[rows[i][0],rows[i][${i+1}]]));\n`),separate=tables.map(skins=>moduleSource({skins}));
 const interleaved=Buffer.byteLength(shared)+facades.reduce((n,s)=>n+Buffer.byteLength(s),0)<separate.reduce((n,s)=>n+Buffer.byteLength(s),0);
 for(let i=0;i<names.length;i++){const source=interleaved?facades[i]:separate[i];await fs.writeFile(path.join(directory,names[i]),source);sizes.push({file:names[i],before:before[i],after:Buffer.byteLength(source),interleaved,keys:Object.keys(tables[i]).length,variants:Object.values(tables[i]).reduce((n,items)=>n+items.length,0)});}
 if(interleaved){await fs.writeFile(path.join(directory,'skins-all.generated.js'),shared);sizes.push({file:'skins-all.generated.js',before:0,after:Buffer.byteLength(shared),interleaved:true});}
 for(const file of ['data.generated.js','font-metrics.generated.js']){
  const absolute=path.join(directory,file),before=(await fs.stat(absolute)).size,data={...await import(pathToFileURL(absolute).href+'?source='+Date.now())},source=moduleSource(data);
  await fs.writeFile(absolute,source);sizes.push({file,before,after:Buffer.byteLength(source)});
 }
 return sizes;
}
