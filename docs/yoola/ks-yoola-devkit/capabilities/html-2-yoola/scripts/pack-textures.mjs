import {animatedImage} from './animated-image.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {PNG} from 'pngjs';
// Shelf packing changes storage only. RGBA bytes are copied without blending,
// scaling or quantization; runtime crops at integer source coordinates.
export async function packTextures(pkg,folders=[],protectedImages=new Set()){
 const regions={};
 for(const folder of folders){
  if(!/^res\/Image\//.test(folder)||folder.includes('\\')||folder.split('/').includes('..'))throw Error('textureAtlases must be under res/Image/');
  const directory=path.join(pkg,folder),items=[];
  for(const name of await fs.readdir(directory))if(/\.png$/i.test(name)){
   const file=path.join(directory,name);
   if(protectedImages.has(path.relative(pkg,file).split(path.sep).join('/')))continue;
   const meta=await sharp(file).metadata(),{width,height}=meta;
   if(await animatedImage(file,meta))continue;
   if(width>2048||height>2048)throw Error('Split oversized images before packing: '+file);
   items.push({file,width,height});
  }
  items.sort((a,b)=>b.height-a.height||b.width-a.width||a.file.localeCompare(b.file));
  const pages=[];
  for(const item of items){
   let target;
   for(const page of pages){
    for(const row of page.rows)if(item.height<=row.height&&row.width+item.width<=2048){target={page,row};break;}
    if(target)break;
    if(page.height+item.height<=2048){const row={y:page.height,width:0,height:item.height};page.height+=item.height;page.rows.push(row);target={page,row};break;}
   }
   if(!target){const row={y:0,width:0,height:item.height},page={rows:[row],height:item.height,items:[]};pages.push(page);target={page,row};}
   const {page,row}=target;page.items.push({...item,x:row.width,y:row.y});row.width+=item.width;
  }
  const output='res/Image/atlases/'+path.basename(folder);await fs.mkdir(path.join(pkg,output),{recursive:true});
  for(const [index,page]of pages.entries()){
   const width=Math.max(...page.rows.map(r=>r.width)),atlas=new PNG({width,height:page.height});
   const src=output+'/'+String(index).padStart(3,'0')+'.png';
   for(const item of page.items){
    const im=PNG.sync.read(await fs.readFile(item.file));PNG.bitblt(im,atlas,0,0,item.width,item.height,item.x,item.y);
    regions[path.relative(pkg,item.file).split(path.sep).join('/')]={src,x:item.x,y:item.y,width:item.width,height:item.height};
   }
   await fs.writeFile(path.join(pkg,src),PNG.sync.write(atlas,{deflateLevel:6}),{flag:'wx'});
  }
  for(const item of items)await fs.unlink(item.file);
 }
 return regions;
}
