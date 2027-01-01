// Fallback for hosts without CanvasRenderingContext2D.filter. These pointwise
// CSS filters operate on the real composited pixels, including live pseudo
// layers. Unsupported spatial/other filters are diagnosed, never discarded.
export function colorFilterOperations(value){
  value=String(value||'none').trim();if(value==='none')return [];
  const out=[];let end=0;
  for(const match of value.matchAll(/(brightness|saturate)\(\s*([\d.]+)(%)?\s*\)/g)){
    if(value.slice(end,match.index).trim())throw Error('Canvas2D color-filter fallback does not support '+value);
    const amount=Number(match[2])/(match[3]?100:1);if(!Number.isFinite(amount)||amount<0)throw Error('Invalid Canvas2D color filter');out.push({kind:match[1],amount});end=match.index+match[0].length;
  }
  if(!out.length||value.slice(end).trim())throw Error('Canvas2D color-filter fallback does not support '+value);return out;
}
export function colorFilterPixels(data,operations){
  for(let i=0;i<data.length;i+=4){
    if(!data[i+3])continue;let r=data[i],g=data[i+1],b=data[i+2];
    for(const {kind,amount:s}of operations){
      if(kind==='brightness'){r*=s;g*=s;b*=s;}
      else{const l=.213*r+.715*g+.072*b;r=l+(r-l)*s;g=l+(g-l)*s;b=l+(b-l)*s;}
      r=Math.max(0,Math.min(255,r));g=Math.max(0,Math.min(255,g));b=Math.max(0,Math.min(255,b));
    }
    data[i]=r;data[i+1]=g;data[i+2]=b;
  }
  return data;
}
export function applyColorFilter(ctx,width,height,value){
  const operations=colorFilterOperations(value);if(!operations.length)return;
  const pixels=ctx.getImageData(0,0,width,height);colorFilterPixels(pixels.data,operations);ctx.putImageData(pixels,0,0);
}
