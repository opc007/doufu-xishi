// Cache the exact prefix of a completed root stacking order, never the
// display surface. All layers from the scrolling overlay onwards stay live.
const MiB=1024*1024;
const changing=new Set(['canvas','video','iframe','input','textarea','select']);
const effect=value=>value && value!=='none';
export function installOverlayCache(engine,profile={}) {
  const mode=profile.overlayCache??'auto';
  if(!['auto','off'].includes(mode))throw Error('Invalid renderProfile.overlayCache');
  const limit=profile.overlayCacheBytes??16*MiB, total=profile.maxCacheBytes??40*MiB;
  if(!Number.isSafeInteger(limit)||limit<0||limit>24*MiB)throw Error('Invalid renderProfile.overlayCacheBytes');
  if(!limit||mode==='off')return;
  const {painter:p,tree,motion,styles,frames}=engine,host=p.host,screen=p.ctx;
  const stats={builds:0,hits:0,bytes:0,peak:0,releases:0,bypasses:0,buildMs:0,reason:''};
  let cache,pending,wasMoving=false,rootOrder,disabled=false,unsupported=false;
  const mixed=Symbol('multiple scroll roots');
  tree.noteVerticalScroll=node=>{pending=(!pending||pending===node)?node:mixed;};
  function release(reason){
    if(cache){
      cache.surface.width=cache.surface.height=1;
      cache=null;stats.bytes=0;stats.releases++;
    }
    if(reason)stats.reason=reason;
  }
  function invalidate(reason){pending=null;rootOrder=null;wasMoving=false;release(reason);}
  function remaining(){
    return total-(engine.surfaceBudget?.stats.bytes??0)-(engine.scrollCache?.stats.bytes??0)
      -(engine.renderPower?.stats.bytes??0)-(p.colorLayers?.bytes??0);
  }
  function boundary(node){
    if(tree.modals.length){
      const top=tree.modals.at(-1);
      if(top.contains(node))return top;
      return;
    }
    // Only an independently sorted layer at the document root can split
    // this pass. A parent stacking context is an indivisible paint unit.
    for(let n=node;n&&n!==tree.documentElement;n=n.parent){
      const s=n.computed;
      if(['fixed','absolute'].includes(s?.position)&&rootOrder?.some(item=>item.node===n))return n;
    }
  }
  // On the first settled frame a previous paint has revealed the actual
  // order. Use that frame for preparation instead of blocking the first drag.
  function hasScrollablePage(node){
    const height=node.box.height;
    // An additional viewport surface should be reserved for layers with at
    // least one viewport of content outside the visible scrolling area.
    return height>0&&node.contentHeight-height>=height;
  }
  function settledTarget(){
    if(!rootOrder?.length&&!tree.modals.length)return;
    for(let i=p.nodes.length-1;i>=12;i--){
      const n=p.nodes[i],s=n.computed;
      if(n!==tree.body&&n!==tree.documentElement&&s&&
          ['auto','scroll'].includes(s.overflowY||s.overflow)&&
          hasScrollablePage(n)&&boundary(n))return n;
    }
  }
  function stamp(width,height,dpr){
    return [tree.revision-tree.verticalMoves,tree.flowRevision,tree.paintEpoch,tree.styleRevision,
      styles.fontAliases,host.images.size,host.images.epoch,tree.modals.length,tree.modals.at(-1),
      width,height,dpr,host.canvas.width,host.canvas.height];
  }
  function stable(){
    const s=tree.documentElement.computed;
    return !disabled&&!unsupported&&!frames.hidden&&!motion.moving&&!styles.layoutMotion?.size&&
      !tree.activeAppearance?.size&&!p.compositing&&p.host===host&&p.ctx===screen&&
      s&&+s.opacity===1&&!effect(s.transform)&&!effect(s.filter)&&s.outlineStyle!=='solid';
  }
  const same=(a,b)=>a.every((v,i)=>v===b[i]);
  function build(target,anchor,key,width,height,dpr,bytes){
    const surface=host.makeCanvas();
    if(!surface||surface===host.canvas||typeof surface.getContext!=='function'){
      unsupported=true;stats.reason='no independent surface';return;
    }
    surface.width=host.canvas.width;surface.height=host.canvas.height;
    const base=surface.getContext('2d');
    if(!base||base===screen||typeof base.setTransform!=='function'||
       surface.width!==host.canvas.width||surface.height!==host.canvas.height){
      surface.width=surface.height=1;unsupported=true;stats.reason='unsupported backing';return;
    }
    const started=frames.now();
    const record={surface,base,target,anchor,key,tail:tree.modals.length?[]:null};
    cache=record;
    stats.bytes=bytes;stats.peak=Math.max(stats.peak,bytes);
    p.host=Object.create(host,{canvas:{value:surface}});
    p.ctx=base;
    p.overlayCapture=record;
    try{p.paintDocument(width,height,dpr);}
    finally{p.overlayCapture=null;p.ctx=screen;p.host=host;}
    stats.buildMs=Math.max(stats.buildMs,frames.now()-started);
    // The actual paint pass must confirm the split. Never lift a nested
    // context above its siblings or reuse a continuously changing surface.
    if(cache!==record||!record.tail||p.nodes.some(n=>changing.has(n.name)||n.surface)||
       !stable()||!same(key,stamp(width,height,dpr))||remaining()<bytes){
      release('unstable prefix');return;
    }
    record.nodes=p.nodes.slice();
    stats.builds++;stats.reason='';
  }
  function draw(width,height,dpr){
    if(disabled||unsupported){pending=null;return false;}
    const settled=wasMoving&&!motion.moving;
    wasMoving=motion.moving;
    const changed=pending||(!cache&&settled&&!disabled&&settledTarget());
    pending=null;
    if(!changed&&!cache)return false;
    if(changed===mixed||!stable()){release('mixed or dynamic');return false;}
    const target=changed||cache.target;
    const key=stamp(width,height,dpr);
    if(cache&&(cache.target!==target||!same(cache.key,key)||stats.bytes>remaining()))release('scene changed');
    if(!cache){
      if(!changed||!target.isConnected||target===tree.body||target===tree.documentElement||
         !hasScrollablePage(target)||typeof host.makeCanvas!=='function')return false;
      const anchor=boundary(target);
      if(!anchor||!p.nodes?.length)return false;
      const prefix=p.nodes.indexOf(anchor);
      if(prefix<12)return false;
      for(let i=0;i<prefix;i++)if(changing.has(p.nodes[i].name)||p.nodes[i].surface){
        stats.bypasses++;stats.reason='dynamic background';return false;
      }
      const bytes=host.canvas.width*host.canvas.height*4;
      if(!bytes||bytes>limit||bytes>remaining()){stats.bypasses++;stats.reason='budget';return false;}
      build(target,anchor,key,width,height,dpr,bytes);
      if(!cache){stats.bypasses++;return false;}
    }else stats.hits++;
    screen.save();
    try{
      screen.setTransform(1,0,0,1,0,0);
      screen.globalAlpha=1;screen.globalCompositeOperation='source-over';
      screen.imageSmoothingEnabled=false;
      screen.clearRect(0,0,host.canvas.width,host.canvas.height);
      screen.drawImage(cache.surface,0,0);
    }finally{screen.restore();}
    p.nodes=cache.nodes.slice();
    for(const {node,opacity} of cache.tail)p.node(node,dpr,opacity,false,null,true);
    if(stats.bytes>remaining())release('budget');
    return true;
  }
  const visibility=host.onVisibility,pressure=host.memoryPressure,dispose=engine.dispose;
  host.onVisibility=hidden=>{if(hidden)invalidate('hidden');return visibility?.(hidden);};
  host.memoryPressure=()=>{unsupported=true;invalidate('memory warning');return pressure?.();};
  engine.dispose=()=>{disabled=true;invalidate('disposed');return dispose?.();};
  p.overlayCache=engine.overlayCache={draw,stats,release:invalidate,
    remember(queue){rootOrder=queue;},
    setEnabled(value){disabled=!value;if(disabled)invalidate('disabled');}
  };
}
