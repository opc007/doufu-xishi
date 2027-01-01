// One bounded static underlay per game. Only explicitly audited foreground
// stacking contexts may be lifted. Hit-test order is rebuilt at the original
// insertion points, including during a drag or a z-index change.
export function installRenderPower(engine, options = {}) {
  if (engine.renderPower) return engine.renderPower;
  const {tree, painter, motion, frames} = engine;
  const host = painter.host, original = painter.draw, paintNode = painter.node;
  const stats = {builds:0, hits:0, releases:0, bytes:0, suspended:0, bypass:0, fallback:0};
  const scenes = (options.scenes || []).map(r=>({...r, ids:new Set(r.ids||[]), classes:new Set(r.classes||[])}));
  const limit = Number.isFinite(options.maxBytes) ?
    Math.max(0, Math.min(24*1024*1024, options.maxBytes)) : 16*1024*1024;
  let cache=null, surface=null, failed=false, enabled=true;
  function release() {
    cache=null;
    if(surface){try{surface.width=1;surface.height=1;}catch{}surface=null;stats.releases++;stats.bytes=0;}
  }
  function suspendInvisible(){
    // Preserve elapsed time, finite events and layout-affecting animations.
    // Wake on the next real invalidation, including a visibility change.
    if(motion.styles.reducedMotion)return false;
    for(const ts of motion.transitions.values())if(ts.size)return false;
    let sleeping=false;
    for(const [n, entries] of motion.running){
      for(const a of entries.values()){
        if(a.ended)continue;
        if(a.count!==Infinity||n.computed?.visibility!=='hidden')return false;
        const keys=motion.styles.keyframes.get(a.name);
        if(!keys?.length||keys.some(k=>Object.keys(k.values).some(p=>!['opacity','filter','transform','animationTimingFunction'].includes(p))))return false;
        sleeping=true;
      }
    }
    return sleeping;
  }
  const sample=motion.sample;
  motion.sample=function(subset){
    const value=sample.call(this,subset);
    if(enabled&&!subset&&this.moving&&suspendInvisible()){
      stats.suspended++;this.moving=false;return false;
    }
    return value;
  };
  function active(n){return n && n.isConnected&&!n.layoutHidden&&n.computed&&n.computed.display!=='none'&&n.computed.visibility!=='hidden'&&+n.computed.opacity>0;}
  function select(){
    for(const scene of scenes){
      const root=tree.byId(scene.root);
      if(!active(root))continue;
      if(scene.scrollOverlay) {
        // Keep the base fully live while the sheet animates, including fades.
        if(motion.moving || engine.styles.layoutMotion?.size || !root._children.some(child =>
          child.nodeType===1 && active(child) && child.computed.position==='fixed' &&
          child.className.split(/\s+/).includes(scene.scrollOverlay))) continue;
      }
      if(+root.computed.opacity!==1||[...(motion.running.get(root)?.values()??[])].some(e=>!e.ended)||motion.transitions.get(root)?.size)return;
      if(scene.require && !active(tree.byId(scene.require)))continue;
      if(scene.exclude?.some(id=>active(tree.byId(id))))return;
      if(tree.modals.length && (tree.modals.length!==1||tree.modals[0]!==root))return;
      return scene;
    }
  }
  function layerNode(n,scene){
    if(scene.ids.has(n.id))return true;
    if(scene.parent && n.parent?.id===scene.parent){
      if(!scene.movingChildren)return true;
      const moving=c=>!!(motion.transitions.get(c)?.size||[...(motion.running.get(c)?.values()??[])].some(a=>!a.ended)||c._children?.some(moving));
      return moving(n);
    }
    if(scene.classes.size && n.className && typeof n.className==='string')
      for(const name of n.className.split(/\s+/))if(scene.classes.has(name))return true;
    return false;
  }
  // Compare only live structural inputs. Never read texture pixels or snapshot
  // the primary surface. Dynamic children can change without a full rebuild.
  function signature(scene){
    const parts=[host.images?.size,engine.styles.fontAliases],live=new Set();
    let unsafe=false;
    function visit(n){
      if(n.nodeType===3){parts.push(n.data);return;}
      const s=n.computed;
      if(!s||n.layoutHidden||s.display==='none'||s.visibility==='hidden')return;
      if(+s.opacity===0){parts.push(n,'invisible');return;}
      if(layerNode(n,scene)){
        // Only positioned subtrees with independent stacking order or a
        // transformed root are safe. Opaque content crossing the lifted layer
        // is a fixture-specific constraint; callers must verify it.
        const z=s.position!=='static'&&s.zIndex!==''&&s.zIndex!=='auto'&&Number.isFinite(+s.zIndex);
        if(z||s.transform&&s.transform!=='none'||scene.flat?.includes(n.id)){
          parts.push(n,s.position,s.zIndex,n.parent);
          live.add(n);return;
        }
      }
      if(n.name==='canvas'||n.name==='dialog'&&n.id!==scene.root&&n.open)unsafe=true;
      const p=motion.previous.get(n),b=n.box,m=n.world;
      parts.push(n,p?.base??s,tree.activeAppearance?.has(n),n.className,n.name==='input'||n.name==='select'||n.name==='textarea'?n.value:null,n.checked,n.scrollTop,n.scrollLeft,n.src,
        b?.width,b?.height,m?.[0],m?.[1],m?.[2],m?.[3],m?.[4],m?.[5],s.opacity,s.filter,s.backgroundColor,s.color,s.transform);
      if(n.generatedBefore)visit(n.generatedBefore);
      if(n.generatedAfter)visit(n.generatedAfter);
      if(n._paintPseudos)for(const pseudo of Object.values(n._paintPseudos))if(pseudo)visit(pseudo);
      for(const child of n._children)visit(child);
    }
    visit(tree.documentElement);
    return {parts,live,unsafe};
  }
  function rebuild(scene,parts,live,ctx,dpr){
    const slots=[],base=surface.getContext('2d');
    if(!base||base===ctx||typeof base.setTransform!=='function')throw Error('Independent backing unavailable');
    const rasterHost=Object.create(host,{canvas:{value:surface}});
    painter.ctx=base;
    painter.host=rasterHost;
    painter.node=function(n,ratio,opacity=1,top=false,stack=null,force=false){
      if(this.ctx===base&&live.has(n)&&(!stack||force||!n.computed.zIndex||n.computed.zIndex==='auto')){
        slots.push({n,opacity,top,at:this.nodes.length});return;
      }
      return paintNode.call(this,n,ratio,opacity,top,stack,force);
    };
    try{original.call(painter);}finally{painter.ctx=ctx;painter.node=paintNode;painter.host=host;}
    if(slots.length!==live.size||new Set(slots.map(slot=>slot.n)).size!==live.size)return null;;
    stats.builds++;
    return {scene,parts,slots,nodes:painter.nodes.slice(),dpr};
  }
  // A port can certify that only a single scroll root changed. Do not walk
  // static subtrees on those frames. All other mutations take the full check.
  function reuseScroll(scene, target, dpr) {
    if(!target || !scene.scrollOverlay || !cache || cache.scene!==scene || cache.dpr!==dpr ||
        tree.sceneRevision===undefined || cache.sceneRevision!==tree.sceneRevision ||
        cache.styleRevision!==tree.styleRevision || cache.images!==host.images?.size ||
        cache.fonts!==engine.styles.fontAliases || cache.bodyTop!==tree.body.scrollTop ||
        cache.bodyLeft!==tree.body.scrollLeft) return false;
    return cache.slots.some(({n})=>n.isConnected && n.contains(target));
  }
  function stamp() {
    cache.sceneRevision=tree.sceneRevision;
    cache.styleRevision=tree.styleRevision;
    cache.images=host.images?.size;
    cache.fonts=engine.styles.fontAliases;
    cache.bodyTop=tree.body.scrollTop;
    cache.bodyLeft=tree.body.scrollLeft;
  }
  function composite(ctx,dpr){
    ctx.save();
    try{
      ctx.setTransform(1,0,0,1,0,0);
      ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.imageSmoothingEnabled=false;
      ctx.drawImage(surface,0,0);
      ctx.restore();ctx.save();
      painter.beginLayerPaint?.();
      let cursor=0;
      painter.nodes=[];
      for(const slot of cache.slots){
        while(cursor<slot.at)painter.nodes.push(cache.nodes[cursor++]);
        paintNode.call(painter,slot.n,dpr,slot.opacity,slot.top,null,true);
      }
      while(cursor<cache.nodes.length)painter.nodes.push(cache.nodes[cursor++]);
    }finally{painter.endLayerPaint?.();ctx.restore();}
  }
  painter.draw=function(){
    if(!enabled||failed||!scenes.length)return original.call(this);
    const prior=host.frameTime;host.frameTime??=host.now?.()??Date.now();
    try{
      const target=tree.scrollRoots?.size===1 ? tree.scrollRoots.values().next().value : null;
      tree.ensureLayout();host.sampleMotion?.();
      const scene=select(),{width,height,dpr=1}=host.size(),w=Math.round(width*dpr),h=Math.round(height*dpr);
      if(!scene||w*h*4>limit||w!==host.canvas.width||h!==host.canvas.height){release();return original.call(this);}
      const fast=reuseScroll(scene,target,dpr);
      const model=fast ? null : signature(scene);
      if(model && (model.unsafe||!model.live.size)){stats.bypass++;release();return original.call(this);}
      try{
        if(!surface||surface.width!==w||surface.height!==h){
          release();const next=host.makeCanvas();
          if(!next||next===host.canvas||typeof next.getContext!=='function')throw Error('Invalid backing');
          surface=next;surface.width=w;surface.height=h;
          if(surface.width!==w||surface.height!==h)throw Error('Unsupported backing size');
          stats.bytes=w*h*4;
        }
        const same=fast || (cache && cache.scene===scene && cache.dpr===dpr &&
          cache.parts.length===model.parts.length && model.parts.every((v,i)=>v===cache.parts[i]));
        if(!same)cache=rebuild(scene,model.parts,model.live,this.ctx,dpr);
        else stats.hits++;
        if(!fast && cache && scene.scrollOverlay)stamp();
        if(!cache){stats.bypass++;release();return original.call(this);}
        composite(this.ctx,dpr);
        if(same)tree.deliverResizes();
      }catch(e){
        release();failed=true;stats.fallback++;stats.reason=String(e?.message||e);
        return original.call(this);
      }
    }finally{host.frameTime=prior;}
  };
  const visibility=host.onVisibility;
  host.onVisibility=hidden=>{if(hidden)release();return visibility?.(hidden);};
  const dispose=engine.dispose;
  engine.dispose=function(){release();return dispose?.call(this);};
  return engine.renderPower={stats,release,setEnabled(v){enabled=!!v;engine.overlayCache?.setEnabled(enabled);release();frames.invalidate();}};
}

