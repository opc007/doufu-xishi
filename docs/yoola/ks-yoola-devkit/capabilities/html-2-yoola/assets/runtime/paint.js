import {staticUnderlayStyle} from './static-underlay.js';
import {canvasImageFilter} from './canvas-image-filter.js';
import {StaticColorLayers} from './static-color-layers.js';
import {validAffine,affineViewportMatches,affine} from './matrix.js';
import { split } from './style.js';
import { textLanguage, pairSpacing, hasPairSpacing } from './text-spacing.js';
import { applyColorFilter } from './color-filter.js';
import { skins } from "./skins.generated.js";
import { skins as skins2x } from "./skins-2x.generated.js";
import { skins as skins3x } from "./skins-3x.generated.js";
import { skinKey } from "./skin-key.js";
import {prefetchKey,indexPrefetch,warmAppearances} from "./skin-warm.js";
import { drawSvg } from "./svg.js";
import { splitLayers, gradient, transform } from "./background.js";
const transparent = (c) =>
  !c || c === "transparent" || c === "rgba(0, 0, 0, 0)";
const opacityGroups=[...new Map([skins,skins2x,skins3x].flatMap(a=>Object.values(a).flat()).filter(c=>c.dynamicVariables?.length).map(c=>[JSON.stringify(c.dynamicVariables),c.dynamicVariables])).values()];
const contextualRoots=new Set([skins,skins2x,skins3x].flatMap(a=>Object.entries(a).filter(([,items])=>items.some(c=>c.contextRoot===0)).map(([key])=>key)));
const liveFilterKeys=new Set([skins,skins2x,skins3x].flatMap(a=>Object.entries(a).filter(([,items])=>items.some(c=>c.liveFilter)).map(([key])=>key)));
const compose=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
const unitLinear=m=>m&&Math.abs(m[0]-1)<1e-7&&Math.abs(m[1])<1e-7&&Math.abs(m[2])<1e-7&&Math.abs(m[3]-1)<1e-7;
export class Painter {
  constructor(tree, styles, host) {
    this.tree = tree;
    this.styles = styles;
    this.host = host;
    this.ctx = host.canvas.getContext("2d");
    this.nodes = [];
    this.radiusCache = new WeakMap();
    this.warmed = new WeakSet();this.warmedNodes=new WeakSet();
    this.imageFilters=new WeakMap();
    this.colorLayers=new StaticColorLayers(()=>this.host.makeCanvas());
  }
  warm(n,s) {
    if(n.name==='img'&&/^(?:data:image\/png[;,]|blob:)/i.test(n.src)){(this.host.intrinsicImageSources??=new Set()).add(n.src);this.host.getImage(n.src);return;}
    if(this.warmed.has(s)||(n._paintStyleOnly&&this.warmedNodes.has(n)))return;this.warmed.add(s);this.warmedNodes.add(n);
    const dpr=this.host.size().dpr??1,atlas=dpr>2?skins3x:dpr>1?skins2x:skins;
    const keys=this.skinKeys(n),fits=c=>Math.abs(c.width-n.box.width)<1&&Math.abs(c.height-n.box.height)<1;
    const variants=keys.flatMap(k=>atlas[k]??[]).filter(fits);
    let related=[];
    if(n.name==='img'){
      const indexes=this.prefetchIndexes??=new Map();let index=indexes.get(atlas);
      if(!index){index=indexPrefetch(atlas);indexes.set(atlas,index);}
      related=keys.flatMap(k=>index.get(prefetchKey(k))??[]).filter(fits);
    }
    const appearances=warmAppearances(variants,related,(a,b)=>Number(!!b.underlay)-Number(!!a.underlay)||Number(!!b.affineMatrix)-Number(!!a.affineMatrix)||(a.affineMatrix&&b.affineMatrix?this.affinePreference(a,b,n):0)||Number(!!b.nativeControl)-Number(!!a.nativeControl)||this.phaseScore(a,n)-this.phaseScore(b,n));
    for(const c of appearances.slice(0,4)){this.host.getImage(c.file);for(const layer of Object.values(c.pseudoLayers??{}))this.host.getImage(layer.file);}
    // CSS still loads an opacity:0 sprite. Decode it when the scene enters,
    // rather than waiting for the first strike to reveal it.
    if(n.name==='img'&&n.src){const p=n.parent?.computed,automatic=v=>!v||/^(?:auto|none|min-content|max-content|fit-content)$/.test(v),intrinsic=automatic(s.width)||automatic(s.height)||(String(s.height).includes('%')&&(automatic(p?.height)||(p?.display==='grid'&&(!p.gridTemplateRows||/^(?:none|auto)$/.test(p.gridTemplateRows)))));if(intrinsic)(this.host.intrinsicImageSources??=new Set()).add(n.src);this.host.getImage(n.src);}
    for(const m of String(s.backgroundImage||'').matchAll(/url\(["']?([^"')]+)["']?\)/g))this.host.getImage(m[1]);
  }
  skinKeys(n){
    const dependencies=[n._skinRevision??0];
    for(let p=n,i=0;p&&i<3;p=p.parentElement,i++)dependencies.push(p,p._skinIdentity??0,p.parentElement,p.parentElement?._skinChildren??0);
    const cached=n._skinKeys;
    if(cached&&dependencies.every((v,i)=>v===cached.dependencies[i])&&dependencies.length===cached.dependencies.length)return cached.keys;
    const keys=[...new Set([...opacityGroups.filter(g=>g.some(k=>k in n.inline)).map(g=>skinKey(n,false,g)),skinKey(n)])];
    n._skinKeys={dependencies,keys};return keys;
  }
  phaseScore(c,n) {
    const d=c.density??1,wrap=x=>Math.abs(x-Math.round(x));
    if(c.contextRoot!==undefined){const m=n._presentationWorld??n.world,scale=m?Math.hypot(m[0],m[1]):1;return m?wrap((m[4]-(c.padX??c.pad??0)*scale)*d)+wrap((m[5]-(c.padY??c.pad??0)*scale)*d):Infinity;}
    const root=this.phaseRoot(c,n),x=n.box.x-(root?.box.x??0),y=n.box.y-(root?.box.y??0);
    return wrap((x-(c.padX??c.pad??0))*d)+wrap((y-(c.padY??c.pad??0))*d);
  }
  phaseRoot(c,n){if(c.layerOrigin===undefined)return null;for(let i=0;i<c.layerOrigin;i++)n=n?.parentElement;return n;}
  layerMoving(n){const m=this.host.animationEvents;if(!n||!m)return false;if(m.transitions.get(n)?.has('transform'))return true;return [...(m.running.get(n)?.values()??[])].some(e=>!e.ended&&(this.styles.keyframes.get(e.description?.name??e.name)??[]).some(f=>'transform'in f.values));}
  contextScaling(c,n){const r=this.contextRoot(c,n),m=r?._presentationWorld??r?.world;return !!m&&m[0]>0&&Math.abs(m[1])<1e-7&&Math.abs(m[2])<1e-7&&Math.abs(m[0]-m[3])<1e-7&&this.layerMoving(r);}
  contextRoot(c,n){if(c.contextRoot===undefined)return null;for(let i=0;i<c.contextRoot;i++)n=n?.parentElement;return n;}
  affineScore(c,n){const a=c.affineMatrix,b=n._presentationWorld??n.world??[1,0,0,1,n.box.x,n.box.y];return a.slice(0,4).reduce((v,x,i)=>v+Math.abs(x-b[i])*100,0)+Math.abs((a[4]-b[4])-Math.round(a[4]-b[4]))+Math.abs((a[5]-b[5])-Math.round(a[5]-b[5]));}
  affinePreference(a,b,n){const score=this.affineScore(a,n)-this.affineScore(b,n);return Math.abs(score)>1e-8?score:(b.captureVersion??0)-(a.captureVersion??0);}
  contextScore(c,n){return c.rasterScale===undefined?Infinity:Math.abs(Math.hypot((n._presentationWorld??n.world)?.[0]??1,(n._presentationWorld??n.world)?.[1]??0)-c.rasterScale);}
  underlayMatches(c,n){if(!c.underlay)return true;if(!Number.isInteger(c.underlay.ancestor)||c.underlay.ancestor<1||c.underlay.ancestor>128||!Array.isArray(c.underlay.relativeMatrix)||c.underlay.relativeMatrix.length!==6)return false;let root=n;for(let i=0;i<c.underlay.ancestor;i++)root=root?.parentElement;if(!root||Math.abs(root.box.width-c.underlay.width)>.05||Math.abs(root.box.height-c.underlay.height)>.05||!this.skinKeys(root).includes(c.underlay.key))return false;const rm=root._presentationWorld??root.world,nm=n._presentationWorld??n.world,det=rm?.[0]*rm?.[3]-rm?.[1]*rm?.[2];if(!det||!nm)return false;const [a,b,cc,d,x,y]=rm,relative=compose([d/det,-b/det,-cc/det,a/det,(cc*y-d*x)/det,(b*x-a*y)/det],nm);if(!c.underlay.relativeMatrix?.every((v,i)=>Number.isFinite(v)&&Math.abs(v-relative[i])<.001))return false;const style=this.styles.of(root),cache=this.underlayStyles??=new WeakMap();let value=cache.get(style);if(!value){value=staticUnderlayStyle(style);cache.set(style,value);}return value.opaque&&value.signature===c.underlay.signature;}
  skin(n) {
    if(n.name==='img'&&/^(?:data:image\/png[;,]|blob:)/i.test(n.src))return null;
    const pseudoChanges=[];
    for(const kind of ['before','after']){
      const presented=n[kind==='before'?'generatedBefore':'generatedAfter']?.computed??n._paintPseudos?.[kind]?.computed;
      if(presented){const base=this.styles.of(n,kind);for(const key of ['opacity','transform','filter','boxShadow'])if((presented[key]??'')!==(base[key]??''))pseudoChanges.push({kind,key});}
    }
    const active=this.tree.activeAppearance?.has(n),activePath=[];
    for(let p=n;p&&activePath.length<3;p=p.parentElement)activePath.push(p.matches(':active'));
    // Transformed image backgrounds stay in the live drawing path. Baking a
    // rotated shell into a bitmap and then transforming it a second time adds
    // another sampling pass around the watercolor silhouette.
    const transformedImage = n.computed?.transform && n.computed.transform !== "none" &&
        /url\(/.test(n.computed.backgroundImage || "") &&
        !n.text.trim();
    // Replaced images rotate from their original decoded texture. A small
    // baked clone would downsample once before the live transform and again
    // at presentation, losing watercolor detail and changing the silhouette.


    if(splitLayers(n.computed?.boxShadow??'').some(shadow=>{const tokens=split(shadow.replace(/(?:rgba?|hsla?)\([^)]*\)|#[a-f\d]+/gi,'')).map(v=>this.styles.px(v,0)).filter(Number.isFinite);return Math.abs(tokens[3]??0)>=300||(tokens[2]??0)>=300;}))return null;
    const dpr = this.host.size().dpr ?? 1;
    const atlases = dpr > 2 ? [skins3x, skins2x, skins] : dpr > 1 ? [skins2x, skins3x, skins] : [skins];
    const keys = this.skinKeys(n);
    let text;
    const textMatches=c=>!c.includesText||(c.text===(text??=n.name==='select'?(n.options.find(o=>o.selected)??n.options[0])?.text?.trim()??'':n.text.trim()));
    let requested = false;
    for (const atlas of atlases) {
      const match = keys.flatMap(key=>atlas[key]??[]).filter(
        (c) =>
          (c.affineMatrix===undefined||validAffine(c.affineMatrix,c.affineOrigin)) && (!c.affineViewport||affineViewportMatches(c,n._presentationWorld??n.world,this.host.size())) && this.underlayMatches(c,n) &&
          Math.abs(c.width - n.box.width) < 1 &&
          Math.abs(c.height - n.box.height) < 1 &&
          (!transformedImage||c.affineMatrix||c.liveFilter) &&
          (c.layerOrigin===undefined||this.layerMoving(this.phaseRoot(c,n))) &&
          (c.contextRoot===undefined||(c.contextVersion===2&&(c.contextActive??c.rasterScale!==1)&&this.contextScaling(c,n))) &&
          pseudoChanges.every(p=>(p.key==='opacity'||p.key==='transform'&&c.pseudoLayers?.[p.kind]?.liveTransform)&&c.pseudoLayers?.[p.kind]) &&
          Object.entries(c.pseudoLayers??{}).every(([kind,layer])=>!layer.liveTransform||(layer.filter||'none')===((this.host.animationEvents?.style(n,kind)??this.styles.of(n,kind)).filter||'none')) &&
          (!active||!!c.state?.activePath) &&
          (!c.state?.activePath||c.state.activePath.every((v,i)=>v===activePath[i])) &&
          (!c.state || (c.state.disabled === !!n.disabled &&
            (c.state.focusVisible === undefined || c.state.focusVisible === n.matches(':focus-visible')) &&
            c.state.pressed === n.getAttribute('aria-pressed') &&
            c.state.checked === n.getAttribute('aria-checked'))) &&
          (!c.state?.togglePath||c.state.togglePath.every(v=>{let p=n;for(let i=0;i<v.index;i++)p=p?.parentElement;return !!p?.open===v.open;})) &&
          textMatches(c),
      ).sort((a,b)=>Number(!!b.underlay)-Number(!!a.underlay)||Number(!!b.affineMatrix)-Number(!!a.affineMatrix)||(a.affineMatrix&&b.affineMatrix?this.affinePreference(a,b,n):0)||Number(!!b.pseudoLayers)-Number(!!a.pseudoLayers)||Number(!!b.nativeControl)-Number(!!a.nativeControl)||Number(b.rasterScale!==undefined)-Number(a.rasterScale!==undefined)||(a.rasterScale!==undefined&&b.rasterScale!==undefined?this.contextScore(a,n)-this.contextScore(b,n):0)||Number(b.layerOrigin!==undefined)-Number(a.layerOrigin!==undefined)||Number(b.phaseSpace==='layout')-Number(a.phaseSpace==='layout')||Number(!!b.state?.togglePath)-Number(!!a.state?.togglePath)||this.phaseScore(a,n)-this.phaseScore(b,n))[0];
      if (!match) continue;
      // Load only the preferred matching density. Reuse a cached fallback when
      // moving between monitors without downloading every density on startup.
      const image = requested ? this.host.images?.get(match.file) : this.host.getImage(match.file);
      requested = true;
      if (image) return { ...match, image };
    }
    return null;
  }
  skinLayer(n,skin,kind,opacity){
    const layer=skin?.pseudoLayers?.[kind];if(!layer)return;
    const s=this.host.animationEvents?.style(n,kind)??this.styles.of(n,kind),image=this.host.getImage(layer.file),alpha=Number(s.opacity);
    if(!image||!alpha||s.display==='none')return;
    const c=this.ctx;c.save();c.globalAlpha=opacity*alpha;
    if(s.mixBlendMode&&s.mixBlendMode!=='normal')c.globalCompositeOperation=s.mixBlendMode;
    if(layer.liveTransform){
      const b=n.borders??[0,0,0,0],aw=n.box.width-b[1]-b[3],ah=n.box.height-b[0]-b[2],font=this.number(s.fontSize,16),px=(v,extent)=>this.styles.px(v,extent,font),left=px(s.left,aw),right=px(s.right,aw),top=px(s.top,ah),bottom=px(s.bottom,ah);
      const horizontal=['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((v,k)=>v+(px(s[k],aw)||0),0),vertical=['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((v,k)=>v+(px(s[k],aw)||0),0);
      const width=Number.isFinite(px(s.width,aw))?px(s.width,aw)+(s.boxSizing==='border-box'?0:horizontal):aw-(left||0)-(right||0),height=Number.isFinite(px(s.height,ah))?px(s.height,ah)+(s.boxSizing==='border-box'?0:vertical):ah-(top||0)-(bottom||0),x=b[3]+(Number.isFinite(left)?left:aw-(right||0)-width),y=b[0]+(Number.isFinite(top)?top:ah-(bottom||0)-height);
      const origin=String(s.transformOrigin||'50% 50%').split(/\s+/),ox=x+(px(origin[0],width)||0),oy=y+(px(origin[1]??origin[0],height)||0);
      c.translate(ox,oy);transform(c,s.transform,width,height,(v,extent)=>px(v,extent)||0);c.translate(-ox,-oy);
    }
    c.drawImage(image,-(skin.padX??skin.pad),-(skin.padY??skin.pad),image.width/(skin.density??1),image.height/(skin.density??1));c.restore();
  }
  imageFilter(n,dpr) {
    const s=n.computed,m=n.world;if(!s||!m)return null;
    const key=[s.filter,s.color,s.fontSize,this.styles.viewport.width,this.styles.viewport.height,dpr,...m.slice(0,4)],old=this.imageFilters.get(n);
    if(old&&old.key.every((v,i)=>v===key[i]))return old.value;
    const value=canvasImageFilter(s.filter,m,dpr,v=>this.styles.px(v,0,this.number(s.fontSize,16)),s.color);
    this.imageFilters.set(n,{key,value});return value;
  }
  compositeOpacity(n,dpr,parentOpacity) {
    const alpha=Number(n.computed?.opacity),filter=n.computed?.filter;
    if(!(alpha>0&&(alpha<1||filter&&filter!=='none'))||this.opacityRoot===n)return false;
    const layered=!n.childElementCount&&liveFilterKeys.size&&this.skinKeys(n).some(k=>liveFilterKeys.has(k));
    if(!n.childElementCount&&!layered)return false;
    const material=filter&&filter!=='none'||layered?this.skin(n):null;
    if(material?.bakedFilter&&material.graphic&&!material.liveFilter)return false;
    const filtered=filter&&filter!=='none'&&(typeof this.ctx.filter==='string'||material?.liveFilter);
    if(!(alpha>0&&(alpha<1||filtered))||(!n.childElementCount&&!material?.liveFilter)||this.opacityRoot===n)return false;
    const matrix=n.world,det=matrix[0]*matrix[3]-matrix[1]*matrix[2];if(!det)return false;
    const aligned=!filtered&&unitLinear(matrix)&&unitLinear(n._presentationWorld??matrix);
    let pad=material?.liveFilter?Math.max(32,Math.ceil(material.pad??0)):32;
    const [a,b,c,d,x,y]=matrix,inv=[d/det,-b/det,-c/det,a/det,(c*y-d*x)/det,(b*x-a*y)/det];
    const nodes=[];const visit=p=>{nodes.push(p);if(p.generatedBefore)visit(p.generatedBefore);if(p.generatedAfter)visit(p.generatedAfter);for(const q of Object.values(p._paintPseudos??{}))visit(q);for(const q of p._children)if(q.nodeType===1)visit(q);};visit(n);
    for(const p of nodes)if(p.computed?.outlineStyle==='solid')pad=Math.max(pad,this.number(p.computed.outlineWidth)+Math.max(0,this.styles.px(p.computed.outlineOffset,0,this.number(p.computed.fontSize,16))||0));
    // CSS overflow is visible by default. A moving descendant may extend far
    // beyond its parent's layout box; the group surface must contain that ink.
    let minX=-pad,minY=-pad,maxX=n.box.width+pad,maxY=n.box.height+pad;
    for(const p of nodes){if(p===n||p.layoutHidden||p.computed?.display==='none'||p.computed?.visibility==='hidden'||Number(p.computed?.opacity)===0||!p.world||!p.box)continue;const m=compose(inv,p.world);for(const [x,y]of [[0,0],[p.box.width,0],[0,p.box.height],[p.box.width,p.box.height]]){const px=m[0]*x+m[2]*y+m[4],py=m[1]*x+m[3]*y+m[5];minX=Math.min(minX,px-pad);minY=Math.min(minY,py-pad);maxX=Math.max(maxX,px+pad);maxY=Math.max(maxY,py+pad);}}
    const originX=Math.floor(minX*dpr)/dpr,originY=Math.floor(minY*dpr)/dpr;
    let left=aligned?Math.floor((matrix[4]+minX)*dpr):0,top=aligned?Math.floor((matrix[5]+minY)*dpr):0;
    let right=aligned?Math.ceil((matrix[4]+maxX)*dpr):0,bottom=aligned?Math.ceil((matrix[5]+maxY)*dpr):0;
    if(aligned){
      // An unfiltered translation-only group cannot bring pixels outside its
      // destination surface back into view. Crop on integer physical pixels:
      // preserve sampling phase and DPR while avoiding oversized fade layers.
      left=Math.max(0,left);top=Math.max(0,top);
      if(Number.isFinite(this.ctx.canvas?.width))right=Math.min(this.ctx.canvas.width,right);
      if(Number.isFinite(this.ctx.canvas?.height))bottom=Math.min(this.ctx.canvas.height,bottom);
    }
    const width=aligned?right-left:Math.ceil(maxX*dpr)-originX*dpr,height=aligned?bottom-top:Math.ceil(maxY*dpr)-originY*dpr;
    if(aligned&&(width<=0||height<=0))return true;
    if(!Number.isFinite(width+height)||width<=0||height<=0||width*height>4194304)return false;
    const cache=filtered?this.colorLayers.probe({root:n,nodes,host:this.host,filter,width,height,originX,originY},p=>p===n?material:this.skin(p)):null;
    if(cache?.hit){
      const target=this.ctx;target.save();this.clipAncestors(n,dpr);target.setTransform(...matrix.map(v=>v*dpr));target.globalAlpha=parentOpacity*alpha;
      target.imageSmoothingEnabled=true;if('imageSmoothingQuality'in target)target.imageSmoothingQuality='low';
      target.drawImage(cache.prior.output,originX,originY,width/dpr,height/dpr);target.restore();this.nodes.push(...cache.prior.painted);return true;
    }
    const depth=this.opacityDepth??0,surface=cache?(cache.prior?.surface??this.host.makeCanvas()):((this.opacitySurfaces??=[])[depth]??=this.host.makeCanvas());
    if(surface.width!==width)surface.width=width;if(surface.height!==height)surface.height=height;
    const context=surface.getContext('2d');context.setTransform(1,0,0,1,0,0);context.clearRect(0,0,width,height);
    const oldContext=this.ctx,oldNodes=this.nodes,worlds=nodes.map(p=>p.world),presentations=nodes.map(p=>p._presentationWorld),style=n.computed,oldRoot=this.opacityRoot,oldComposite=this.compositing;
    let painted;
    try {
      const local=aligned?[1,0,0,1,-left/dpr,-top/dpr]:compose([1,0,0,1,-originX,-originY],inv);
      nodes.forEach((p,i)=>{p._presentationWorld??=worlds[i];if(worlds[i])p.world=compose(local,worlds[i]);});
      n.computed={...style,opacity:'1',mixBlendMode:'normal',...(filtered?{filter:'none'}:{})};this.ctx=context;this.nodes=[];this.compositing=n;this.opacityRoot=n;this.opacityDepth=depth+1;
      this.node(n,dpr,1,false,null,true);painted=this.nodes;
    }finally {nodes.forEach((p,i)=>{p.world=worlds[i];p._presentationWorld=presentations[i];});n.computed=style;this.ctx=oldContext;this.nodes=oldNodes;this.compositing=oldComposite;this.opacityRoot=oldRoot;this.opacityDepth=depth;}
    const target=this.ctx;let output=surface;
    if(filtered){
      if(typeof target.filter==='string'){
        output=cache?(cache.prior?.output!==surface&&cache.prior?.output||this.host.makeCanvas()):((this.filterSurfaces??=[])[depth]??=this.host.makeCanvas());
        if(output.width!==width)output.width=width;if(output.height!==height)output.height=height;
        const fc=output.getContext('2d');fc.setTransform(1,0,0,1,0,0);fc.filter='none';fc.clearRect(0,0,width,height);
        // Canvas filters ignore the current transform. Apply CSS-length
        // effects in the physical local surface, then transform the result.
        fc.filter=String(filter).replace(/(-?(?:\d*\.)?\d+)px\b/g,(_,v)=>(Number(v)*dpr)+'px');fc.drawImage(surface,0,0);fc.filter='none';
      }else applyColorFilter(context,width,height,filter);
    }
    target.save();this.clipAncestors(n,dpr);
    target.setTransform(...(aligned?[1,0,0,1,0,0]:matrix.map(v=>v*dpr)));target.globalAlpha=parentOpacity*alpha;
    if(style.mixBlendMode&&style.mixBlendMode!=='normal')target.globalCompositeOperation=style.mixBlendMode;
    target.imageSmoothingEnabled=true;if('imageSmoothingQuality'in target)target.imageSmoothingQuality='low';
    if(aligned)target.drawImage(output,left,top);else target.drawImage(output,originX,originY,width/dpr,height/dpr);target.restore();this.nodes.push(...painted);
    if(cache)this.colorLayers.store(cache,{surface,output,painted});return true;
  }
  compositeMotion(n,dpr,parentOpacity){
    const motion=this.host.animationEvents,transitions=motion?.transitions.get(n);
    if(this.compositing||!transitions?.has('transform')||!n.childElementCount||n.box.width>1000||n.box.height>1000)return false;
    if(contextualRoots.has(skinKey(n)))return false;
    if((n.box.width+192)*(n.box.height+192)*dpr*dpr>4194304||[...(motion.running.get(n)?.values()??[])].some(e=>!e.ended))return false;
    if([...transitions.keys()].some(k=>!['transform','opacity'].includes(k)))return false;
    const nodes=[];
    const visit=p=>{nodes.push(p);if(p.generatedBefore)visit(p.generatedBefore);if(p.generatedAfter)visit(p.generatedAfter);for(const q of Object.values(p._paintPseudos??{}))visit(q);for(const c of p._children)if(c.nodeType===1)visit(c);};visit(n);
    if(nodes.some(p=>(p!==n&&(motion.transitions.get(p)?.size||[...(motion.running.get(p)?.values()??[])].some(e=>!e.ended)))||(p.computed?.backdropFilter&&p.computed.backdropFilter!=='none')))return false;
    const matrix=n.world,det=matrix[0]*matrix[3]-matrix[1]*matrix[2];if(!det)return false;
    const [a,b,c,d,x,y]=matrix,inv=[d/det,-b/det,-c/det,a/det,(c*y-d*x)/det,(b*x-a*y)/det];
    const pad=96,key=[this.tree.revision,this.tree.styleRevision,this.host.images?.size,n.box.width,n.box.height,dpr].join('|');
    let cache=this.motionSurface;
    if(cache?.node!==n||cache.key!==key||cache.styles.length!==nodes.length||cache.styles.some((s,i)=>s!==this.styles.of(nodes[i]))){
      const surface=cache?.surface??this.host.makeCanvas(),width=Math.ceil((n.box.width+pad*2)*dpr),height=Math.ceil((n.box.height+pad*2)*dpr);
      if(surface.width!==width)surface.width=width;if(surface.height!==height)surface.height=height;
      const context=surface.getContext('2d');context.setTransform(1,0,0,1,0,0);context.clearRect(0,0,width,height);
      const oldContext=this.ctx,oldNodes=this.nodes,worlds=nodes.map(p=>p.world),presentations=nodes.map(p=>p._presentationWorld),style=n.computed;
      try{
        nodes.forEach((p,i)=>{p._presentationWorld??=worlds[i];if(worlds[i])p.world=compose([1,0,0,1,pad,pad],compose(inv,worlds[i]));});
        n.computed={...style,opacity:'1'};this.ctx=context;this.nodes=[];this.compositing=n;
        this.node(n,dpr,1,false,null,true);
        cache={node:n,key,surface,nodes:this.nodes,styles:nodes.map(p=>this.styles.of(p))};this.motionSurface=cache;
      }finally{nodes.forEach((p,i)=>{p.world=worlds[i];p._presentationWorld=presentations[i];});n.computed=style;this.ctx=oldContext;this.nodes=oldNodes;this.compositing=null;}
    }
    const context=this.ctx;context.save();
    this.clipAncestors(n,dpr);
    context.setTransform(...matrix.map(v=>v*dpr));context.globalAlpha=parentOpacity*Number(n.computed.opacity);context.imageSmoothingEnabled=true;if('imageSmoothingQuality'in context)context.imageSmoothingQuality='low';context.drawImage(cache.surface,-pad,-pad,cache.surface.width/dpr,cache.surface.height/dpr);context.restore();this.nodes.push(...cache.nodes);return true;
  }
  clipShape(value,w,h){
    if(!value||value==='none')return false;const c=this.ctx,text=String(value).trim(),pair=(part)=>split(part).map((v,i)=>this.styles.px(v,i%2?h:w));
    if(text.startsWith('polygon(')&&text.endsWith(')')){const parts=splitLayers(text.slice(8,-1));if(/^(?:nonzero|evenodd)$/.test(parts[0]))parts.shift();const points=parts.map(pair);if(points.length<3||points.some(p=>p.length!==2||!p.every(Number.isFinite)))return false;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.clip(text.includes('evenodd')?'evenodd':'nonzero');return true;}
    const m=text.match(/^(ellipse|circle)\((.*)\)$/);if(m){const [radius,at]=m[2].split(/\s+at\s+/),xy=at?pair(at):[w/2,h/2],r=split(radius),rx=this.styles.px(r[0]||'50%',m[1]==='circle'?Math.sqrt((w*w+h*h)/2):w),ry=m[1]==='circle'?rx:this.styles.px(r[1]||r[0]||'50%',h);if(![...xy,rx,ry].every(Number.isFinite)||rx<0||ry<0)return false;c.beginPath();c.ellipse(xy[0],xy[1],rx,ry,0,0,Math.PI*2);c.clip();return true;}
    const inset=text.match(/^inset\(([^)]+)\)$/);if(inset&&!inset[1].includes('round')){const v=split(inset[1]),a=[v[0],v[1]??v[0],v[2]??v[0],v[3]??v[1]??v[0]].map((n,i)=>this.styles.px(n,i%2?w:h));if(!a.every(Number.isFinite))return false;c.beginPath();c.rect(a[3],a[0],Math.max(0,w-a[1]-a[3]),Math.max(0,h-a[0]-a[2]));c.clip();return true;}
    return false;
  }
  radius(s,w,h) {
    const key=w+'|'+h;const cache=this.radiusCache.get(s);if(cache?.has(key))return cache.get(key);
    const values=split(String(s.borderRadius||'0').split('/')[0]);
    const corners=['TopLeft','TopRight','BottomRight','BottomLeft'].map((side,i)=>this.number(s['border'+side+'Radius']||values[i]||values[i===2?0:i===3?1:0]||values[0],Math.min(w,h)));
    const result=corners.every(v=>v===corners[0])?corners[0]:corners;const valuesBySize=cache??new Map();if(valuesBySize.size>=32)valuesBySize.clear();valuesBySize.set(key,result);this.radiusCache.set(s,valuesBySize);return result;
  }
  expandRadius(r,delta){return Array.isArray(r)?r.map(v=>Math.max(0,v+delta)):Math.max(0,r+delta);}
  round(x, y, w, h, r,append=false) {
    if(Array.isArray(r)){
      const c=this.ctx,scale=Math.min(1,w/Math.max(1,r[0]+r[1]),w/Math.max(1,r[2]+r[3]),h/Math.max(1,r[0]+r[3]),h/Math.max(1,r[1]+r[2])),[a,b,d,e]=r.map(v=>Math.max(0,v*scale)),k=.5522847498307936;
      if(!append)c.beginPath();c.moveTo(x+a,y);c.lineTo(x+w-b,y);c.bezierCurveTo(x+w-b+b*k,y,x+w,y+b-b*k,x+w,y+b);c.lineTo(x+w,y+h-d);c.bezierCurveTo(x+w,y+h-d+d*k,x+w-d+d*k,y+h,x+w-d,y+h);c.lineTo(x+e,y+h);c.bezierCurveTo(x+e-e*k,y+h,x,y+h-e+e*k,x,y+h-e);c.lineTo(x,y+a);c.bezierCurveTo(x,y+a-a*k,x+a-a*k,y,x+a,y);c.closePath();return;
    }
    const c = this.ctx;
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    if(!append)c.beginPath();
    if (typeof c.roundRect === "function") {
      c.roundRect(x, y, w, h, r);
      return;
    }
    // CSS radii are circular arcs. A quadratic curve with its control point at
    // the corner bows outward and is visibly different at DPR 3.
    const k = r * 0.5522847498307936;
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.bezierCurveTo(x + w - r + k, y, x + w, y + r - k, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.bezierCurveTo(x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.bezierCurveTo(x + r - k, y + h, x, y + h - r + k, x, y + h - r);
    c.lineTo(x, y + r);
    c.bezierCurveTo(x, y + r - k, x + r - k, y, x + r, y);
    c.closePath();
  }
  number(v, n = 0) {
    return this.styles.px(v, n) || 0;
  }
  draw() {
    const { width, height, dpr = 1 } = this.host.size();
    const canvas = this.host.canvas;
    if (canvas.width !== Math.round(width * dpr))
      canvas.width = Math.round(width * dpr);
    if (canvas.height !== Math.round(height * dpr))
      canvas.height = Math.round(height * dpr);
    this.tree.ensureLayout();
    this.host.sampleMotion?.();
    this.colorLayers.prune();
    if(!this.overlayCache?.draw(width,height,dpr))this.paintDocument(width,height,dpr);
    for (const n of this.tree.modals) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.fillStyle =
        this.styles.of(n, "backdrop").backgroundColor || "rgba(20,44,50,.45)";
      this.ctx.fillRect(0, 0, width, height);
      this.node(n, dpr, 1, true);
    }

    this.tree.deliverResizes();
  }
  paintDocument(width,height,dpr) {
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, width, height);
    this.ctx.fillStyle = "white";
    this.ctx.fillRect(0, 0, width, height);
    this.nodes = [];
    const root=this.tree.documentElement,body=this.tree.body,rs=root.computed??this.styles.of(root),bs=body&&(body.computed??this.styles.of(body));
    this.canvasBackgroundNode=transparent(rs.backgroundColor)&&(!rs.backgroundImage||rs.backgroundImage==='none')&&bs&&bs.display!=='none'?body:root;
    const background=this.canvasBackgroundNode===body?bs:rs;
    this.ctx.setTransform(dpr,0,0,dpr,0,0);
    this.background(null,{fontSize:background.fontSize,color:background.color,backgroundColor:background.backgroundColor==='currentColor'?background.color:background.backgroundColor,backgroundImage:background.backgroundImage,backgroundSize:background.backgroundSize,backgroundPosition:background.backgroundPosition,backgroundRepeat:background.backgroundRepeat},width,height,0);
    if(this.motionSurface&&!this.host.animationEvents?.transitions.get(this.motionSurface.node)?.has('transform')){this.motionSurface.surface.width=1;this.motionSurface.surface.height=1;this.motionSurface=null;}
    this.node(this.tree.documentElement, dpr);
  }
  node(
    n,
    dpr,
    parentOpacity = 1,
    topLayer = false,
    stack = null,
    force = false,
  ) {
    if (this.scrollOmissions?.has(n)) return;
    if (n.modal && !topLayer) return;
    if (n.computed?.display === "contents" && !n.layoutHidden) {
      for(const child of n._children) {
        if(child.nodeType===3) {
          for(const run of child.textRuns ?? [])this.text(run,n.parent.box,child.computed??n.parent.computed);
        } else this.node(child,dpr,parentOpacity,false,stack);
      }
      return;
    }
    if (n.layoutHidden) return;
    const s = n.computed ?? this.styles.of(n),
      c = this.ctx,
      b = n.box;
    if (s.visibility === "hidden" || s.display === "none") return;
    const opacity = parentOpacity * (Number(s.opacity) || 0);
    if (!opacity) return;
    const positioned =
      s.position !== "static" &&
      s.zIndex !== "" &&
      s.zIndex !== "auto" &&
      Number.isFinite(Number(s.zIndex));
    if (stack && !force && positioned) {
      stack.queue.push({
        node: n,
        opacity: parentOpacity,
        z: Number(s.zIndex),
      });
      return;
    }
    if(this.compositeOpacity(n,dpr,parentOpacity)||this.compositeMotion(n,dpr,parentOpacity))return;
    const ownStack =
        !stack ||
        positioned ||
        Number(s.opacity) < 1 ||
        (s.transform && s.transform !== "none") ||
        (s.filter && s.filter !== "none"),
      layer = ownStack ? { owner: n, queue: [] } : stack;
    c.save();
    this.clipAncestors(n,dpr);
    const m = n.world ?? [1, 0, 0, 1, b.x, b.y];
    c.setTransform(
      m[0] * dpr,
      m[1] * dpr,
      m[2] * dpr,
      m[3] * dpr,
      m[4] * dpr,
      m[5] * dpr,
    );
    c.globalAlpha = opacity;
    c.globalCompositeOperation=s.mixBlendMode&&s.mixBlendMode!=='normal'?s.mixBlendMode:'source-over';
    c.imageSmoothingEnabled = !["pixelated", "crisp-edges"].includes(
      s.imageRendering,
    );
    if ("imageSmoothingQuality" in c)
      c.imageSmoothingQuality = dpr > 1 ? "high" : "low";
    const radius = this.radius(s,b.width,b.height);
    if (
      s.backdropFilter &&
      s.backdropFilter !== "none" &&
      typeof c.filter === "string"
    ) {
      const surface = (this.backdropSurface ??= this.host.makeCanvas());
      if(surface.width!==this.host.canvas.width)surface.width = this.host.canvas.width;
      if(surface.height!==this.host.canvas.height)surface.height = this.host.canvas.height;
      surface.getContext("2d").clearRect(0,0,surface.width,surface.height);
      surface.getContext("2d").drawImage(this.host.canvas, 0, 0);
      c.save();
      this.round(0, 0, b.width, b.height, radius);
      c.clip();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.filter = s.backdropFilter;
      c.drawImage(surface, 0, 0);
      c.restore();
    }
    if (!n._pseudoOwner) this.nodes.push(n);
    const skin = this.skin(n);
    if (skin) this.scrollMaterials?.add(n);
    if(!skin)this.clipShape(s.clipPath,b.width,b.height);
    if (skin) {
      if('imageSmoothingQuality'in c)c.imageSmoothingQuality='low';
      const x = -(skin.padX ?? skin.pad), y = -(skin.padY ?? skin.pad);
      // Texture pixels are physical pixels; layout and input stay in CSS pixels.
      const density=(skin.density??1)*(skin.rasterScale??1);
      if(skin.affineMatrix){const [a,b,cc,d,tx,ty]=skin.affineMatrix,det=a*d-b*cc,inv=[d/det,-b/det,-cc/det,a/det,(cc*ty-d*tx)/det,(b*tx-a*ty)/det],t=compose(m,compose(inv,[1,0,0,1,...skin.affineOrigin]));c.setTransform(...t.map(v=>v*dpr));c.drawImage(skin.image,0,0,skin.image.width/(skin.density??1),skin.image.height/(skin.density??1));c.setTransform(...m.map(v=>v*dpr));}
      else if (density!==1)
        c.drawImage(skin.image, x, y, skin.image.width / density, skin.image.height / density);
      else c.drawImage(skin.image, x, y);
      this.skinLayer(n,skin,'before',opacity);
    }
    else {if(s.filter&&s.filter!=='none'&&typeof c.filter==='string')c.filter=n.name==='img'?(this.imageFilter(n,dpr)??s.filter):s.filter;this.background(n,n===this.canvasBackgroundNode?Object.assign(Object.create(s),{backgroundColor:'transparent',backgroundImage:'none'}):s,b.width,b.height,radius);}
    if (!skin && n.name === "img") {
      const image = this.host.getImage(n.src);
      if (image) {
        // Match CSS image downsampling; high-order interpolation changes the
        // watercolor detail compared with the browser's image renderer.
        if ("imageSmoothingQuality" in c) c.imageSmoothingQuality = "medium";
        const p=n.padding??[0,0,0,0],border=n.borders??[0,0,0,0],insets=p.map((v,i)=>v+border[i]),
          x=insets[3],y=insets[0],width=Math.max(0,b.width-insets[1]-x),height=Math.max(0,b.height-insets[2]-y);
        c.save();
        const corners=Array.isArray(radius)?radius:[radius,radius,radius,radius],inner=corners.map((r,i)=>Math.max(0,r-Math.min(insets[[0,0,2,2][i]],insets[[3,1,1,3][i]])));
        this.round(x,y,width,height,inner);
        c.clip();
        const fit=s.objectFit||'fill',scale=fit==='cover'?Math.max(width/image.width,height/image.height):fit==='none'?1:Math.min(fit==='scale-down'?1:Infinity,width/image.width,height/image.height),
          imageWidth=fit==='fill'?width:image.width*scale,imageHeight=fit==='fill'?height:image.height*scale;
        const pos = String(s.objectPosition || "50% 50%").split(/\s+/),
          coord = (v, free) =>
            v === "center"
              ? free / 2
              : v === "right" || v === "bottom"
                ? free
                : v?.endsWith("%")
                  ? (free * parseFloat(v)) / 100
                  : this.number(v, free);
        let dx=x+coord(pos[0],width-imageWidth),dy=y+coord(pos[1]??"50%",height-imageHeight),dw=imageWidth,dh=imageHeight;
        const presented=n._presentationWorld??m;
        let transformed=false;for(let p=n;p;p=p.parentElement)if(p.computed?.transform&&p.computed.transform!=='none'){transformed=true;break;}
        if(!transformed&&presented&&Math.abs(presented[0]-1)<1e-7&&Math.abs(presented[3]-1)<1e-7&&Math.abs(presented[1])<1e-7&&Math.abs(presented[2])<1e-7){
          const left=Math.round(presented[4]+dx),top=Math.round(presented[5]+dy);dw=Math.round(presented[4]+dx+dw)-left;dh=Math.round(presented[5]+dy+dh)-top;dx=left-presented[4];dy=top-presented[5];
        }
        c.drawImage(image,dx,dy,dw,dh);
        c.restore();
      }
    }
    if (n.name === "svg") {
      if (skin) c.globalAlpha = 0;
      drawSvg(this, n);
      c.globalAlpha = opacity;
    }
    if (n.name === "canvas" && n.surface)
      c.drawImage(n.surface, 0, 0, b.width, b.height);
    if (!skin?.includesText)
      for (const run of n.textRuns ?? []) this.text(run, b,s);
    if (n.name === "select" && s.appearance !== "none" && !skin?.control) {
      c.save();
      c.strokeStyle = s.color;
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(b.width - 13, b.height / 2 - 2);
      c.lineTo(b.width - 9, b.height / 2 + 2);
      c.lineTo(b.width - 5, b.height / 2 - 2);
      c.stroke();
      c.restore();
    }
    if (n.name === "input" && n.type === "range") {
      const min = Number(n.attribs.min ?? 0),
        max = Number(n.attribs.max ?? 100),
        value = (Number(n.value) - min) / (max - min || 1),
        cy = b.height / 2;
      c.fillStyle = "#424242";
      this.round(0, cy - 3, b.width, 6, 3);
      c.fill();
      c.fillStyle = s.accentColor || "#519ca9";
      this.round(0, cy - 3, b.width * value, 6, 3);
      c.fill();
      c.beginPath();
      c.arc(7 + (b.width - 14) * value, cy, 7, 0, Math.PI * 2);
      c.fill();
    }
    if (
      n.name === "input" &&
      ["checkbox", "radio"].includes(n.type) &&
      s.appearance !== "none"
    ) {
      const size = Math.min(b.width, b.height),
        accent = s.accentColor || "#40788a";
      c.strokeStyle = "#78a4ae";
      c.lineWidth = 1;
      c.fillStyle = n.checked ? accent : "#fff";
      if (n.type === "radio") {
        c.beginPath();
        c.arc(size / 2, size / 2, (size - 1) / 2, 0, Math.PI * 2);
        c.fillStyle = "#fff";
        c.fill();
        c.stroke();
        if (n.checked) {
          c.beginPath();
          c.arc(size / 2, size / 2, size * 0.25, 0, Math.PI * 2);
          c.fillStyle = accent;
          c.fill();
        }
      } else {
        c.fillRect(0.5, 0.5, size - 1, size - 1);
        c.strokeRect(0.5, 0.5, size - 1, size - 1);
        if (n.checked) {
          c.strokeStyle = "#fff";
          c.beginPath();
          c.moveTo(size * 0.2, size * 0.5);
          c.lineTo(size * 0.43, size * 0.73);
          c.lineTo(size * 0.82, size * 0.25);
          c.stroke();
        }
      }
    }
    if (!skin && n.name === "summary" && n.computed.display === "block") {
      c.fillStyle = s.color;
      c.beginPath();
      const yy = this.number(s.fontSize, 16) * 0.6;
      c.moveTo(0, yy - 4);
      c.lineTo(n.parent.open ? 8 : 7, n.parent.open ? yy - 4 : yy);
      c.lineTo(n.parent.open ? 4 : 0, yy + 4);
      c.fill();
    }
    if (!skin && !n.generatedBefore) this.pseudo(n, "before", dpr, opacity);
    const children = [
      !skin && n.generatedBefore,
      ...n._children,
      !skin && n.generatedAfter,
    ]
      .filter(Boolean)
      .sort(
        (a, b) => {
          const z=n=>parseInt(n.computed?.zIndex)||0;
          const positioned=n=>n.nodeType===1&&((n.computed?.position&&n.computed.position!=='static')||(n.computed?.transform&&n.computed.transform!=='none'));
          return z(a)-z(b)||Number(positioned(a))-Number(positioned(b));
        },
      );
    // No ancestor Canvas save/clip is left active while entering a child.
    // Each child applies its CSS clipping chain, so viewport-fixed descendants
    // can escape an ordinary scroll/overflow ancestor just as in the browser.
    c.restore();
    const cachedChild=this.scrollCache?.prepare(n,dpr,opacity,children,skin);
    for (const child of n.name === "svg" || skin?.graphic ? [] : children) {
      if(cachedChild?.(child))continue;
      if (child.nodeType === 3) {
        if (!skin?.includesText && child.textRuns?.length) {
          c.save();this.restoreNodePaint(n,dpr,opacity,true);
          for (const run of child.textRuns ?? []) this.text(run, b,child.computed??s);
          c.restore();
        }
      } else this.node(child, dpr, opacity, false, layer);
    }
    const paintAfter=!skin&&!n.generatedAfter&&this.styles.mayGeneratePseudo(n,'after');
    if(skin?.foregroundFile||skin?.pseudoLayers?.after||paintAfter){
      c.save();this.restoreNodePaint(n,dpr,opacity,true);
      // A positioned pseudo above a transformed child belongs in front of that
      // child's stacking context. Its reusable decoration is drawn separately.
      if(skin?.foregroundFile) {
        const foreground=this.host.getImage(skin.foregroundFile);
        if(foreground)c.drawImage(foreground,-(skin.padX??skin.pad),-(skin.padY??skin.pad),
          foreground.width/(skin.density??1),foreground.height/(skin.density??1));
      }
      this.skinLayer(n,skin,'after',opacity);
      if (paintAfter) this.pseudo(n, "after", dpr, opacity);
      c.restore();
    }
    if (ownStack) {
      const queue=layer.queue.sort((a,b)=>a.z-b.z);
      if(n===this.tree.documentElement&&!this.overlayCapture)this.overlayCache?.remember(queue);
      const capture=this.overlayCapture;
      if(capture && n===this.tree.documentElement && !capture.tail){
        const at=queue.findIndex(item=>item.node===capture.anchor);
        if(at>=0)capture.tail=queue.splice(at);
      }
      for (const item of queue)
        this.node(item.node, dpr, item.opacity, false, null, true);
    }
    if(!skin)this.outline(n,dpr,opacity,radius);
  }
  outline(n,dpr,opacity,radius){
    const s=n.computed;if(s.outlineStyle!=='solid')return;
    const width=this.number(s.outlineWidth);if(!width)return;
    const offset=this.styles.px(s.outlineOffset,0,this.number(s.fontSize,16))||0,b=n.box,c=this.ctx;
    if(b.width+offset*2+width<=0||b.height+offset*2+width<=0)return;
    c.save();this.restoreNodePaint(n,dpr,opacity);
    this.clipShape(s.clipPath,b.width,b.height);
    c.strokeStyle=s.outlineColor==='currentColor'?s.color:s.outlineColor;c.lineWidth=width;
    const inset=offset+width/2;
    this.round(-inset,-inset,b.width+inset*2,b.height+inset*2,this.expandRadius(radius,inset));c.stroke();
    c.restore();
  }
  *clipParents(n){
    let escape;
    for(let p=n;p;p=p.parent){
      if(p.computed?.position!=='fixed')continue;
      let containing=false;
      for(let q=p.parent;q;q=q.parent){const s=q.computed??{};if((s.transform&&s.transform!=='none')||(s.filter&&s.filter!=='none')||(s.perspective&&s.perspective!=='none')||/(?:paint|layout|strict|content)/.test(s.contain??'')){containing=true;break;}}
      if(!containing){escape=p;break;}
    }
    for(let p=n.parent;p&&p.box;p=p.parent){
      if(p===this.scrollBoundary)break;
      if((escape&&p===escape.parent)||(this.compositing&&p===this.compositing.parent))break;
      yield p;
    }
  }
  clipAncestors(n,dpr){
    const c=this.ctx;
    for(const p of this.clipParents(n)){
      const s=p.computed??{};
      if(!['hidden','auto','scroll','clip'].includes(s.overflowY||s.overflow)&&(!s.clipPath||s.clipPath==='none'))continue;
      c.setTransform(...p.world.map(v=>v*dpr));
      if(['hidden','auto','scroll','clip'].includes(s.overflowY||s.overflow)){this.round(0,0,p.box.width,p.box.height,this.radius(s,p.box.width,p.box.height));c.clip();}
      this.clipShape(s.clipPath,p.box.width,p.box.height);
    }
  }
  restoreNodePaint(n,dpr,opacity,clipOwn=false){
    const c=this.ctx,s=n.computed,b=n.box;this.clipAncestors(n,dpr);
    c.setTransform(...(n.world??[1,0,0,1,b.x,b.y]).map(v=>v*dpr));c.globalAlpha=opacity;
    c.globalCompositeOperation=s.mixBlendMode&&s.mixBlendMode!=='normal'?s.mixBlendMode:'source-over';
    if(clipOwn){
      if(['hidden','auto','scroll','clip'].includes(s.overflowY||s.overflow)){this.round(0,0,b.width,b.height,this.radius(s,b.width,b.height));c.clip();}
      this.clipShape(s.clipPath,b.width,b.height);
    }
  }
  text(run, b, style) {
    const c = this.ctx;
    c.font = run.font;
    c.fillStyle = run.color || "#285368";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    const spacing = run.letterSpacing || 0;
    const pairs=style&&hasPairSpacing(run.text,style.textSpacingTrim)?pairSpacing(run.text,c.font,textLanguage(this.styles,style),style.textSpacingTrim,this.styles.referenceFonts.get(style)):[];
    if(pairs.length){
      if('letterSpacing' in c)c.letterSpacing='0px';
      let prefix='',index=0,trim=0;
      const shifts=new Map(pairs.map(item=>[item.index,item.trim]));
      for(const char of run.text){trim+=shifts.get(index)||0;c.fillText(char,run.x-b.x+c.measureText(prefix).width+index*spacing-trim,run.y-b.y);prefix+=char;index++;}
    } else if ("letterSpacing" in c) {
      c.letterSpacing = spacing + "px";
      c.fillText(run.text, run.x - b.x, run.y - b.y);
      c.letterSpacing = "0px";
    } else if (spacing) {
      let prefix = "", index = 0;
      for (const character of run.text) {
        c.fillText(character, run.x - b.x + c.measureText(prefix).width + index*spacing, run.y - b.y);
        prefix += character; index++;
      }
    } else c.fillText(run.text, run.x - b.x, run.y - b.y);
  }
  background(n, s, w, h, r, matrix=n?.world??[1,0,0,1,0,0]) {
    const c = this.ctx;
    // CSS lists the frontmost shadow first. Paint back to front, including
    // opaque spreads which must cover the later-listed glow beneath them.
    for (const shadow of splitLayers(String(s.boxShadow || "")).reverse()) {
      if (!shadow || shadow === "none" || shadow.includes("inset")) continue;
      const color =
          shadow.match(/(?:rgba?|hsla?)\([^)]*\)|#[a-f\d]+/i)?.[0] ??
          s.color ??
          "#000",
        withoutColor = shadow.replace(
          /(?:rgba?|hsla?)\([^)]*\)|#[a-f\d]+/gi,
          "",
        ),
        nums =
          split(withoutColor).map(v=>this.styles.px(v,0,this.number(s.fontSize,16))).filter(Number.isFinite),
        [ox = 0, oy = 0, blur = 0, spread = 0] = nums;
      const [a,b,cc,d]=matrix,sx=Math.hypot(a,b),sy=Math.hypot(cc,d),
        similar=Math.abs(sx-sy)<=1e-7*Math.max(1,sx,sy)&&Math.abs(a*cc+b*d)<=1e-7*Math.max(1,sx*sy),
        bounded=blur>0&&similar&&sx>0,pad=bounded?Math.ceil(blur*4+Math.abs(spread)*2+Math.abs(ox)+Math.abs(oy)+2):0;
      // Clip out the box interior and keep a finite shadow work area. The
      // displaced opaque caster itself must remain outside that area.
      c.save();
      c.beginPath();
      if(bounded)c.rect(-pad,-pad,w+pad*2,h+pad*2);else c.rect(-20000,-20000,40000,40000);
      this.round(0,0,w,h,r,true);
      c.clip("evenodd");
      if (!blur) {
        c.shadowColor = "transparent";
        c.fillStyle = color;
        this.round(
          ox - spread,
          oy - spread,
          w + spread * 2,
          h + spread * 2,
          this.expandRadius(r,spread),
        );
        c.fill();
      } else {
        const offset = bounded?w+Math.abs(spread)*2+pad*2+Math.abs(ox)+1:10000+Math.abs(spread)*2,
          dpr=this.host.size().dpr??1;
        c.shadowColor = color;
        // Canvas shadow properties ignore the CTM; CSS shadows are transformed
        // with their box. Circular blur commutes with a similarity transform.
        c.shadowOffsetX = bounded?(a*(offset+ox)+cc*oy)*dpr:offset+ox;
        c.shadowOffsetY = bounded?(b*(offset+ox)+d*oy)*dpr:oy;
        c.shadowBlur = bounded?blur*sx*dpr:blur;
        c.fillStyle = "#000";
        this.round(
          -offset - spread,
          -spread,
          w + spread * 2,
          h + spread * 2,
          this.expandRadius(r,spread),
        );
        c.fill();
      }
      c.restore();
    }
    if (s.backgroundColor !== "none" && !transparent(s.backgroundColor)) {
      this.round(0, 0, w, h, r);
      c.fillStyle = s.backgroundColor;
      c.fill();
    }
    c.shadowColor = "transparent";
    const layers = splitLayers(String(s.backgroundImage || "")),
      sizes = splitLayers(String(s.backgroundSize || "auto")),
      positions = splitLayers(String(s.backgroundPosition || "0% 0%")),
      repeats = splitLayers(String(s.backgroundRepeat || "repeat"));
    for (let index = layers.length - 1; index >= 0; index--) {
      const layer = layers[index],
        src = layer.match(/url\(["']?([^"')]+)["']?\)/)?.[1],
        image = src ? this.host.getImage(src) : null,
        isGradient = layer.includes("gradient(");
      if (!image && !isGradient) continue;
      let iw = image?.width ?? w,
        ih = image?.height ?? h;
      const size = sizes[index % sizes.length].split(/\s+/);
      if (size[0] === "cover" || size[0] === "contain") {
        const scale =
          size[0] === "cover"
            ? Math.max(w / iw, h / ih)
            : Math.min(w / iw, h / ih);
        iw *= scale;
        ih *= scale;
      } else {
        if (size[0] && size[0] !== "auto") iw = this.number(size[0], w) || iw;
        if (size[1] && size[1] !== "auto") ih = this.number(size[1], h) || ih;
        else if (image && size[0] && size[0] !== "auto")
          ih = (iw * image.height) / image.width;
      }
      if (iw <= 0 || ih <= 0) continue;
      const pos = positions[index % positions.length].split(/\s+/),
        coord = (v, total, used) =>
          v === "center"
            ? (total - used) / 2
            : v === "right" || v === "bottom"
              ? total - used
              : v?.endsWith("%")
                ? ((total - used) * parseFloat(v)) / 100
                : this.number(v, total),
        x = coord(pos[0], w, iw),
        y = coord(pos[1] ?? "50%", h, ih),
        repeat = repeats[index % repeats.length],
        rx = repeat === "repeat" || repeat === "repeat-x",
        ry = repeat === "repeat" || repeat === "repeat-y";
      c.save();
      this.round(0, 0, w, h, r);
      c.clip();
      const minX = rx ? x - Math.ceil(x / iw) * iw : x,
        minY = ry ? y - Math.ceil(y / ih) * ih : y;
      let budget = 0;
      for (let xx = minX; xx < (rx ? w : minX + 1); xx += iw)
        for (let yy = minY; yy < (ry ? h : minY + 1); yy += ih) {
          if (++budget > 20000) break;
          if (image) {
            if ("imageSmoothingQuality" in c) c.imageSmoothingQuality = "medium";
            c.drawImage(image, xx, yy, iw, ih);
          }
          else {
            c.save();
            c.translate(xx, yy);
            const paint = gradient(c, layer, iw, ih, (v, n) =>
              this.number(v, n),
            );
            if (paint) {
              c.fillStyle = paint;
              c.fillRect(0, 0, iw, ih);
            }
            c.restore();
          }
        }
      c.restore();
    }
    const borderWidths = ["Top", "Right", "Bottom", "Left"].map((side) =>
      this.number(s["border" + side + "Width"], w),
    );
    if (
      borderWidths.every((v) => v === borderWidths[0]) &&
      borderWidths[0] &&
      s.borderTopStyle !== "none"
    ) {
      c.strokeStyle =
        s.borderTopColor === "currentColor"
          ? s.color
          : s.borderTopColor || s.color;
      c.lineWidth = borderWidths[0];
      const half = c.lineWidth / 2;
      this.round(
        half,
        half,
        w - c.lineWidth,
        h - c.lineWidth,
        this.expandRadius(r,-half),
      );
      c.stroke();
      return;
    }
    for (const [side, index] of ["Top", "Right", "Bottom", "Left"].map(
      (v, i) => [v, i],
    )) {
      const width = this.number(s["border" + side + "Width"], w);
      if (!width || s["border" + side + "Style"] === "none") continue;
      c.strokeStyle =
        s["border" + side + "Color"] === "currentColor"
          ? s.color
          : s["border" + side + "Color"] || s.color;
      c.lineWidth = width;
      const x = index === 1 ? w - width / 2 : index === 3 ? width / 2 : 0,
        y = index === 0 ? width / 2 : index === 2 ? h - width / 2 : 0;
      c.beginPath();
      if (index % 2 === 0) {
        c.moveTo(x, y);
        c.lineTo(w, y);
      } else {
        c.moveTo(x, 0);
        c.lineTo(x, h);
      }
      c.stroke();
    }
  }
  pseudo(n, pseudo, dpr, opacity) {
    if(!this.styles.mayGeneratePseudo(n,pseudo))return;
    const s = this.host.animationEvents?.style(n,pseudo)??this.styles.of(n,pseudo);
    if (
      Number(s.opacity)===0 ||
      !s.content ||
      s.content === "none" ||
      s.content === "normal" ||
      s.display === "none"
    )
      return;
    const p = n.padding ?? [0, 0, 0, 0],
      border = n.borders ?? [0, 0, 0, 0],
      absolute = s.position === "absolute" || s.position === "fixed",
      areaW =
        n.box.width - border[1] - border[3] - (absolute ? 0 : p[1] + p[3]),
      areaH =
        n.box.height - border[0] - border[2] - (absolute ? 0 : p[0] + p[2]);
    const content = String(s.content)
      .replace(/^['"]|['"]$/g, "")
      .replace(/\\([a-f\d]{1,6})\s?/gi, (_, code) =>
        String.fromCodePoint(parseInt(code, 16)),
      )
      .replace(/attr\(([^)]+)\)/g, (_, name) => n.getAttribute(name) ?? "");
    const c = this.ctx;
    c.font = s.font;
    const left = this.styles.px(s.left, areaW),
      top = this.styles.px(s.top, areaH),
      right = this.styles.px(s.right, areaW),
      bottom = this.styles.px(s.bottom, areaH);
    const w = Number.isFinite(this.styles.px(s.width, areaW))
        ? this.number(s.width, areaW)
        : absolute && Number.isFinite(left) && Number.isFinite(right)
          ? areaW - left - right
          : content
            ? c.measureText(content).width
            : 0,
      h = Number.isFinite(this.styles.px(s.height, areaH))
        ? this.number(s.height, areaH)
        : absolute && Number.isFinite(top) && Number.isFinite(bottom)
          ? areaH - top - bottom
          : this.number(s.fontSize, 16) * 1.2;
    let x = border[3] + (absolute ? 0 : p[3]),
      y = border[0] + (absolute ? 0 : p[0]);

    if (Number.isFinite(left)) x += left;
    else if (Number.isFinite(right)) x += areaW - right - w;
    else if (
      n.computed.justifyItems === "center" ||
      n.computed.alignItems === "center" ||
      n.computed.placeItems === "center"
    )
      x += (areaW - w) / 2;
    if (Number.isFinite(top)) y += top;
    else if (Number.isFinite(bottom)) y += areaH - bottom - h;
    else if (
      !absolute &&
      (n.computed.alignItems === "center" || n.computed.placeItems === "center")
    )
      y += (areaH - h) / 2;
    c.save();
    c.translate(x, y);
    const origin = String(s.transformOrigin || "50% 50%").split(/\s+/),
      ox = this.number(origin[0], w),
      oy = this.number(origin[1] ?? origin[0], h);
    c.translate(ox, oy);
    transform(c, s.transform, w, h, (v, n) => this.number(v, n));
    c.translate(-ox, -oy);
    c.globalAlpha = opacity * (Number.isFinite(Number(s.opacity))?Number(s.opacity):1);
    this.background(n, s, w, h, this.radius(s,w,h),s.boxShadow&&s.boxShadow!=='none'?compose(n.world??[1,0,0,1,0,0],affine(s.transform,w,h,(v,extent)=>this.number(v,extent))):n.world);
    if (content) {
      c.font = s.font;
      c.fillStyle = s.color;
      c.textBaseline = "top";
      c.fillText(content, 0, 0);
    }
    c.restore();
  }

  hit(x, y) {
    const previousTime=this.host.frameTime;
    this.host.frameTime??=this.host.now?.()??Date.now();
    try {
    for (const n of this.nodes.slice().reverse()) {
      if (n.computed?.pointerEvents === "none" || n.closest("[inert]"))
        continue;
      const r = n.rect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        let clipped = false;
        for (const p of this.clipParents(n)) {
          if (["auto", "hidden", "scroll", "clip"].includes(p.computed?.overflowY||p.computed?.overflow)) {
            const pr = p.rect();
            if (x < pr.left || x > pr.right || y < pr.top || y > pr.bottom) {
              clipped = true;
              break;
            }
          }
        }
        if (!clipped) return n;
      }
    }
    return null;
    }finally{this.host.frameTime=previousTime;}
  }
}
