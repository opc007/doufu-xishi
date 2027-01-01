(function (root) {
  const U = root.AIGCUtils;
  U.startCanvas2D = async function () {
    const host = root.__YoolaPreviewHost ? await root.__YoolaPreviewHost() : U.createCanvas2DHost();
    const cap=U.CanvasPort.settings?.renderProfile?.maxDpr;
    if(cap!==undefined) {
      if(!Number.isFinite(cap)||cap<1)throw Error('Invalid renderProfile.maxDpr');
      const size=host.size;
      host.size=()=>{
        const original=size.call(host);
        return {...original,deviceDpr:original.dpr,dpr:Math.min(original.dpr,cap)};
      };
    }
    const baseline = !!root.__YoolaBaseline;
    root.__yoolaHost = host;
    const loadImage=host.loadImage;
    const regions=U.CanvasPort.imageRegionsPacked?root[U.CanvasPort.engineGlobal].decodeAssetMap(U.CanvasPort.imageRegionsPacked):{};
    const atlasCache=new Map(),atlasPending=new Map();
    const atlas=src=>{
      let result=atlasCache.get(src);
      if(result){atlasCache.delete(src);atlasCache.set(src,result);return Promise.resolve(result);}
      if(atlasPending.has(src))return atlasPending.get(src);
      result=loadImage.call(host,src).then(value=>{
        atlasPending.delete(src);atlasCache.set(src,value);
        while(atlasCache.size>2)atlasCache.delete(atlasCache.keys().next().value);
        return value;
      },error=>{atlasPending.delete(src);throw error;});
      atlasPending.set(src,result);return result;
    };
    host.loadImage=async function image(src){
      if(/^data:/i.test(src))return loadImage.call(host,src);
      const region=regions[U.resolveAsset(src)];
      if(region){
        const surface=host.makeCanvas();surface.width=region.width;surface.height=region.height;
        surface.getContext('2d').drawImage(await atlas(region.src),region.x,region.y,region.width,region.height,0,0,region.width,region.height);
        return surface;
      }
      const parts=U.CanvasPort.imageTiles?.[U.resolveAsset(src)];
      if(!parts)return loadImage.call(host,src);
      const surface=host.makeCanvas();surface.width=parts.width;surface.height=parts.height;
      const images=await Promise.all(parts.parts.map(part=>image(part.src)));
      const ctx=surface.getContext('2d');
      parts.parts.forEach((part,i)=>ctx.drawImage(images[i],part.x,part.y));
      return surface;
    };
    // Platform overlays are outside the paused game's capture handlers. Route
    // their input first while retaining the same Canvas geometry and gestures.
    const bind=host.bind;
    host.bind=events=>{
      const forwarded={};
      for(const [name,fn]of Object.entries(events))forwarded[name]=event=>{
        if(name==='resize')return fn(event);
        const overlay=U.overlayInput;
        return overlay?overlay[name]?.(event):fn(event);
      };
      host.events=forwarded;
      bind?.call(host,forwarded);
    };
    U.ProjectPort?.extendHost?.(host);
    // Decode only explicitly selected cold-path images before enabling input.
    // Keep the original resource keys so the engine reuses these exact images.
    const startup=U.CanvasPort.settings?.startupImages;
    const size=host.size?.()??{},ratio=size.dpr??1,density=ratio>2?'3':ratio>1?'2':'1';
    const viewportKey=size.width+'x'+size.height+'@'+density;
    const list=Array.isArray(startup)?startup:startup?.[viewportKey]??startup?.[density]??[];
    const queue=[...new Set(list.map(src=>src.replace(/^\.\//,'')))];
    const images=host.images??=new Map();
    await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{
      while(queue.length){const src=queue.shift();if(!images.has(src))images.set(src,await host.loadImage(src));}
    }));
    const engine = await root[U.CanvasPort.engineGlobal].start(host, {...U.CanvasPort.settings,baseline, preloadImages: false});
    root.__canvasFull = engine;
    console.log('[Canvas2D] motion ready: html-to-yoola-1.1.0');
    await U.ProjectPort?.prepare?.(engine, host, {baseline});
    await engine.settleAssets();
    const sourceApi=engine.global.__fidelity;
    root.__fidelity = U.ProjectPort?.fidelity?.(engine) || {ready:true,settle:()=>engine.settleAssets(),getState:sourceApi?.getState?.bind(sourceApi),getFullState:sourceApi?.getFullState?.bind(sourceApi)};
    host.ready?.();
    return engine;
  };
  U.canvasReady = U.startCanvas2D().catch(error => {root.__yoolaBootError = String(error.stack || error); console.error('[Canvas2D startup]', error); throw error;});
})(typeof window !== 'undefined' ? window : globalThis);
