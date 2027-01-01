import {animatedImage} from './animated-image.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {PNG} from 'pngjs';
import sharp from 'sharp';
export async function splitImages(pkg){
 const tiles={};
 async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){
  const file=path.join(dir,e.name);if(e.isDirectory()){await walk(file);continue;}
  if(!/\.(?:png|webp|jpe?g|gif|bmp)$/i.test(e.name))continue;
  const meta=await sharp(file).metadata(),{width,height}=meta;
  if(width<=2048&&height<=2048)continue;
  if(await animatedImage(file,meta))throw Error('Animated image needs a frame-aware adapter before tiling: '+file);
  const bytes=await sharp(file).png().toBuffer();
  const image=PNG.sync.read(bytes),parts=[];
  for(let y=0;y<height;y+=2048)for(let x=0;x<width;x+=2048){
   const part=new PNG({width:Math.min(2048,width-x),height:Math.min(2048,height-y)});
   PNG.bitblt(image,part,x,y,part.width,part.height,0,0);
   const target=file.replace(/\.[^.]+$/,`-tile-${x}-${y}.png`);
   await fs.writeFile(target,PNG.sync.write(part));
   parts.push({src:path.relative(pkg,target).split(path.sep).join('/'),x,y});
  }
  tiles[path.relative(pkg,file).split(path.sep).join('/')]={width,height,parts};await fs.unlink(file);
 }}
 if(await fs.stat(path.join(pkg,'res')).catch(()=>null))await walk(path.join(pkg,'res'));
 return tiles;
}
