// Some libpng builds expose APNG as a single frame. Its acTL chunk is
// required before IDAT. Read chunk boundaries, not strings in the image data.
import fs from 'node:fs/promises';
export async function animatedImage(file,meta){
  if(meta.pages>1)return true;
  if(meta.format!=='png')return false;
  const data=Buffer.isBuffer(file)?file:await fs.readFile(file);
  for(let at=8;at+12<=data.length;){
    const type=data.toString('latin1',at+4,at+8);
    if(type==='acTL')return true;
    if(type==='IDAT'||type==='IEND')return false;
    at+=12+data.readUInt32BE(at);
  }
  throw Error('PNG data missing IDAT chunk');
}
