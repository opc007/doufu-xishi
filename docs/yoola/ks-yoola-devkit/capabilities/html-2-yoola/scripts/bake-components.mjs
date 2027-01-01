#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {startServer} from '../lib/fidelity/server.mjs';
import {loadConfig,validateFlow} from '../lib/fidelity/lib/config.mjs';
import {skinKey} from '../assets/runtime/skin-key.js';
import {validAffine} from '../assets/runtime/matrix.js';
import {staticUnderlayStyle} from '../assets/runtime/static-underlay.js';
import {sampleReferenceMotion,advanceMotion} from '../lib/fidelity/lib/motion.mjs';
import {beginPaintIsolation,endPaintIsolation} from '../lib/fidelity/lib/paint-isolation.mjs';
import {captureFontMetrics,mergeFontMetrics,fontMetricsModule} from '../lib/fidelity/lib/font-metrics.mjs';
const args=process.argv.slice(2).flatMap(a=>a.startsWith('--')&&a.includes('=')?[a.slice(0,a.indexOf('=')),a.slice(a.indexOf('=')+1)]:[a]),get=k=>args[args.indexOf('--'+k)+1];
if(!args.includes('--config')||!args.includes('--flow')||!args.includes('--out'))throw Error('Usage: bake-components.mjs --config compare.json --flow flow.json --out /baked [--dpr 1|2|3]');
const density=args.includes('--dpr')?Number(get('dpr')):1,affineImages=args.includes('--affine-images');
const affineComponents=args.includes('--affine-components')?get('affine-components'):null;
const underlaySelector=args.includes('--static-underlay')?get('static-underlay'):null,underlayRoot=args.includes('--underlay-root')?get('underlay-root'):null;
if(!!underlaySelector!==!!underlayRoot||underlaySelector&&!affineComponents)throw Error('static-underlay requires underlay-root and affine-components');
const livePseudos=args.includes('--live-pseudos')?get('live-pseudos'):null;
const tallImages=args.includes('--tall-images'),affineFilters=args.includes('--affine-filters');
if(affineFilters&&!affineComponents&&!affineImages)throw Error('--affine-filters requires affine-components or affine-images');
const opacityVariables=args.includes('--opacity-vars')?get('opacity-vars').split(',').filter(Boolean):[];
const layerSelector=Array.from({length:4},(_,i)=>`:is(#layer-force-${i},[data-skin-clone="yes"])`).join('');
if(opacityVariables.some(v=>!/^--[\w-]+$/.test(v)))throw Error('--opacity-vars requires CSS custom property names');
if(![1,2,3].includes(density))throw Error('DPR must be 1, 2 or 3');
const suffix=density===1?'':`-${density}x`,directory=density===1?'skins':`skins@${density}x`,output=path.resolve(get('out'));
const app=await startServer({port:0,artifactsDir:path.join(output,'capture-evidence')}),skins={},seen=new Set(),states=[];
await fs.mkdir(path.join(output,directory),{recursive:true});
if(args.includes('--append')){
 const file=path.join(output,`skins${suffix}.generated.js`),previous=await fs.readFile(file,'utf8').catch(()=>null);
 if(previous)Object.assign(skins,JSON.parse(previous.replace(/^export const skins\s*=\s*/,'').replace(/;\s*$/,'')));
}
try{
 const recordedFlow=JSON.parse(await fs.readFile(path.resolve(get('flow')),'utf8'));
 const config=await loadConfig(path.resolve(get('config')));if(recordedFlow.timing?.afterActionMs!==undefined)config.afterActionMs=recordedFlow.timing.afterActionMs;config.candidate=config.reference;config.viewport.deviceScaleFactor=density;
 if(args.includes('--fixture'))delete config.fixture;
 const contextSelector=args.includes('--motion-context')?get('motion-context'):null;
 const actionDelay=config.afterActionMs;
 if(contextSelector){config.reducedMotion='no-preference';config.screenshotAnimations='allow';config.afterActionMs=0;config.settleAssets=false;}
 const sceneWidth=config.viewport.width,sceneHeight=config.viewport.height;
 await app.session.start(config);
 if(args.includes('--touch-prime'))await Promise.all(['reference','candidate'].map(side=>app.session.pages[side].page.touchscreen.tap(1,1)));
 if(args.includes('--fixture')) {
  const fixture=JSON.parse(await fs.readFile(path.resolve(get('fixture')),'utf8'));
  await Promise.all(['reference','candidate'].map(side=>app.session.pages[side].page.evaluate(fixture=>{if(typeof window.__fidelity?.prepare!=='function')throw Error('Fixture baking requires __fidelity.prepare');return window.__fidelity.prepare(fixture);},fixture)));
  await app.session.advance(320);
 }
 const page=app.session.pages.reference.page;
 async function raster(file,options){
  const bytes=await page.screenshot(options),content=createHash('sha256').update(bytes).digest('hex').slice(0,16);
  const target=file.replace(/\.png$/,'-'+content+'.png');await fs.writeFile(path.join(output,target),bytes);return target;
 }

 await page.waitForFunction(()=>document.readyState==='complete'&&[...document.querySelectorAll('link[rel~=stylesheet]')].every(link=>!!link.sheet));
 await page.evaluate(fn=>window.__skinKey=Function('return ('+fn+')')(),skinKey.toString());
 await page.evaluate(fn=>window.__staticUnderlayStyle=Function('return ('+fn+')')(),staticUnderlayStyle.toString());
 let fontMetrics={normalMetrics:{},lineMetrics:{}};
 const metricsFile=path.join(output,`font-metrics${suffix}.json`);
 if(args.includes('--append'))fontMetrics=await fs.readFile(metricsFile,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return fontMetrics;throw e;});
 async function capture(name){await page.evaluate(fn=>window.__skinKey=Function('return ('+fn+')')(),skinKey.toString());states.push(name);if(contextSelector)await sampleReferenceMotion(page);const assets=config.settleAssets;config.settleAssets=true;await app.session.settleAssets();config.settleAssets=assets;
    fontMetrics=mergeFontMetrics(fontMetrics,await captureFontMetrics(page));
    if(args.includes('--metrics-only'))return;
    const components = await page.evaluate(({sceneWidth,sceneHeight,include,opacityVariables,contextSelector,inlineText,affineImages,affineComponents,livePseudos,tallImages,affineFilters,density,underlaySelector,underlayRoot}) => {
      document
        .querySelectorAll("[data-skin-export]")
        .forEach((n) => n.removeAttribute("data-skin-export"));
      let i = 0;
      return [...document.querySelectorAll("body *")].flatMap((n) => {
        if (
          (include&&!n.closest(include))||
          !n.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
          }) ||
          (n.closest("svg") && n.tagName.toLowerCase() !== "svg")
        )
          return [];
        if(n.tagName==='IMG'&&/^(?:data:image\/png[;,]|blob:)/i.test(n.src))return [];
        const r = n.getBoundingClientRect(),
          s = getComputedStyle(n);
        if (
          r.width <= 0 ||
          r.height <= 0 ||
          r.width > sceneWidth ||
          (r.height > sceneHeight&&!(tallImages&&n.tagName==='IMG')) ||
          (["STYLE", "SCRIPT", "LINK", "TEXTAREA"].includes(n.tagName)||n.tagName==="INPUT"&&!['text','search','tel','url','email','number'].includes(n.type))
        )
          return [];
        const textControl=n.matches("input,textarea"),control = n.tagName === "SELECT" ? "select" : textControl ? "text" : null;
        const directText = control==="select" ? (n.selectedOptions[0]?.textContent ?? "").trim() : [...n.childNodes]
            .filter((c) => c.nodeType === 3)
            .map((c) => c.data)
            .join("")
            .trim(),
          textOnly = !!directText && (!n.childElementCount || !!control);
        const ownFilterAnimated=document.getAnimations().some(a=>a.effect?.target===n&&!a.effect.pseudoElement&&(a.transitionProperty==='filter'||a.effect.getKeyframes().some(k=>'filter'in k)));
        const graphic = !!control || n.matches(
          "img,svg",
        );
        const mixedText=inlineText&&!!directText&&!textOnly;
        const bordered = ["Top","Right","Bottom","Left"].some(side =>
          parseFloat(s['border'+side+'Width']) > 0 && !['none','hidden'].includes(s['border'+side+'Style']));
        if (
          !graphic &&
          !textOnly && !mixedText &&
          !bordered &&
          s.backgroundImage === "none" &&
          s.boxShadow === "none" &&
          ["::before", "::after"].every((p) =>
            ["none", "normal"].includes(getComputedStyle(n, p).content),
          )
        )
          return [];
        const dynamicVariables=opacityVariables.filter(k=>n.style.getPropertyValue(k)!=='');
        const livePseudoLayers=!!livePseudos&&n.matches(livePseudos);
        const layers=dynamicVariables.length||livePseudoLayers?['before','after'].filter(p=>!['none','normal'].includes(getComputedStyle(n,'::'+p).content)):[];
        if(livePseudoLayers)for(const kind of layers){
          const p=getComputedStyle(n,'::'+kind),finite=v=>Number.isFinite(parseFloat(v));
          if(!['absolute','fixed'].includes(p.position)||(!finite(p.left)&&!finite(p.right))||(!finite(p.top)&&!finite(p.bottom)))throw Error('live-pseudos requires positioned pseudo decorations with explicit horizontal and vertical anchors');
          for(const animation of document.getAnimations())if(animation.effect?.target===n&&animation.effect.pseudoElement==='::'+kind){
            const unsupported=animation.effect.getKeyframes().flatMap(frame=>Object.keys(frame)).find(key=>!['offset','computedOffset','easing','composite','transform','opacity'].includes(key));
            if(unsupported)throw Error('live-pseudos only supports transform/opacity animation; found '+unsupported);
          }
        }
        const key = __skinKey(n, true,dynamicVariables),
          id = String(i++);
        n.dataset.skinExport = id;
        const num = (k) => parseFloat(s[k]) || 0;
        let w =
            parseFloat(s.width) +
            (s.boxSizing === "border-box"
              ? 0
              : num("paddingLeft") +
                num("paddingRight") +
                num("borderLeftWidth") +
                num("borderRightWidth")),
          h =
            parseFloat(s.height) +
            (s.boxSizing === "border-box"
              ? 0
              : num("paddingTop") +
                num("paddingBottom") +
                num("borderTopWidth") +
                num("borderBottomWidth"));
        const inlineBox=inlineText&&textOnly&&s.display==='inline'&&n.getClientRects().length===1&&![n,...function*(p){while(p){yield p;p=p.parentElement}}(n.parentElement)].some(p=>getComputedStyle(p).transform!=='none');
        if(inlineBox){if(!Number.isFinite(w))w=r.width;if(!Number.isFinite(h))h=r.height;}
        const shadowPad=s=>Math.max(0,...s.boxShadow.split(/,(?![^()]*\))/).filter(v=>!v.includes('inset')).map(v=>{const nums=v.replace(/rgba?\([^)]*\)|#[a-f\d]+/gi,'').match(/-?[\d.]+px/g)?.map(parseFloat)??[];return Math.max(Math.abs(nums[0]??0),Math.abs(nums[1]??0))+Math.max(0,nums[3]??0)+1.5*(nums[2]??0);}));
        let pad=16+(livePseudoLayers?shadowPad(s):0);
        for(const kind of ['::before','::after']){
          const p=getComputedStyle(n,kind);if(['none','normal'].includes(p.content)||p.display==='none')continue;
          const px=(v,extent)=>v.endsWith('%')?parseFloat(v)*extent/100:parseFloat(v);
          const bw=parseFloat(p.borderLeftWidth)+parseFloat(p.borderRightWidth),bh=parseFloat(p.borderTopWidth)+parseFloat(p.borderBottomWidth);
          const pw=px(p.width,w)+(p.boxSizing==='border-box'?0:bw),ph=px(p.height,h)+(p.boxSizing==='border-box'?0:bh);
          let x=px(p.left,w),y=px(p.top,h);if(!Number.isFinite(x))x=w-(px(p.right,w)||0)-pw;if(!Number.isFinite(y))y=h-(px(p.bottom,h)||0)-ph;
          const [ox,oy]=p.transformOrigin.split(' ').map(parseFloat),m=new DOMMatrix(p.transform==='none'?undefined:p.transform);
          const points=[[0,0],[pw,0],[0,ph],[pw,ph]].map(([a,b])=>({x:x+ox+m.a*(a-ox)+m.c*(b-oy)+m.e,y:y+oy+m.b*(a-ox)+m.d*(b-oy)+m.f}));
          const extra=livePseudoLayers?shadowPad(p)+1.5*Math.max(0,...[...p.filter.matchAll(/blur\(([\d.]+)px\)/g)].map(m=>Number(m[1]))):0;
          if(points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))pad=Math.max(pad,16+extra-Math.min(...points.map(p=>p.x)),16+extra-Math.min(...points.map(p=>p.y)),16+extra+Math.max(...points.map(p=>p.x))-w,16+extra+Math.max(...points.map(p=>p.y))-h);
        }
        if(livePseudoLayers&&pad>256)throw Error('live-pseudos decoration exceeds the 256 CSS pixel padding budget');
        pad=Math.ceil(Math.min(256,pad));
        if(tallImages&&n.tagName==='IMG'&&r.height>sceneHeight&&((Math.ceil(w)+2*pad)*density>4096||(Math.ceil(h)+2*pad)*density>4096||(Math.ceil(w)+2*pad)*(Math.ceil(h)+2*pad)*density*density>4194304))throw Error('tall-images exceeds the bounded component raster budget; split the source image without resampling');
        const contextRoot=contextSelector?n.closest(contextSelector):null;let contextIndex=0,contextScale=1,uniform=true;
        if(contextRoot){for(let p=n;p!==contextRoot;p=p.parentElement)contextIndex++;for(let p=n;p;p=p.parentElement){const t=getComputedStyle(p).transform,m=new DOMMatrix(t==='none'?undefined:t);if(!m.is2D||Math.abs(m.b)>1e-5||Math.abs(m.c)>1e-5||Math.abs(m.a-m.d)>1e-5||m.a<=0)uniform=false;contextScale*=m.a;}}
        const contextActive=!!contextRoot&&document.getAnimations().some(a=>a.effect?.target===contextRoot&&(a.transitionProperty==='transform'||a.effect.getKeyframes().some(k=>'transform'in k))&&(a.effect.getComputedTiming().progress??1)<1);
        if(contextSelector&&(!contextRoot||!contextActive))return [];
        let affineMatrix;
        const affineComponent=!!affineComponents&&n.matches(affineComponents);
        if((affineImages&&n.tagName==='IMG')||affineComponent){
          if(!Number.isFinite(w)||!Number.isFinite(h))return [];
          let linear=new DOMMatrix();const chain=[];for(let p=n;p;p=p.parentElement)chain.unshift(p);
          for(const p of chain){const t=getComputedStyle(p).transform,m=new DOMMatrix(t==='none'?undefined:t);if(!m.is2D){linear=null;break;}linear=linear.multiply(m);}
          if(affineComponent&&(!linear||Math.abs(linear.a*linear.d-linear.b*linear.c)<=1e-8))throw Error('affine-components requires a non-singular 2D transform');
          // Filters and independently animated pseudo elements must remain
          // separate live layers; do not freeze them into an affine component.
          if(affineComponent&&((!affineFilters&&chain.some(p=>getComputedStyle(p).filter!=='none'))||['::before','::after'].some(p=>{const s=getComputedStyle(n,p);return !['none','normal'].includes(s.content)&&s.animationName!=='none';})))linear=null;
          if(linear&&Math.abs(linear.a*linear.d-linear.b*linear.c)>1e-8){const bw=Math.round(w*64)/64,bh=Math.round(h*64)/64,points=[[0,0],[bw,0],[0,bh],[bw,bh]].map(([x,y])=>({x:linear.a*x+linear.c*y,y:linear.b*x+linear.d*y}));affineMatrix=[linear.a,linear.b,linear.c,linear.d,r.x-Math.min(...points.map(p=>p.x)),r.y-Math.min(...points.map(p=>p.y))];}
        }
        let underlay,underlayGeometry;
        if(underlaySelector&&n.matches(underlaySelector)){
          const root=n.closest(underlayRoot);if(!root||root===n||!affineMatrix||n.childElementCount||graphic||!textOnly)throw Error('static-underlay requires a leaf text affine component inside a distinct static ancestor');
          const rs=getComputedStyle(root),paint=__staticUnderlayStyle(rs);if(rs.clipPath!=='none'||rs.maskImage!=='none'||rs.backgroundClip!=='border-box')throw Error('static-underlay needs an unmasked border-box background');if(!paint.opaque)throw Error('static-underlay requires an opaque background color or opaque linear gradient');
          const chain=[];let depth=0;for(let p=n;p;p=p.parentElement){chain.push(p);if(p===root)break;depth++;}
          for(const p of chain){if(getComputedStyle(p).mixBlendMode!=='normal')throw Error('static-underlay does not support blended component layers');if(getComputedStyle(p).filter!=='none')throw Error('static-underlay does not support filtered underlay ancestors');for(const k of ['::before','::after'])if(!['none','normal'].includes(getComputedStyle(p,k).content))throw Error('static-underlay requires a background without pseudo decorations');}
          if(document.getAnimations().some(a=>chain.includes(a.effect?.target)&&a.effect.getKeyframes().some(f=>Object.keys(f).some(k=>!['offset','computedOffset','easing','composite','transform','opacity'].includes(k)))))throw Error('static-underlay background and text must have static paint; only transform/opacity may animate');
          const extent=(axis,first,last)=>parseFloat(rs[axis])+(rs.boxSizing==='border-box'?0:parseFloat(rs['padding'+first])+parseFloat(rs['padding'+last])+parseFloat(rs['border'+first+'Width'])+parseFloat(rs['border'+last+'Width']));
          underlay={ancestor:depth,key:__skinKey(root,true),signature:paint.signature,width:extent('width','Left','Right'),height:extent('height','Top','Bottom')};
          if(!Number.isFinite(underlay.width+underlay.height))throw Error('static-underlay ancestor needs finite dimensions');
          let rm=new DOMMatrix();const lineage=[];for(let p=root;p;p=p.parentElement)lineage.unshift(p);for(const p of lineage){const t=getComputedStyle(p).transform;rm=rm.multiply(new DOMMatrix(t==='none'?undefined:t));}
          const rr=root.getBoundingClientRect(),corners=[[0,0],[underlay.width,0],[0,underlay.height],[underlay.width,underlay.height]].map(([x,y])=>({x:rm.a*x+rm.c*y,y:rm.b*x+rm.d*y}));rm.e=rr.x-Math.min(...corners.map(p=>p.x));rm.f=rr.y-Math.min(...corners.map(p=>p.y));
          const relative=rm.inverse().multiply(new DOMMatrix(affineMatrix));underlay.relativeMatrix=[relative.a,relative.b,relative.c,relative.d,relative.e,relative.f];
          const radius=key=>{const parts=rs[key].split(/\s+/),px=(v,extent)=>v.endsWith('%')?parseFloat(v)*extent/100:parseFloat(v);return[px(parts[0],underlay.width)||0,px(parts[1]??parts[0],underlay.height)||0];};
          underlayGeometry={matrix:[rm.a,rm.b,rm.c,rm.d,rm.e,rm.f],radii:['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'].map(radius)};

        }
        return [
          {
            id,affineMatrix,underlay,underlayGeometry,affineComponent:affineComponent&&!!affineMatrix,
            neutralFilters:!!affineMatrix&&affineFilters,
            liveFilter:!!affineMatrix&&affineFilters&&s.filter!=='none'&&(!graphic&&n.childElementCount>0||ownFilterAnimated),
            bakedFilter:s.filter!=='none'&&!livePseudoLayers&&!ownFilterAnimated&&(graphic||!n.childElementCount),
            key,
            dynamicVariables,layers,livePseudoLayers,
            pseudoFilters:Object.fromEntries(layers.map(p=>[p,getComputedStyle(n,'::'+p).filter])),
            w:Number.isFinite(w)?w:inlineBox?r.width:w,
            h:Number.isFinite(h)?h:inlineBox?r.height:h,
            pad,
            ...(contextRoot&&uniform?{contextRoot:contextIndex,rasterScale:contextScale,contextActive}:{}),
            contextRequested:!!contextRoot,
            graphic,
            text: mixedText?n.textContent.trim():directText,
            includesText: textOnly||mixedText,
            control,
            nativeControlImage:n.tagName==='BUTTON'&&!n.childElementCount&&s.appearance!=='none'&&s.boxShadow==='none'&&s.textShadow==='none'&&!n.matches(':focus-visible')&&['::before','::after'].every(p=>['none','normal'].includes(getComputedStyle(n,p).content))&&r.x>=0&&r.y>=0&&r.right<=sceneWidth&&r.bottom<=sceneHeight&&![n,...function*(p){while(p){yield p;p=p.parentElement}}(n.parentElement)].some(p=>getComputedStyle(p).transform!=='none')?{x:r.x,y:r.y,width:r.width,height:r.height}:null,
            state: {disabled:n.matches(':disabled'),pressed:n.getAttribute('aria-pressed'),checked:n.getAttribute('aria-checked'),focusVisible:n.matches(':focus-visible'),...(()=>{const path=[],toggles=[];for(let p=n;p&&path.length<3;p=p.parentElement){if(p.matches('details,dialog'))toggles.push({index:path.length,open:p.open});path.push(p.matches(':active'));}return {...(path.some(Boolean)?{activePath:path}:{}),...(toggles.length?{togglePath:toggles}:{})};})()},
            originalImage: n.tagName==='IMG' && s.objectFit==='cover' &&
              r.x>=0 && r.y>=0 && r.right<=sceneWidth && r.bottom<=sceneHeight &&
              ![n,...function*(p){while(p){yield p;p=p.parentElement}}(n.parentElement)].some(p=>getComputedStyle(p).transform!=='none')
              ? {x:r.x,y:r.y,width:r.width,height:r.height} : null,
            originalTallImage:tallImages&&n.tagName==='IMG'&&r.height>sceneHeight&&r.x>=0&&r.y>=0&&r.right<=sceneWidth&&![n,...function*(p){while(p){yield p;p=p.parentElement}}(n.parentElement)].some(p=>getComputedStyle(p).transform!=='none')?{x:r.x,y:r.y,width:r.width,height:r.height}:null,
            foreground: !graphic && [...n.children].some(c=>getComputedStyle(c).transform!=='none') &&
              ['::before','::after'].some(p=>Number(getComputedStyle(n,p).zIndex)>0),
            phaseX: r.x - Math.floor(r.x),
            phaseY: r.y - Math.floor(r.y),
          },
        ];
      });
    },{sceneWidth,sceneHeight,opacityVariables,contextSelector,affineImages,affineComponents,livePseudos,tallImages,affineFilters,density,underlaySelector,underlayRoot,inlineText:args.includes('--inline-text'),include:args.includes('--include')?get('include'):null});
    // Texture phase belongs to the untransformed layout surface. The live
    // transform will be applied once by the renderer, including parent motion.
    if(!contextSelector&&!affineImages&&!affineComponents)await page.evaluate(()=>{for(const n of document.querySelectorAll('body *'))if(getComputedStyle(n).transform!=='none')n.setAttribute('data-skin-untransform','');});
    const neutral=await page.addStyleTag({content:'[data-skin-untransform]{transform:matrix(1,0,0,1,0,0)!important;transition:none!important}'});
    const phases=await page.evaluate(selector=>Object.fromEntries([...document.querySelectorAll('[data-skin-export]')].map(n=>{const r=n.getBoundingClientRect(),root=selector?n.closest(selector):null,origin=root?.getBoundingClientRect();let index=0;for(let p=n;root&&p!==root;p=p.parentElement)index++;const x=r.x-(origin?.x??0),y=r.y-(origin?.y??0);return [n.dataset.skinExport,{x:x-Math.floor(x),y:y-Math.floor(y),...(root?{layerOrigin:index}:{})}];})),args.includes('--layer-phase')?get('layer-phase'):null);
    await neutral.evaluate(n=>n.remove());await page.evaluate(()=>document.querySelectorAll('[data-skin-untransform]').forEach(n=>n.removeAttribute('data-skin-untransform')));
    for(const item of components){item.phaseX=phases[item.id].x;item.phaseY=phases[item.id].y;item.layerOrigin=phases[item.id].layerOrigin;}
    const hidden = await page.addStyleTag({
      content:
        "html,body{background:transparent!important}body>:not([data-skin-clone]),dialog:not([data-skin-clone]){-webkit-mask-image:linear-gradient(transparent,transparent)!important;mask-image:linear-gradient(transparent,transparent)!important}dialog::backdrop{background:transparent!important;backdrop-filter:none!important}",
    });
    for (const item of components) {
      if(item.affineMatrix&&!validAffine(item.affineMatrix,[0,0]))throw Error('Non-finite or singular affine capture metadata: '+item.key);
      const hash = createHash("sha256")
        .update(
          item.key +
            (item.underlay?'|static-underlay-v1|'+JSON.stringify(item.underlay):'')+(item.livePseudoLayers?'|live-pseudos-v1|':'')+(item.neutralFilters?'|neutral-filters-v1|':'')+
            '|layout-phase-v2|'+item.pad+'|'+(item.layerOrigin??'page')+'|' +
            (item.affineMatrix?'affine-v4|'+JSON.stringify(item.affineMatrix):item.rasterScale===undefined?'natural':'opaque-context-v2|'+item.rasterScale+'|'+item.contextActive)+'|'+
            "|" +
            item.w.toFixed(2) +
            "|" +
            item.h.toFixed(2) +
            "|" +
            item.text +
            "|" + JSON.stringify(item.state) +
            "|" +
            item.phaseX.toFixed(3) +
            "|" +
            item.phaseY.toFixed(3),
        )
        .digest("hex")
        .slice(0, 18);
      if (seen.has(hash)) continue;
      seen.add(hash);
      if (!Number.isFinite(item.w) || !Number.isFinite(item.h)) continue;
      if(contextSelector&&item.contextRequested&&!item.affineMatrix&&(item.contextRoot===undefined||item.layers.length||item.foreground))throw Error('motion-context requires a positive uniform scale without rotation/skew or split pseudo layers');
      if(item.contextRoot!==undefined&&!item.affineMatrix){
        await hidden.evaluate(n=>n.sheet.disabled=true);
        const target=layerSelector.replaceAll('[data-skin-clone="yes"]','[data-skin-context]');
        const mask=await page.addStyleTag({content:'html,body{background:transparent!important}body,body *,body *::before,body *::after{visibility:hidden!important}dialog::backdrop{background:transparent!important;backdrop-filter:none!important}'+[target,target+'::before',target+'::after',...(item.graphic?[target+' *']:[])].join(',')+'{visibility:visible!important}'});
        let captured=false;
        try{
          const rect=await page.evaluate(({id,pad,scale})=>{const n=document.querySelector('[data-skin-export="'+id+'"]');n.setAttribute('data-skin-context','');window.__skinContextOpacity=[];for(let p=n;p;p=p.parentElement){__skinContextOpacity.push([p,p.style.getPropertyValue('opacity'),p.style.getPropertyPriority('opacity'),p.style.getPropertyValue('transition-property'),p.style.getPropertyPriority('transition-property')]);const properties=document.getAnimations().filter(a=>a.effect?.target===p&&a.transitionProperty&&a.transitionProperty!=='opacity').map(a=>a.transitionProperty);p.style.setProperty('transition-property',properties.join(',')||'none','important');p.style.setProperty('opacity','1','important');if(Number(getComputedStyle(p).opacity)!==1)throw Error('Context material opacity did not normalize synchronously');}const r=n.getBoundingClientRect(),x=Math.max(0,Math.floor(r.x-pad*scale)),y=Math.max(0,Math.floor(r.y-pad*scale));return {r:r.toJSON(),clip:{x,y,width:Math.min(innerWidth,Math.ceil(r.right+pad*scale))-x,height:Math.min(innerHeight,Math.ceil(r.bottom+pad*scale))-y}};},{id:item.id,pad:item.pad,scale:item.rasterScale});
          if(rect.r.x>=0&&rect.r.y>=0&&rect.r.right<=sceneWidth&&rect.r.bottom<=sceneHeight){const file=await raster(`${directory}/${hash}-context.png`,{clip:rect.clip,omitBackground:true,animations:'allow'});(skins[item.key]??=[]).push({file,width:item.w,height:item.h,pad:0,padX:(rect.r.x-rect.clip.x)/item.rasterScale,padY:(rect.r.y-rect.clip.y)/item.rasterScale,contextRoot:item.contextRoot,contextActive:item.contextActive,contextVersion:2,rasterScale:item.rasterScale,graphic:item.graphic,includesText:item.includesText,text:item.text,state:item.state,...(density===1?{}:{density})});captured=true;}
        }finally{await page.evaluate(()=>{document.querySelector('[data-skin-context]')?.removeAttribute('data-skin-context');for(const [p,value,priority,transition,transitionPriority]of window.__skinContextOpacity??[]){if(value)p.style.setProperty('opacity',value,priority);else p.style.removeProperty('opacity');if(transition)p.style.setProperty('transition-property',transition,transitionPriority);else p.style.removeProperty('transition-property');}delete window.__skinContextOpacity;});await mask.evaluate(n=>n.remove());await hidden.evaluate(n=>n.sheet.disabled=false);}
        if(captured)continue;
      }
      if(item.affineMatrix){
        const target='[data-skin-export="'+item.id+'"]';
        await hidden.evaluate(n=>n.sheet.disabled=true);
        // Non-inherited masks preserve the original compositing/raster sample.
        // visibility:hidden on ancestors can change CSS image antialiasing.
        await page.evaluate(({id,descendants})=>{window.__skinUnderlayAttrs=[];const n=document.querySelector('[data-skin-export="'+id+'"]'),keep=new Set();for(let p=n;p;p=p.parentElement)keep.add(p);if(descendants)for(const p of n.querySelectorAll('*'))keep.add(p);for(const p of keep){__skinUnderlayAttrs.push([p,p.getAttribute('data-skin-affine-keep')]);p.setAttribute('data-skin-affine-keep','');}},{id:item.id,descendants:item.affineComponent&&item.graphic});
        const mask=await page.addStyleTag({content:'body :not([data-skin-affine-keep]),[data-skin-affine-keep]:not('+target+')::before,[data-skin-affine-keep]:not('+target+')::after'+(item.affineComponent?'':','+target+'::before,'+target+'::after')+'{-webkit-mask-image:linear-gradient(transparent,transparent)!important;mask-image:linear-gradient(transparent,transparent)!important}dialog::backdrop{background:transparent!important;backdrop-filter:none!important}'});
        let captured=false;
        try{
          await page.evaluate(()=>{if(document.getAnimations().some(a=>a.transitionProperty&&/mask-image/.test(a.transitionProperty)))throw Error('Affine source animates isolation mask');});
          await page.evaluate(beginPaintIsolation,{id:item.id,neutralFilters:item.neutralFilters,liveFilter:item.liveFilter,underlay:!!item.underlay});
          const capture=await page.evaluate(({id,pad,w,h})=>{const n=document.querySelector('[data-skin-export="'+id+'"]');const r=n.getBoundingClientRect();let linear=new DOMMatrix();const chain=[];for(let p=n;p;p=p.parentElement)chain.unshift(p);for(const p of chain){const t=getComputedStyle(p).transform,m=new DOMMatrix(t==='none'?undefined:t);if(!m.is2D)throw Error('Affine capture changed to a non-2D pose');linear=linear.multiply(m);}const points=[[0,0],[Math.round(w*64)/64,0],[0,Math.round(h*64)/64],[Math.round(w*64)/64,Math.round(h*64)/64]].map(([x,y])=>({x:linear.a*x+linear.c*y,y:linear.b*x+linear.d*y}));const matrix=[linear.a,linear.b,linear.c,linear.d,r.x-Math.min(...points.map(p=>p.x)),r.y-Math.min(...points.map(p=>p.y))];return {matrix,rect:r.toJSON(),clip:{x:Math.max(0,Math.floor(r.x-pad)),y:Math.max(0,Math.floor(r.y-pad)),width:Math.min(innerWidth,Math.ceil(r.right+pad))-Math.max(0,Math.floor(r.x-pad)),height:Math.min(innerHeight,Math.ceil(r.bottom+pad))-Math.max(0,Math.floor(r.y-pad))}};},{id:item.id,pad:item.pad,w:item.w,h:item.h,neutralFilters:item.neutralFilters,liveFilter:item.liveFilter,underlay:!!item.underlay});
          if(item.underlay)await page.evaluate(({clip,geometry,width,height})=>{const inverse=new DOMMatrix(geometry.matrix).inverse(),points=[[clip.x,clip.y],[clip.x+clip.width,clip.y],[clip.x,clip.y+clip.height],[clip.x+clip.width,clip.y+clip.height]].map(([x,y])=>inverse.transformPoint({x,y}));for(const p of points){if(p.x<0||p.y<0||p.x>width||p.y>height)throw Error('static-underlay clip leaves the opaque ancestor');for(const [i,[rx,ry]]of geometry.radii.entries()){if(!rx||!ry)continue;const x=i===0||i===3?p.x:width-p.x,y=i<2?p.y:height-p.y;if(x<rx&&y<ry&&((x-rx)/rx)**2+((y-ry)/ry)**2>1)throw Error('static-underlay clip enters a rounded transparent corner');}}},{clip:capture.clip,geometry:item.underlayGeometry,width:item.underlay.width,height:item.underlay.height});
          if(!validAffine(capture.matrix,[capture.clip.x,capture.clip.y])||capture.matrix.some((value,i)=>Math.abs(value-item.affineMatrix[i])>1e-4))throw Error('Affine capture pose changed before raster: '+JSON.stringify({expected:item.affineMatrix,actual:capture.matrix,key:item.key}));
          if(args.includes('--debug-isolation')){const isolation=await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(n=>n.checkVisibility({visibilityProperty:true,opacityProperty:true})).map(n=>({tag:n.tagName,id:n.id,classes:String(n.className),src:n.getAttribute('src'),capture:n.getAttribute('data-skin-export')})));await fs.appendFile(path.join(output,'isolation.jsonl'),JSON.stringify({name,item:item.key,isolation})+'\n');}
          if(capture.clip.width>0&&capture.clip.height>0){const partial=capture.rect.x-item.pad<0||capture.rect.y-item.pad<0||capture.rect.right+item.pad>sceneWidth||capture.rect.bottom+item.pad>sceneHeight;const file=await raster(directory+'/'+hash+'-affine.png',{clip:capture.clip,omitBackground:true,animations:'allow'});(skins[item.key]??=[]).push({file,width:item.w,height:item.h,pad:0,graphic:item.affineComponent?item.graphic:true,includesText:item.affineComponent&&item.includesText,text:item.text,state:item.state,affineMatrix:item.affineMatrix,affineOrigin:[capture.clip.x,capture.clip.y],captureVersion:4,...(partial?{affineViewport:{width:sceneWidth,height:sceneHeight}}:{}),...(item.underlay?{underlay:item.underlay}:{}),...(item.liveFilter?{liveFilter:true}:{}),...(item.bakedFilter&&!item.liveFilter?{bakedFilter:true}:{}),...(density===1?{}:{density})});captured=true;}
        }finally{await page.evaluate(endPaintIsolation);await page.evaluate(()=>{for(const[p,value]of window.__skinUnderlayAttrs??[]){if(value===null)p.removeAttribute('data-skin-affine-keep');else p.setAttribute('data-skin-affine-keep',value);}delete window.__skinUnderlayAttrs;});await mask.evaluate(n=>n.remove());await hidden.evaluate(n=>n.sheet.disabled=false);}
        if(captured)continue;
      }
      if (item.originalTallImage||item.originalImage||item.nativeControlImage) {
        // CSS image decodes can choose a different resampling surface for a
        // detached clone. Export the visible image component in its original
        // layout, at this DPR, so the artwork uses the browser's native sample.
        const r=item.originalTallImage??item.originalImage??item.nativeControlImage,extra=item.originalTallImage?item.pad:0,clip={x:Math.max(0,Math.floor(r.x-extra)),y:Math.max(0,Math.floor(r.y-extra)),
          width:Math.min(sceneWidth,Math.ceil(r.x+r.width+extra))-Math.max(0,Math.floor(r.x-extra)),height:Math.ceil(r.y+r.height+extra)-Math.max(0,Math.floor(r.y-extra))};
        let file=`${directory}/`+hash+'.png';
        if(item.originalTallImage){
          await page.evaluate(id=>{const n=document.querySelector('[data-skin-export="'+id+'"]');window.__skinTallStyles=[];for(let p=n;p;p=p.parentElement)__skinTallStyles.push([p,p.style.cssText,p.scrollTop,p.scrollLeft]);const width=getComputedStyle(n).width;n.style.setProperty('width',width,'important');for(let p=n.parentElement;p;p=p.parentElement){p.style.setProperty('overflow','visible','important');p.style.setProperty('overflow-x','visible','important');p.style.setProperty('overflow-y','visible','important');}},item.id);
          await page.setViewportSize({width:sceneWidth,height:Math.max(sceneHeight,clip.y+clip.height)});
          await page.evaluate(({id,r})=>{const n=document.querySelector('[data-skin-export="'+id+'"]'),now=n.getBoundingClientRect();n.style.setProperty('position','relative','important');n.style.setProperty('left',(r.x-now.x)+'px','important');n.style.setProperty('top',(r.y-now.y)+'px','important');const after=n.getBoundingClientRect();if(['x','y','width','height'].some(k=>Math.abs(after[k]-r[k])>.001))throw Error('Original tall image changed geometry during isolation');},{id:item.id,r});
        }
        await hidden.evaluate(n=>n.sheet.disabled=true);
        const target='[data-skin-export="'+item.id+'"]';
        const mask=await page.addStyleTag({content:'html,body{background:transparent!important}body,body *,body *::before,body *::after{visibility:hidden!important}dialog::backdrop{background:transparent!important;backdrop-filter:none!important}'+target+'{visibility:visible!important}'});
        try {
          await page.evaluate(id=>{for(const a of document.getAnimations())if(a.transitionProperty==='visibility'){try{a.finish();}catch{}}const n=document.querySelector('[data-skin-export="'+id+'"]');window.__skinImageOpacity=[];for(let p=n;p;p=p.parentElement){__skinImageOpacity.push([p,p.style.cssText]);const properties=document.getAnimations().filter(a=>a.effect?.target===p&&a.transitionProperty&&a.transitionProperty!=='opacity').map(a=>a.transitionProperty);p.style.setProperty('transition-property',properties.join(',')||'none','important');p.style.setProperty('opacity','1','important');}},item.id);
          file=await raster(file,{clip,omitBackground:true,animations:'allow'});
        } finally {
          await page.evaluate(()=>{for(const[p,css]of window.__skinImageOpacity??[])p.style.cssText=css;delete window.__skinImageOpacity;});await mask.evaluate(n=>n.remove());await hidden.evaluate(n=>n.sheet.disabled=false);
          if(item.originalTallImage){await page.evaluate(()=>{for(const[p,css,y,x]of window.__skinTallStyles??[]){p.style.cssText=css;p.scrollTop=y;p.scrollLeft=x;}delete window.__skinTallStyles;});await page.setViewportSize({width:sceneWidth,height:sceneHeight});}
        }
        (skins[item.key]??=[]).push({file,width:item.w,height:item.h,pad:0,
          padX:r.x-clip.x,padY:r.y-clip.y,graphic:true,includesText:!!item.nativeControlImage&&item.includesText,...(item.nativeControlImage?{nativeControl:true}:{}),text:item.text,state:item.state,
          ...(density===1?{}:{density})});
        continue;
      }
      await hidden.evaluate(n=>n.sheet.disabled=true);
      const geometry = await page.evaluate(({item,sceneHeight}) => {
        const n = document.querySelector(
            '[data-skin-export="' + item.id + '"]',
          ),
          clone = n.cloneNode(true),
          a = [n, ...n.querySelectorAll("*")],
          b = [clone, ...clone.querySelectorAll("*")];
        if (item.control==='select') clone.selectedIndex = n.selectedIndex;
        if(item.control==='text'){clone.value='';clone.removeAttribute('placeholder');clone.style.setProperty('caret-color','transparent','important');}
        for (let i = 0; i < a.length; i++) {
          const s = getComputedStyle(a[i]);
          for (const k of s)
            b[i].style.setProperty(k, s.getPropertyValue(k), "important");
          b[i].style.setProperty('animation','none','important');
          b[i].style.setProperty('transition','none','important');
          if (i && !item.graphic)
            b[i].style.setProperty("visibility", "hidden", "important");
        }
        if(item.livePseudoLayers)clone.style.setProperty('filter','none','important');
        if (!item.graphic && !item.includesText)
          for (const child of clone.childNodes)
            if (child.nodeType === 3) child.data = "";
        clone.dataset.skinClone = "yes";
        for (const [k, v] of Object.entries({
          position: "fixed",
          left: item.pad + item.phaseX + "px",
          top: item.pad + item.phaseY + "px",
          right: "auto",
          bottom: "auto",
          margin: "0",
          transform: "none",
          opacity: "1",
          visibility: "visible",
          width: item.w + "px",
          height: item.h + "px",
          boxSizing: "border-box",
          zIndex: "2147483647",
        }))
          clone.style.setProperty(
            k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()),
            v,
            "important",
          );
        const style = document.createElement("style");
        for (const pseudo of ["::before", "::after"]) {
          const s = getComputedStyle(n, pseudo);
          style.textContent +=
            ':is(#skin-force-one,[data-skin-clone="yes"]):is(#skin-force-two,[data-skin-clone="yes"])' +
            pseudo +
            "{" +
            [...s]
              .map((k) => k + ":" + s.getPropertyValue(k) + "!important")
            .join(";") + ';animation:none!important;transition:none!important' +
            "}";
        }
        document.head.append(style);
        document.body.append(clone);
        window.__skinClone = clone;
        window.__skinStyle = style;
        return {
          x: 0,
          y: 0,
          width: Math.ceil(item.w) + item.pad*2,
          height: Math.ceil(item.h) + item.pad*2,
        };
      }, {item,sceneHeight});
      await hidden.evaluate(n=>n.sheet.disabled=false);
      await page.evaluate(()=>{if(document.getAnimations().some(a=>a.transitionProperty&&/mask-image/.test(a.transitionProperty)))throw Error('Source CSS animates the component isolation mask; use an isolated capture adapter');});
      let file = `${directory}/` + hash + ".png";
      let layerStyle;
      if(item.layers.length)layerStyle=await page.addStyleTag({content:item.layers.map(p=>layerSelector+'::'+p+'{visibility:hidden!important}').join('')});
      // Enlarge only after freezing the clone's computed styles. Otherwise a
      // full-width component loses its right edge and shadow in the texture.
      if(geometry.width>sceneWidth||geometry.height>sceneHeight)await page.setViewportSize({width:Math.max(sceneWidth,geometry.width),height:Math.max(sceneHeight,geometry.height)});
      file=await raster(file,{
        clip: geometry,
        omitBackground: true,
        animations: "allow",
      });
      const pseudoLayers={};
      if(item.layers.length){
        await layerStyle.evaluate(n=>n.remove());
        for(const pseudo of item.layers){
          let layerFile=file.replace('.png','-'+pseudo+'.png');
          await page.evaluate(()=>{window.__skinLayerCss=__skinClone.style.cssText;for(const [k,v]of Object.entries({visibility:'hidden','background-color':'transparent','background-image':'none','border-color':'transparent','box-shadow':'none'}))__skinClone.style.setProperty(k,v,'important');});
          const override=await page.addStyleTag({content:layerSelector+'::before,'+layerSelector+'::after{visibility:hidden!important}'+layerSelector+'::'+pseudo+'{visibility:visible!important;opacity:1!important;'+(item.livePseudoLayers?'transform:none!important;animation:none!important;transition:none!important;':'')+'}'});
          layerFile=await raster(layerFile,{clip:geometry,omitBackground:true,animations:'allow'});
          await override.evaluate(n=>n.remove());await page.evaluate(()=>__skinClone.style.cssText=__skinLayerCss);pseudoLayers[pseudo]={file:layerFile,...(item.livePseudoLayers?{liveTransform:true,filter:item.pseudoFilters[pseudo]}:{})};
        }
      }
      let foregroundFile;
      if(item.foreground) {
        foregroundFile=file.replace('.png','-foreground.png');
        await page.evaluate(()=>__skinClone.style.setProperty('visibility','hidden','important'));
        foregroundFile=await raster(foregroundFile,{clip:geometry,omitBackground:true,animations:'allow'});
      }
      (skins[item.key] ??= []).push({
        file,
        phaseSpace:'layout',
        ...(item.layerOrigin===undefined?{}:{layerOrigin:item.layerOrigin}),
        ...(item.layers.length?{dynamicVariables:item.dynamicVariables,pseudoLayers}:{}),
        ...(item.livePseudoLayers?{liveFilter:true}:{}),
        ...(item.bakedFilter?{bakedFilter:true}:{}),
        ...(foregroundFile?{foregroundFile}:{}),
        width: item.w,
        height: item.h,
        pad: item.pad,
        padX: item.pad + item.phaseX,
        padY: item.pad + item.phaseY,
        graphic: item.graphic,
        text: item.text,
        includesText: item.includesText,
        ...(item.control ? { control: item.control } : {}),
        state: item.state,
        ...(density === 1 ? {} : { density }),
      });
      await page.evaluate(() => {
        __skinClone.remove();
        __skinStyle.remove();
      });
      if(geometry.width>sceneWidth||geometry.height>sceneHeight)await page.setViewportSize({width:sceneWidth,height:sceneHeight});
    }
    await hidden.evaluate((n) => n.remove());
    console.log(name, components.length, "components", seen.size, "unique");
  }

 await capture('initial');
 const flow=JSON.parse(await fs.readFile(path.resolve(get('flow')),'utf8'));validateFlow(flow,config);
 for(const step of flow.steps){if(contextSelector&&step.type==='wait')await advanceMotion(app.session,step.ms);else {await app.session.perform(step);if(contextSelector){await sampleReferenceMotion(page);if(step.type!=='checkpoint')await advanceMotion(app.session,actionDelay);}}if(step.type==='checkpoint')await capture(step.name);}
 for(const key of Object.keys(skins))skins[key]=[...new Map(skins[key].map(item=>[JSON.stringify(item),item])).values()];
 await fs.writeFile(path.join(output,`skins${suffix}.generated.js`),'export const skins='+JSON.stringify(skins)+';\n');
 await fs.writeFile(metricsFile,JSON.stringify(fontMetrics,null,2)+'\n');
 await fs.writeFile(path.join(output,`font-metrics${suffix}.generated.js`),fontMetricsModule(fontMetrics));
 await fs.writeFile(path.join(output,`capture-${density}x.json`),JSON.stringify({components:seen.size,states,density,viewport:config.viewport},null,2));
}finally{await app.close();}
