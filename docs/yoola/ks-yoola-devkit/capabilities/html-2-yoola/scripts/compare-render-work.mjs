import fs from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {isEntry} from './cli-entry.mjs';

// Counters must come from separate, equally configured replay sessions.
// The output is a diagnostic, never a replacement for the pixel/functional gate.
export function compareWork(before,after){
  if(!Array.isArray(before)||!before.length||!Array.isArray(after)||before.length!==after.length)
    throw Error('Both runs must contain the same nonempty phase list');
  const finite=n=>Number.isFinite(n)&&n>=0;
  function check(r){
    if(!r.label||!finite(r.secs)||r.secs===0||![r.paints,r.drawImage,r.off].every(v=>Number.isSafeInteger(v)&&v>=0)
       ||![r.inputP95,r.p95].every(finite)||r.errors?.length||r.cache?.fallback)
      throw Error('Invalid counters, runtime error or cache fallback in '+r.label);
    if(r.result!==undefined&&r.result!==null&&!r.paints)throw Error('No paint during '+r.label);
  }
  const phases=before.map((a,i)=>{
    const b=after[i];check(a);check(b);
    if(a.label!==b.label||!isDeepStrictEqual(a.result,b.result)||!isDeepStrictEqual(a.viewport,b.viewport))
      throw Error('Unmatched phase, viewport or action result: '+a.label);
    const row=r=>({seconds:r.secs,paints:r.paints,screen:r.drawImage,offscreen:r.off,
      total:r.drawImage+r.off,perPaint:r.paints?(r.drawImage+r.off)/r.paints:null,
      perSecond:(r.drawImage+r.off)/r.secs,paintP95Ms:r.p95,inputP95Ms:r.inputP95,cacheBytes:r.cache?.bytes??0});
    const old=row(a),next=row(b);
    const saved=(x,y)=>x>0&&y!=null?1-y/x:null;
    return {label:a.label,result:a.result,before:old,after:next,perPaintReduction:saved(old.perPaint,next.perPaint),
      perSecondReduction:saved(old.perSecond,next.perSecond),totalReduction:saved(old.total,next.total)};
  });
  return {diagnosticOnly:true,deviceVerified:false,metric:'drawImage calls including offscreen surfaces',phases};
}
if(isEntry(import.meta)){
  const [before,after,out]=process.argv.slice(2);
  if(!out)throw Error('Usage: node scripts/compare-render-work.mjs before.json after.json result.json');
  const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
  await fs.writeFile(out,JSON.stringify(compareWork(await read(before),await read(after)),null,2)+'\n');
}

