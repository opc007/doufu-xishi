// Cache a contiguous run of static in-flow children of a vertical scroller.
// Ancestor clips are applied once at composition. Everything outside the run
// keeps its original paint order, event targets, coordinates and live styles.
const MiB = 1024 * 1024;
const translated = m => !!m && m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1;
const scrollable = s => ['auto','scroll'].includes(s.overflowY || s.overflow);
const live = new Set(['canvas','video','audio','input','textarea','select','option','iframe','dialog','svg','img']);
const effect = v => v && v !== 'none' && v !== 'normal';
function weight(node) {
  if (node.nodeType === 3) return 0;
  if (node.layoutHidden) return 0;
  const s = node.computed;
  if (!s || !translated(node.world) || live.has(node.name) || node.surface ||
      s.display === 'contents' || node.generatedBefore || node.generatedAfter ||
      ['fixed','sticky','absolute'].includes(s.position) ||
      (s.position !== 'static' && s.zIndex !== 'auto' && s.zIndex !== '' && s.zIndex != null) ||
      +s.opacity !== 1 || effect(s.transform) || effect(s.filter) || effect(s.backdropFilter) ||
      effect(s.mixBlendMode) || effect(s.clipPath) || s.backgroundAttachment === 'fixed' ||
      /url\(/i.test(s.backgroundImage) || scrollable(s) || node.scrollLeft || node.scrollTop) return -1;
  let sum = 1;
  for (const child of node._children) {
    const work = weight(child);
    if (work < 0) return -1;
    sum += work;
  }
  return sum;
}
function choose(children, min) {
  let first=0, best, bestScore=min-1, sum=0;
  for(let i=0;i<children.length;i++) {
    const child=children[i];
    const cost=child.nodeType===3 && child.textRuns?.length ? -1 : weight(child);
    if(cost<0){first=i+1;sum=0;continue;}
    sum+=cost;
    if(sum>bestScore){bestScore=sum;best=[first,i+1];}
  }
  if(!best)return;
  const sequence=children.slice(...best);
  const roots=sequence.filter(n=>n.nodeType===1&&!n.layoutHidden);
  return {first:sequence[0],members:new Set(sequence),roots};
}

export function installScrollCache(engine, profile={}) {
  const {painter:p,tree,frames,motion,styles}=engine, host=p.host, screen=p.ctx;
  const opt=profile.scrollCache??'auto';
  if(!['auto','off'].includes(opt))throw Error('Invalid renderProfile.scrollCache');
  if(opt==='off')return;
  const limit=profile.scrollCacheBytes??16*MiB, total=profile.maxCacheBytes??40*MiB;
  if(!Number.isSafeInteger(limit)||limit<0||limit>24*MiB)throw Error('Invalid renderProfile.scrollCacheBytes');
  const stats={bytes:0,peak:0,hits:0,frames:0,builds:0,buildMs:0,misses:0,evictions:0,releases:0,
    coldFrames:0,liveFrames:0,bypasses:0,reason:''};
  const entries=new Map(), seen=new Set();
  let stamp,scheduled,queue=[],disabled=false,drawing=false,reserved=0;
  function drop(tile){
    if(!tile.surface)return;
    tile.surface.width=1;tile.surface.height=1;tile.surface=null;
    stats.bytes-=tile.bytes;stats.evictions++;
  }
  function discard(entry){
    queue=queue.filter(j=>j.entry!==entry);
    for(const tile of entry.tiles.values())drop(tile);
    entry.tiles.clear();reserved-=entry.reservation;
    stats.releases++;
  }
  function clear(){
    if(scheduled!==undefined)frames.cancel(scheduled);
    scheduled=undefined;queue=[];
    for(const item of entries.values())if(item)discard(item);
    entries.clear();seen.clear();stamp=null;
  }
  const stable=()=>!disabled&&!frames.hidden&&!motion.moving&&!styles.layoutMotion?.size;
  const stampNow=()=>[tree.revision-tree.verticalMoves,tree.paintEpoch,tree.flowRevision,tree.styleRevision,
    host.images.size,host.images.epoch,styles.fontAliases,host.canvas.width,host.canvas.height,host.size().dpr];
  function same(){
    return stamp && stampNow().every((v,i)=>v===stamp[i]);
  }
  function sync(){
    if(!same()){clear();stamp=stampNow();}
  }
  function available(){
    const other=(engine.overlayCache?.stats.bytes??0)+(engine.renderPower?.stats.bytes??0)+(engine.surfaceBudget?.stats.bytes??0)+(p.colorLayers?.bytes??0);
    return Math.min(limit,total-other);
  }
  // Learn conservative vertical extents once, after the first full traversal
  // supplied the exact hit order. Unknown ink is never culled.
  function extents(entry,materials) {
    const bounds=new WeakMap(),origin=entry.root.world[5]-entry.root.scrollTop;
    function collect(node){
      const style=node.computed;
      let safe=!materials.has(node)&&!effect(style.boxShadow)&&!effect(style.textShadow)&&
        !effect(style.outlineStyle)&&!styles.mayGeneratePseudo(node,'before')&&!styles.mayGeneratePseudo(node,'after');
      const top=node.world[5]-origin;
      let lo=top-4,hi=top+node.box.height+4;
      function textRuns(n){
        for(const run of n.textRuns??[]){
          const font=/([\d.]+)px/.exec(run.font);
          if(!font||!Number.isFinite(run.y)){safe=false;continue;}
          const pad=Math.max(32,Number(font[1])*2);
          const y=top+run.y-node.box.y;
          lo=Math.min(lo,y-pad);hi=Math.max(hi,y+pad);
        }
      }
      textRuns(node);
      for(const n of node._children){
        if(n.layoutHidden)continue;
        if(n.nodeType===3){textRuns(n);continue;}
        const child=collect(n);
        if(!child)safe=false;
        else {lo=Math.min(lo,child.lo);hi=Math.max(hi,child.hi);}
      }
      if(!safe||!Number.isFinite(lo)||!Number.isFinite(hi))return;
      const extent={lo,hi};bounds.set(node,extent);return extent;
    }
    for(const node of entry.roots)collect(node);
    return bounds;
  }
  function raster(entry,tile) {
    const {root,dpr,x,phase,width}=entry;
    if(!root.isConnected||!translated(root.world)){clear();return;}
    const start=frames.now();
    const surface=host.makeCanvas();
    if(!surface||surface===host.canvas){disable('no independent surface');return;}
    surface.width=width;surface.height=tile.height;
    const ctx=surface.getContext('2d');
    if(surface.width!==width||surface.height!==tile.height||!ctx||ctx===screen){
      surface.width=1;surface.height=1;disable('unsupported surface');return;
    }
    // Integer physical translations retain the original text raster phase.
    const dx=-x/dpr,dy=(phase-tile.top)/dpr-root.world[5]+root.scrollTop;
    const previous={ctx:p.ctx,nodes:p.nodes,scrollBoundary:p.scrollBoundary,
      frameClips:p.frameClips,clipEntries:p.clipEntries,viewportCull:p.viewportCull,culledFrame:p.culledFrame};
    const moved=[];
    const visibleStart=(tile.top-phase)/dpr,visibleEnd=visibleStart+tile.height/dpr;
    const skipped=new WeakSet(),materials=new WeakSet();
    function move(n){
      if(!n||n.layoutHidden)return;
      const extent=entry.bounds?.get(n);
      if(extent&&(extent.lo>visibleEnd||extent.hi<visibleStart)){skipped.add(n);return;}
      if(n.world){
        const matrix=n.world;moved.push([n,matrix]);n.world=matrix.slice();
        n.world[4]+=dx;n.world[5]+=dy;
      }
      for(const child of n._children)move(child);
    }
    drawing=true;
    try{
      p.ctx=ctx;p.nodes=[];p.scrollBoundary=root;
      p.scrollOmissions=skipped;p.scrollMaterials=materials;
      p.frameClips=null;p.clipEntries=null;p.viewportCull=0;
      ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,tile.height);
      for(const child of entry.roots){
        move(child);
        p.node(child,dpr,1,false,null,true);
      }
      if(!entry.nodes)entry.nodes=p.nodes;
    }finally{
      for(const [n,world] of moved)n.world=world;
      Object.assign(p,previous);p.scrollOmissions=null;p.scrollMaterials=null;drawing=false;
    }
    if(!entry.bounds)entry.bounds=extents(entry,materials);
    tile.surface=surface;stats.bytes+=tile.bytes;
    stats.peak=Math.max(stats.peak,stats.bytes);stats.builds++;
    stats.buildMs=Math.max(stats.buildMs,frames.now()-start);
  }
  function schedule(){
    if(scheduled!==undefined||!queue.length)return;
    scheduled=frames.request(()=>{
      scheduled=undefined;
      if(!stable()||!same()){clear();return;}
      // Frame callbacks precede layout. Never combine the new scroll offset
      // with the previous frame's world coordinates.
      if(tree.layoutRevision!==tree.revision||tree.pressed?.size||tree.activeAppearance?.size)return;
      const {entry,tile}=queue.shift();
      if(stats.bytes+tile.bytes>available()){stats.reason='surface budget';clear();return;}
      raster(entry,tile);
      schedule();
    });
  }
  function disable(reason){
    clear();disabled=true;stats.reason=reason;
  }
  function discover(root,children,dpr){
    const {box,world}=root;
    const x=Math.floor(world[4]*dpr),width=Math.ceil((world[4]+box.width)*dpr)-x;
    const phase=world[5]*dpr-Math.floor(world[5]*dpr);
    const height=Math.ceil(root.contentHeight*dpr+phase);
    if(width<=0||width>2048||!Number.isSafeInteger(height)||height<1)return null;
    const availableBytes=available()-reserved;
    if(availableBytes<width*4*box.height*dpr)return null;
    const visibleHeight=Math.ceil(box.height*dpr)+1;
    // Prefer three bands per viewport. Leave room for at least one seam.
    const band=Math.min(1280,Math.max(128,Math.ceil(visibleHeight/3)));
    const count=Math.ceil(height/band);
    const slots=Math.min(count,Math.ceil(visibleHeight/band)+3,Math.floor(availableBytes/(width*band*4)));
    // A complete viewport, including an offset crossing a seam, must fit.
    if(slots<Math.min(count,Math.ceil(visibleHeight/band)+1))return null;
    const run=choose(children,12);
    if(!run)return null;
    const reservation=width*band*4*slots;
    reserved+=reservation;
    return {...run,root,dpr,x,width,phase,height,band,count,slots,reservation,tiles:new Map(),start:-1};
  }
  function stage(entry,first,last) {
    if(last-first+1>entry.slots)return false;
    const start=Math.min(entry.count-entry.slots,Math.max(0,Math.floor((first+last+1-entry.slots)/2)));
    if(entry.start!==start){
      entry.start=start;
      for(const [i,t] of entry.tiles)if(i<start||i>=start+entry.slots){
        drop(t);entry.tiles.delete(i);
      }
      queue=queue.filter(j=>j.entry!==entry);
      for(let i=start;i<start+entry.slots;i++){
        const top=i*entry.band,height=Math.min(entry.height-top,entry.band);
        const tile=entry.tiles.get(i)??{top,height,bytes:height*entry.width*4};
        entry.tiles.set(i,tile);
        if(!tile.surface)queue.push({entry,tile,visible:i>=first&&i<=last});
      }
      queue.sort((a,b)=>Number(!a.visible)-Number(!b.visible));
    }
    schedule();
    for(let i=first;i<=last;i++)if(!entry.tiles.get(i)?.surface)return false;
    return true;
  }
  function prepare(root,dpr,opacity,children,skin){
    if(drawing||disabled||!limit||p.host!==host||p.ctx!==screen||p.compositing||p.layerStop||
       !scrollable(root.computed)||skin||!stable()||opacity!==1||!translated(root.world)||
       root.scrollLeft||root.contentHeight<=root.box.height+1||root.box.height<=0||
       root.generatedBefore||root.generatedAfter||effect(root.computed.filter)||
       effect(root.computed.mixBlendMode)||effect(root.computed.clipPath))return;
    sync();
    let entry=entries.get(root);
    if(entry===undefined){
      entry=discover(root,children,dpr);entries.set(root,entry);
      if(!entry)stats.bypasses++;
    }
    if(!entry)return;
    seen.add(root);
    const y=(root.world[5]-root.scrollTop)*dpr-entry.phase;
    const top=Math.max(0,Math.floor(root.world[5]*dpr)),bottom=Math.min(host.canvas.height,Math.ceil((root.world[5]+root.box.height)*dpr));
    const origin=Math.round(y);
    if(bottom<=top||Math.abs(y-origin)>1e-5||Math.floor(root.world[4]*dpr)!==entry.x){
      stats.liveFrames++;return;
    }
    const first=Math.max(0,Math.floor((top-origin)/entry.band)),last=Math.min(entry.count-1,Math.floor((bottom-1-origin)/entry.band));
    if(last<first||!stage(entry,first,last)||!entry.nodes){stats.misses++;return;}
    return child=>{
      if(!entry.members.has(child))return false;
      if(child===entry.first){
        screen.save();
        try{
          p.restoreNodePaint(root,dpr,1,true);
          screen.setTransform(1,0,0,1,0,0);screen.imageSmoothingEnabled=false;
          for(let i=first;i<=last;i++){
            const t=entry.tiles.get(i),dy=origin+t.top;
            const a=Math.max(top,dy),b=Math.min(bottom,dy+t.height);
            screen.drawImage(t.surface,0,a-dy,entry.width,b-a,entry.x,a,entry.width,b-a);
          }
        }finally{screen.restore();}
        for(const n of entry.nodes)p.nodes.push(n);
        stats.hits++;
      }
      return true;
    };
  }
  const draw=p.draw,dispose=engine.dispose,visibility=host.onVisibility,pressure=host.memoryPressure;
  p.draw=function(){
    if(stamp&&(!stable()||!same()))clear();
    seen.clear();const before=stats.hits,builds=stats.misses;
    const result=draw.call(this);
    if(before<stats.hits)stats.frames++;
    if(builds<stats.misses)stats.coldFrames++;
    for(const [root,item] of entries)if(item&&!seen.has(root)){discard(item);entries.delete(root);}
    if(stats.bytes>available()||(stamp&&(!same()||!stable())))clear();
    return result;
  };
  host.onVisibility=hidden=>{if(hidden)clear();visibility?.(hidden);};
  host.memoryPressure=()=>{disable('memory warning');pressure?.();};
  engine.dispose=()=>{disable('disposed');dispose.call(engine);};
  p.scrollCache=engine.scrollCache={stats,prepare,clear,disable};
}
