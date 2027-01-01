// Browser-only Canvas/image/font/keyboard provider. No game UI is rendered by HTML.
window.__YoolaBaseline = new URLSearchParams(location.search).has("baseline");
window.__YoolaPreviewHost = async function () {
  const canvas = document.getElementById("game"),
    ime = document.getElementById("ime"),
    baseline = new URLSearchParams(location.search).has("baseline");
  window.canvas = canvas;
  window.__fidelity = { ready: false };
  let inputChanged, inputCommitted, wheelSurface;
  const baselineStorage=new Map(Object.entries(window.__fidelityInitialStorage??{}).map(([k,v])=>[k.startsWith('full:')?k.slice(5):k,typeof v==='string'?v:JSON.stringify(v)]));
  ime.addEventListener("change", () => inputCommitted?.());
  ime.addEventListener("keydown", (e) => {
    if (e.key === "Enter") ime.blur();
  });
  ime.addEventListener("input", () => inputChanged?.(ime.value));
  const effects=window.KwaiAudioVoices?.create(4,{
    resolve:(src,ready)=>ready(AIGCUtils.resolveAsset(src)),
    api:{createInnerAudioContext(){
      const audio=new Audio();let canceled=false;const errors=new Set();
      const failed=e=>{if(!canceled)for(const fn of errors)fn(e);};
      audio.addEventListener('error',()=>failed(audio.error??Error('Audio decode failed')));
      return {
        get src(){return audio.src;},set src(v){audio.src=v;},
        get loop(){return audio.loop;},set loop(v){audio.loop=v;},
        get volume(){return audio.volume;},set volume(v){audio.volume=v;},
        get playbackRate(){return audio.playbackRate;},set playbackRate(v){audio.playbackRate=v;},
        play(){canceled=false;audio.play()?.catch(failed);},
        stop(){canceled=true;audio.pause();try{audio.currentTime=0;}catch{}},
        destroy(){canceled=true;audio.pause();audio.removeAttribute('src');audio.load();},
        onPlay(fn){audio.addEventListener('playing',fn);},
        onEnded(fn){audio.addEventListener('ended',fn);},onError(fn){errors.add(fn);},
      };
    }},
  });
  function previewReward(engine,cancelled){
    return new Promise((resolve,reject)=>{
      const tree=engine.tree,dialog=tree.createNode('dialog'),U=window.AIGCUtils;
      const section=tree.createNode('section');
      dialog.attachNode(section);
      for(const [kind,content,flag] of [
        ['h2','体验提示'],['p','这是一条测试广告，上线后会自动插入真实广告'],
        ['button','关闭广告','data-yoola-reward'],['button','×','data-yoola-cancel']
      ]){
        const node=tree.createNode(kind);
        node.text=content;
        if(flag)node.setAttribute(flag,'');
        section.attachNode(node);
      }
      dialog.paint.cssText='padding:24px;max-width:320px;border:0;border-radius:20px;background:#fffaf0;color:#315b6c';
      dialog.find('[data-yoola-reward]').paint.cssText='display:block;width:100%;height:48px;margin-top:18px;border:0;border-radius:12px;background:#315b6c;color:#ffffff;font-size:18px';
      dialog.find('[data-yoola-cancel]').paint.cssText='position:absolute;top:8px;right:8px;display:block;width:44px;height:44px;border:0;background:transparent;color:#315b6c;font-size:24px';
      tree.documentElement.attachNode(dialog);
      const previous=U.overlayInput;let finished=false,press;
      const reward=dialog.find('[data-yoola-reward]'),cancel=dialog.find('[data-yoola-cancel]');
      const hit=point=>{const n=engine.painter.hit(point.x,point.y)?.closest('button');return n===reward||n===cancel?n:null;};
      const done=(ok)=>{if(finished)return;finished=true;U.overlayInput=previous;dialog.close();dialog.remove();ok?resolve():reject(cancelled());};
      U.overlayInput={
        start(point){press={point,node:hit(point)};},
        move(point){if(press && Math.hypot(point.x-press.point.x,point.y-press.point.y)>6)press=null;},
        end(point){const node=hit(point);if(press?.node && press.node===node)done(node===reward);press=null;},
        cancel(){press=null;},
        key(event){if(event.key==='Escape')done(false);}
      };
      dialog.find('[data-yoola-reward]').addEventListener('click',()=>done(true),{once:true});
      dialog.find('[data-yoola-cancel]').addEventListener('click',()=>done(false),{once:true});
      dialog.showModal();tree.invalidate();
    });
  }
  const host = {
    previewReward,
    canvas,
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    size: () => ({
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
    }),
    loadImage: (src) =>
      new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => image.decode().then(() => resolve(image), reject);
        image.onerror = () => reject(Error("资源加载失败: " + src));
        if(/^data:/i.test(src)){window.KwaiRasterImages.parse(src);image.src=src;}else image.src = AIGCUtils.resolveAsset(src);
      }),
    mediaPath: (src) => (AIGCUtils.resolveAsset(src)),
    openLink: (url, download) => {
      const a = document.createElement("a");
      a.href = url;
      if (download) a.download = download;
      a.click();
    },
    makeCanvas: () => document.createElement("canvas"),
    idle: (callback, options) => requestIdleCallback(callback, options),
    cancelIdle: (id) => cancelIdleCallback(id),
    frame: (callback) => requestAnimationFrame(callback),
    cancelFrame: (id) => cancelAnimationFrame(id),
    storageGet: (key) =>
      baseline ? (baselineStorage.get(key)??null) : localStorage.getItem("full:" + key),
    storageSet: (key, value) => {
      if (baseline) baselineStorage.set(key,String(value));
      else localStorage.setItem("full:" + key, value);
    },
    storageRemove: (key) => baseline?baselineStorage.delete(key):localStorage.removeItem("full:" + key),
    device: navigator,
    secureContext: isSecureContext,
    URL: window.URL,
    URLSearchParams: window.URLSearchParams,
    TextEncoder: window.TextEncoder,
    TextDecoder: window.TextDecoder,
    globals: { Blob: window.Blob, File: window.File,...(effects?{NativeEffects:effects}:{}) },
    audioBackend:effects?'html-audio-native-effects':'web-audio-capable',
    AudioContext: window.AudioContext ?? window.webkitAudioContext,
    crypto: window.crypto,
    fonts: async (list) => {
      for (const font of list) {
        const src = font.src?.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
        if (!src) continue;
        const family = font.fontFamily.replace(/^['"]|['"]$/g, "");
        const face = new FontFace(
          family,
          `url(${AIGCUtils.resolveAsset(src)})`,
          {
            weight: font.fontWeight || "normal",
            style: font.fontStyle || "normal",
          },
        );
        await face.load();
        document.fonts.add(face);
      }
    },
    audio: (src) => {
      const audio = src ? new Audio(AIGCUtils.resolveAsset(src)) : new Audio();
      return audio;
    },
    now: () => AIGCUtils._now(),
    input: (value, changed, target, commit) => {
      ime.value = value;
      inputChanged = changed;
      inputCommitted = commit;
      ime.focus();
    },
    bind: (events) => {
      document.addEventListener("visibilitychange", () => {effects?.visibility(document.hidden);host.onVisibility?.(document.hidden);});
      addEventListener("pagehide", () => {effects?.visibility(true);host.onVisibility?.(true);});
      addEventListener("pageshow", () => {effects?.visibility(document.hidden);host.onVisibility?.(document.hidden);});
      let down = false;
      const point = (event) => {
        const rect = canvas.getBoundingClientRect();
        const { width, height } = host.size();
        return {
          x: ((event.clientX - rect.left) * width) / rect.width,
          y: ((event.clientY - rect.top) * height) / rect.height,
        };
      };
      canvas.addEventListener("pointerdown", (e) => {
        down = true;
        canvas.setPointerCapture(e.pointerId);
        events.start(point(e));
      });
      canvas.addEventListener("pointermove", (e) => {
        if (down) events.move(point(e));
      });
      canvas.addEventListener("pointerup", (e) => {
        down = false;
        events.end(point(e));
      });
      // Keep the game canvas stationary while a native, invisible scroll
      // surface measures browser wheel movement. DOM WheelEvent.deltaY can
      // differ from the browser's actual CSS scroll distance at high DPR.
      const wheelViewport = document.createElement("div");
      wheelSurface = wheelViewport;
      wheelViewport.id = "azhu-wheel-viewport";
      wheelViewport.style.cssText = "position:fixed;inset:0;overflow:auto;scrollbar-width:none;overscroll-behavior:none;overflow-anchor:none";
      const wheelSpace = document.createElement("div");
      wheelSpace.style.height = "400000px";
      wheelSpace.setAttribute("aria-hidden", "true");
      const wheelStyle = document.createElement("style");
      wheelStyle.textContent = "#azhu-wheel-viewport::-webkit-scrollbar{display:none}";
      document.head.append(wheelStyle);
      canvas.before(wheelViewport);
      wheelViewport.append(canvas, wheelSpace);
      canvas.style.position = "sticky";
      canvas.style.top = "0";
      wheelViewport.scrollTop = 200000;
      let lastWheelScroll = wheelViewport.scrollTop, wheelPoint;
      canvas.addEventListener("wheel", (event) => {
        wheelPoint = point(event);
      }, { passive: true });
      wheelViewport.addEventListener("scroll", () => {
        const next = wheelViewport.scrollTop;
        const deltaY = next - lastWheelScroll;
        lastWheelScroll = next;
        if (deltaY && wheelPoint) events.wheel({ ...wheelPoint, deltaY });
        if (next < 10000 || next > 390000) {
          lastWheelScroll = 200000;
          wheelViewport.scrollTop = lastWheelScroll;
        }
      });
      canvas.addEventListener("pointercancel", (e) => {
        down = false;
        events.cancel(point(e));
      });
      addEventListener("keydown", e => {
        if(e.isComposing||e.target===ime)return;
        if(events.key({type:e.type,key:e.key,code:e.code,shiftKey:e.shiftKey,
          altKey:e.altKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey})===true)e.preventDefault();
      });
      addEventListener("resize", events.resize);
      // Moving between displays or changing browser zoom can change DPR
      // without changing the canvas's CSS size.
      let resolution;
      const watchResolution = () => {
        resolution?.removeEventListener("change", onResolutionChange);
        resolution = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
        resolution.addEventListener("change", onResolutionChange, {
          once: true,
        });
      };
      const onResolutionChange = () => {
        watchResolution();
        events.resize();
      };
      watchResolution();
      // Fit the scroll measuring viewport as well as its sticky canvas.
      fitPreview?.(true);
    },
  };
  const preview = AIGCUtils.CanvasPort?.settings?.previewViewport;
  let fitPreview;
  if (!baseline && preview) {
    let appliedCss;
    const originalSize = host.size;
    fitPreview = (force = false) => {
      const actual = originalSize();
      const fit = actual.width > 720 ||
        ((preview.width <= preview.height) !== (actual.width <= actual.height));
      const ratio = preview.width / preview.height;
      const height = fit ? Math.min(actual.height, actual.width / ratio) : actual.height;
      const width = fit ? height * ratio : actual.width;
      const css = 'display:block;' + (wheelSurface ?
        'position:sticky;left:0;top:0;transform:none;' :
        'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);') +
        'width:' + width + 'px;height:' + height + 'px;touch-action:none';
      if (force || css !== appliedCss) {
        canvas.style.cssText = css;
        if (wheelSurface) wheelSurface.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:' + width + 'px;height:' + height + 'px;overflow:auto;scrollbar-width:none;overscroll-behavior:none;overflow-anchor:none';
        appliedCss = css;
      }
      return {width, height, dpr:actual.dpr};
    };
    host.size = () => fitPreview();
    fitPreview();
  }
  host.ready = () => {canvas.dataset.ready = "true";};
  return host;
};
