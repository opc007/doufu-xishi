/* Native services for a DOM-free Canvas2D engine. Platform calls stay in the
 * official, unmodified kwaiOpenApi modules; the screen is created by kshelper. */
(function (root) {
  // Resolve only assets registered in the platform-generated manifest. Reuse
  // readable SDK cache hits. New files belong to this session, never to saves.
  function sessionMedia(canvas,info) {
    const U=root.AIGCUtils, paths=new Map(), loadingImages=new Map(), jobs=[];
    const stats={temporary:0,cacheHits:0,retries:0,failed:0};
    let active=0,waiting=null,booting=true;
    const urlFor=src=>Object.prototype.hasOwnProperty.call(root.AIGCResourceManifest||{},src)
      ? root.AIGCResourceManifest[src] : null;
    const explain=e=>String(e?.errMsg||e?.message||e?.type||'media error').slice(0,180);
    function limited(work){
      return new Promise((resolve,reject)=>{
        function run(){
          active++;
          Promise.resolve().then(work).then(resolve,reject).finally(()=>{
            active--;if(jobs.length)jobs.shift()();
          });
        }
        if(active<6)run();else jobs.push(run);
      });
    }
    function timed(op,label){
      return new Promise((resolve,reject)=>{
        let done=false,task;
        const finish=(fn,value)=>{if(done)return;done=true;clearTimeout(timer);fn(value);};
        const timer=setTimeout(()=>{
          finish(reject,Error(label+' timeout'));
          try{task?.abort?.();}catch{}
        },15000);
        try{task=op(value=>finish(resolve,value),err=>finish(reject,err));}
        catch(err){finish(reject,err);}
      });
    }
    function temporary(url){
      return timed((ok,fail)=>KwaiNetwork.downloadFile({
        url,
        onSuccess(result){
          if(!result||result.statusCode!==200||!result.tempFilePath){
            fail(Error('Temporary download HTTP '+(result?.statusCode??'unknown')));return;
          }
          stats.temporary++;
          ok(result.tempFilePath);
        },onFail:fail
      }),'download');
    }
    function local(src,refresh=false){
      const url=urlFor(src);
      if(!url)return Promise.resolve(src);
      if(!refresh&&paths.has(src))return paths.get(src);
      const pending=limited(async()=>{
        if(!refresh&&U.ResourceLoader?.isLocalFileExist?.(src)){
          try{
            const file=await timed((ok,fail)=>U.ResourceLoader.download(src).then(ok,fail),'cache');
            stats.cacheHits++;return file;
          }catch{ /* cache can disappear between access and open */ }
        }
        return temporary(url);
      });
      paths.set(src,pending);
      pending.catch(()=>{if(paths.get(src)===pending)paths.delete(src);});
      return pending;
    }
    function decode(file){
      return timed((ok,fail)=>KwaiMedia.Image.load(file).then(ok,fail),'image');
    }
    function retry(error,src){
      if(waiting)return waiting;
      stats.failed++;
      console.warn('[Canvas2D media] load paused',src,explain(error));
      const width=info.windowWidth,height=info.windowHeight,cy=height/2+42;
      const ctx=canvas.getContext('2d');
      ctx.save();
      try{
        ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
        ctx.fillStyle='#fff6df';ctx.fillRect(0,0,width,height);
        ctx.fillStyle='#563d29';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.font='bold 20px sans-serif';ctx.fillText('图片加载未完成',width/2,cy-91);
        ctx.font='15px sans-serif';ctx.fillText('请检查网络后重试',width/2,cy-57);
        ctx.fillStyle='#39705a';ctx.fillRect(width/2-86,cy-25,172,50);
        ctx.fillStyle='white';ctx.font='bold 17px sans-serif';ctx.fillText('重新加载',width/2,cy);
      }finally{ctx.restore();}
      waiting=new Promise(resolve=>{
        const unbind=root.KwaiTouch.bind({end(p){
          if(Math.abs(p.x-width/2)>86||Math.abs(p.y-cy)>25)return;
          unbind();waiting=null;stats.retries++;resolve();
        }});
      });
      return waiting;
    }
    async function loadImage(src){
      if(!urlFor(src))return KwaiMedia.Image.load(src);
      for(;;){
        if(waiting)await waiting;
        const attempt=stats.retries;
        try{
          const file=await local(src);
          try{return await decode(file);}
          catch{
            // A stale cache or expired temporary file needs a fresh download.
            return await decode(await local(src,true));
          }
        }catch(err){
          paths.delete(src);
          if(!booting)throw Error('Image '+src+' '+explain(err));
          // A late failure from the last batch must not open another prompt.
          if(attempt===stats.retries)await retry(err,src);
        }
      }
    }
    function image(src){
      if(loadingImages.has(src))return loadingImages.get(src);
      const request=loadImage(src).finally(()=>loadingImages.delete(src));
      loadingImages.set(src,request);
      return request;
    }
    return {image,local,stats,started(){booting=false;}};
  }
  root.AIGCUtils.createCanvas2DHost = function () {
    const info = KwaiBase.getSystemInfo();
    if (!info) throw Error('Yoola system information unavailable');
    const canvas = root.canvas;
    if (!canvas || !canvas.getContext('2d')) throw Error('Canvas2D unavailable');
    const resolve = root.AIGCUtils.resolveAsset;
    const storage = root.AIGCUtils.createChunkStorage(KwaiStorage,'yoola-canvas:');
    const media=sessionMedia(canvas,info);
    const effects=root.KwaiAudioVoices.create(4,{
      resolve(src,ready,fail){media.local(resolve(src)).then(ready).catch(fail);}
    });
    let callbacks, hidden = false, releaseTouch, visibilityEpoch=0, bgmTicket=0;
    const host = {
      canvas, systemInfo: info,
      globals:{NativeEffects:effects},audioBackend:'ks-inner-audio-native-effects',
      size: () => ({width: info.windowWidth, height: info.windowHeight, dpr: info.pixelRatio || 1}),
      now: () => AIGCUtils._now(),
      frame: fn => requestAnimationFrame(fn),
      cancelFrame: id => cancelAnimationFrame(id),
      makeCanvas: () => KwaiRender.createOffscreenCanvas(1, 1),
      loadImage: src => /^data:/i.test(src)?root.KwaiRasterImages.load(src):media.image(resolve(src)),
      mediaPath: resolve,assetStats:media.stats,
      storageGet: key => storage.get(key),
      storageSet: (key, value) => storage.set(key,value),
      storageRemove: key => storage.remove(key),
      device: {userAgent: 'Yoola Canvas2D ' + (info.platform || ''), clipboard: {writeText: async () => {throw Error('当前环境不支持复制，请手动记录');}}},
      fonts: async fonts => {
        const aliases = {};
        for (const f of fonts) {
          const src = f.src?.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
          if (!src) continue;
          const alias = f.fontFamily.replace(/^['"]|['"]$/g, '');
          aliases[alias] = await new Promise((ok, fail) => KwaiRender.loadFont(resolve(src), alias, ok, fail));
        }
        return aliases;
      },
      audio: src => {
        let path = src || '', volume = 1, paused = true, loop = false, ticket = 0;
        const audio = {
          get src() {return path;}, set src(v) {ticket++;path = v;},
          get volume() {return volume;}, set volume(v) {volume = v; if(loop)KwaiMedia.Audio.setBgmVolume(v);else KwaiMedia.Audio.setSfxVolume(v);},
          get loop() {return loop;}, set loop(v) {loop = !!v;},
          get paused() {return paused;}, get readyState() {return 4;},
          get currentTime() {return 0;}, set currentTime(v) {if (v === 0) KwaiMedia.Audio.stopBgm();},
          async play() {
            if(!path||hidden)return;
            const current=++ticket, epoch=visibilityEpoch, bgm=loop?++bgmTicket:0;
            paused=false;
            try{
              const file=await media.local(resolve(path));
              if(current!==ticket||paused)return;
              if(hidden||epoch!==visibilityEpoch||(bgm&&bgm!==bgmTicket)){paused=true;return;}
              KwaiMedia.Audio.setBgmVolume(volume);
              if(loop)KwaiMedia.Audio.playBgm(file);else KwaiMedia.Audio.playSfx(file);
            }catch(e){if(current===ticket)paused=true;console.warn('[Canvas2D audio]',path,String(e?.errMsg||e?.message||e));}
          },
          pause() {ticket++;paused = true; if (loop) KwaiMedia.Audio.pauseBgm();},
          load() {}, addEventListener() {}, removeEventListener() {}, canPlayType() {return 'probably';}
        };
        return audio;
      },
      input(value, changed, target, commit) {
        KwaiDevice.showKeyboard({defaultValue: value, maxLength: Number(target?.getAttribute('maxlength')) || 2000,
          multiple: target?.name === 'textarea', confirmType: 'done'});
        callbacks = {changed, commit};
      },
      bind(events) {
        media.started();
        releaseTouch?.();
        host.events = events;
        releaseTouch=root.KwaiTouch.bind(events);
        console.log('[Canvas2D] native touch ready: ks-touch-v1, session media',info.windowWidth+'x'+info.windowHeight,'DPR',info.pixelRatio||1);
        host.unbindInput=()=>{releaseTouch?.();releaseTouch=null;};
        KwaiBase.onHide(() => {releaseTouch?.cancel();hidden = true; visibilityEpoch++; effects.visibility(true); host.onVisibility?.(true); KwaiMedia.Audio.pauseBgm();});
        KwaiBase.onShow(() => {hidden = false; effects.visibility(false); host.onVisibility?.(false);});
        KwaiDevice.onMemoryWarning?.(()=>host.memoryPressure?.());
        KwaiDevice.onKeyboardInput(e => callbacks?.changed(e.value));
        KwaiDevice.onKeyboardConfirm(e => {callbacks?.changed(e.value); callbacks?.commit?.(); KwaiDevice.hideKeyboard();});
      }
    };
    KwaiRender.setPreferredFramesPerSecond(60);
    return host;
  };
})(typeof window !== 'undefined' ? window : globalThis);
