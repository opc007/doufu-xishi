// A single fixed opaque gradient surface. This is separate from the game's
// interactive layers. Do not freeze scrolling content or Screen UI.
const MiB=1024*1024;
export function installSurfaceBudget(engine, options={}) {
  const {painter,tree,frames}=engine,host=painter.host,screen=painter.ctx;
  const original=painter.background, draw=painter.draw;
  const policy=options.background??'auto', maxBytes=options.maxCacheBytes??(40*MiB);
  if(!['auto','live','solid'].includes(policy))throw Error('Invalid renderProfile.background');
  if(!Number.isSafeInteger(maxBytes)||maxBytes<0)throw Error('Invalid renderProfile.maxCacheBytes');
  if(options.backgroundDpr!==undefined&&(!Number.isFinite(options.backgroundDpr)||options.backgroundDpr<1))
    throw Error('Invalid renderProfile.backgroundDpr');
  const stats={policy,bytes:0,hits:0,builds:0,releases:0,skips:0,solid:0,buildMs:0,peakCacheBytes:0,reason:''};
  let surface=null,signature=null,used=false,suspended=false;
  function otherBytes(){
    return (engine.overlayCache?.stats.bytes??0)+(engine.scrollCache?.stats.bytes??0)+(engine.renderPower?.stats.bytes??0)+(engine.openingLayer?.stats.bytes??0)+(painter.colorLayers?.bytes??0);
  }
  function release() {
    if(!surface)return;
    surface.width=1;surface.height=1;
    surface=signature=null;stats.bytes=0;stats.releases++;
  }
  function memory(){
    const unique=new Set(host.images.values());
    let decoded=0;
    for(const image of unique)decoded+=image.width*image.height*4;
    return {canvasBytes:host.canvas.width*host.canvas.height*4,decodedBytes:decoded,
      imageCount:unique.size,cacheBytes:otherBytes()+stats.bytes,backgroundBytes:stats.bytes,
      peakCacheBytes:stats.peakCacheBytes,overBudget:otherBytes()+stats.bytes>maxBytes};
  }
  function disable(reason){
    suspended=true;release();stats.reason=reason;
  }
  function eligible(n,s,w,h,r) {
    if(n!==null&&n!==tree.body)return false;
    const size=host.size();
    if(w!==size.width||h!==size.height||r!==0||!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.backgroundColor))return false;
    if(n){
      const m=n.world;
      if(!m||m[0]!==1||m[1]||m[2]||m[3]!==1||m[4]||m[5]||+s.opacity!==1 ||
        ['boxShadow','filter','backdropFilter','clipPath','transform'].some(k=>s[k]&&s[k]!=='none')||
        (s.mixBlendMode&&s.mixBlendMode!=='normal')||
        ['Top','Bottom','Left','Right'].some(k=>s['border'+k+'Style']&&s['border'+k+'Style']!=='none'))return false;
    }
    const layers=String(s.backgroundImage??'');
    return !/url\(|currentcolor|var\(/i.test(layers)&&(layers.match(/gradient\(/g)||[]).length>=2;
  }
  function paint(...args){
    const [n,s,w,h,r]=args;
    const target=this.ctx;
    const main=(target===screen&&this.host===host)||target===this.overlayCapture?.base;
    if(suspended||policy==='live'||frames.hidden||!main||
       (n!==null&&n!==tree.body)||!eligible(n,s,w,h,r))
      return original.apply(this,args);
    if(policy==='solid'){
      stats.solid++;screen.save();target.fillStyle=s.backgroundColor;
      target.fillRect(0,0,w,h);target.restore();return;
    }
    const full=host.size().dpr??1,dpr=Math.min(full,options.backgroundDpr??full);
    const width=Math.round(w*dpr),height=Math.round(h*dpr),bytes=width*height*4;
    if(!width||!height||bytes>16*MiB||bytes+otherBytes()>maxBytes) {
      release();stats.skips++;stats.reason='budget';return original.apply(this,args);
    }
    const key=JSON.stringify([!!n,w,h,full,dpr,s.backgroundColor,s.backgroundImage,s.backgroundSize,
      s.backgroundPosition,s.backgroundRepeat,s.fontSize,s.color]);
    if(!surface||signature!==key) {
      release();
      const start=frames.now();
      const next=host.makeCanvas();
      if(!next||next===host.canvas){disable('no independent surface');return original.apply(this,args);}
      surface=next;surface.width=width;surface.height=height;
      const ctx=surface.getContext('2d');
      if(width!==surface.width||height!==surface.height||!ctx||ctx===screen||ctx===target){
        disable('unsupported surface');return original.apply(this,args);
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      this.ctx=ctx;
      try{original.apply(this,args);}finally{this.ctx=target;}
      signature=key;stats.builds++;stats.bytes=bytes;stats.buildMs=frames.now()-start;stats.reason='';
    }else stats.hits++;
    used=true;
    target.save();target.setTransform(1,0,0,1,0,0);
    target.imageSmoothingEnabled=dpr!==full;
    if(dpr===full)target.drawImage(surface,0,0);
    else target.drawImage(surface,0,0,host.canvas.width,host.canvas.height);
    target.restore();
  }
  if(policy!=='live'&&typeof original==='function'){
    painter.background=paint;
    painter.draw=function(){
      used=false;
      const result=draw.call(this);
      const bytes=otherBytes()+stats.bytes;
      stats.peakCacheBytes=Math.max(stats.peakCacheBytes,bytes);
      if(!used||bytes>maxBytes)release();
      return result;
    };
  }
  const visibility=host.onVisibility,dispose=engine.dispose,prior=host.memoryPressure;
  host.memoryPressure=()=>{disable('memory warning');engine.renderPower?.setEnabled(false);prior?.();};
  host.onVisibility=hidden=>{if(hidden)release();visibility?.(hidden);};
  engine.dispose=()=>{release();dispose.call(engine);};
  engine.surfaceBudget={stats,release,memory};
}
