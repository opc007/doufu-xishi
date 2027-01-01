import {imageKey,RasterCache} from './image-cache.js';
import {moveFocus} from './navigation.js';
import {installInteractionMeter} from './interaction-meter.js';
import {installOverlayCache} from './overlay-cache.js';
import {installScrollCache} from './scroll-cache.js';
import {installSurfaceBudget} from './surface-budget.js';
import {createScrollPhysics} from "./scroll-physics.js";
import {installRenderPower} from "./power.js";
import { FrameLoop } from './frame-loop.js';
import { CssAnimationEvents } from "./css-animation.js";
import {
  Utf8Encoder,
  Utf8Decoder,
  QueryParams,
  ResourceURL,
  b64encode,
  b64decode,
} from "./stdlib.js";
import { dialogs } from "./dialogs.js";
import { UiTree, UiEvent, isFocusVisible } from "./tree.js";
import { Styles } from "./style.js";
import { Layout } from "./layout.js";
import { Painter } from "./paint.js";
import { html, sheets, assetFiles } from "./data.generated.js";
import { initial, modules } from "./source.generated.js";
export async function start(host, settings = {}) {
  let booting = true,
    engine;
  const images = new RasterCache(host.images);
  host.imageKey=imageKey;
  host.images = images;
  const pendingImages = new Map(),
    failedImages = new Set();
  host.image = async (src) => {
    if(!String(src??'').trim())return null;
    if (images.has(src)) return images.get(src);
    const key=imageKey(src);
    if (pendingImages.has(key)) return pendingImages.get(key);
    const promise = Promise.resolve().then(()=>host.loadImage(src))
      .then((image) => {
        images.set(key, image);failedImages.delete(key);
        pendingImages.delete(key);
        // A newly decoded source image may establish an auto-sized element's
        // intrinsic dimensions. Texture arrivals only need another paint.
        if(host.intrinsicImageSources?.has(src)||/^(?:\.\/)?(?:full\/)?media\//.test(src))tree.invalidate();
        else host.invalidate?.();
        return image;
      })
      .catch((error) => {
        pendingImages.delete(key);
        failedImages.add(key);
        tree.report(error);
        throw error;
      });
    pendingImages.set(key, promise);
    return promise;
  };
  host.getImage = (src) => {
    if (!String(src??'').trim()) return null;
    if (!images.has(src) && !pendingImages.has(imageKey(src)) && !failedImages.has(imageKey(src)))
      host.image(src).catch(() => {});
    return images.get(src);
  };
  const tree = new UiTree(host),
    styles = new Styles(tree, host.size);
  styles.reducedMotion = settings.reducedMotion ?? host.reducedMotion ?? false;
  const context = host.canvas.getContext("2d");
  const animationEvents = new CssAnimationEvents(tree, styles);
  host.animationEvents = animationEvents;
  const layout = new Layout(tree, styles, context, host.size),
    painter = new Painter(tree, styles, host);
  const frames = new FrameLoop(host,()=>painter.draw(),e=>tree.report(e));
  // A source canvas driven by queued source rAF must draw its own next raster
  // before composition. Do not submit a stale raster as input feedback.
  const allowInputCommit=host.canCommitInput;
  host.canCommitInput=()=>allowInputCommit?.call(host)!==false&&(!frames.callbacks.size||!tree.find('canvas'));
  host.invalidate = () => {if(!booting)frames.invalidate();};
  host.invalidateInline=(node,key)=>styles.invalidateInline(node,key);
  host.invalidateStyle = (node) => styles.clear(node);
  host.invalidateMutation = (record) => styles.invalidateMutation(record);
  host.noteMotion = node=>{if(!booting)animationEvents.note(node);};
  host.styleMutation = record=>{
    if(booting)return;
    if(record.type==='attributes')animationEvents.note(record.target);
    if(record.type==='childList')for(const n of record.addedNodes??[])if(n.nodeType===1)animationEvents.note(n);
  };
  host.primeVisual = (node,s)=>painter.warm(node,s);
  host.styleOf = node=>styles.of(node);
  host.focusChanged=(from,to,beforeVisible,afterVisible,modalityOnly=false)=>{
    if(styles.focusMayAffect(from,to,beforeVisible,afterVisible,modalityOnly)){tree.styleRevision++;tree.invalidate();}
    else if(!beforeVisible&&!afterVisible&&(!from||from.name==='button')&&(!to||to.name==='button'))host.invalidate();
    else tree.invalidatePaint();
  };
  host.canUsePaintLayout = () => layout.flowRevision===tree.flowRevision;
  const stableGeometry=()=>!tree.pendingGlobalFlow&&layout.styleVersion===tree.styleRevision&&layout.viewportWidth===host.size().width&&layout.viewportHeight===host.size().height&&layout.fontAliasMap===styles.fontAliases;
  const sizeMotion=p=>styles.layoutMotion?.has(p)||[...(animationEvents.transitions.get(p)?.keys()??[])].some(k=>k==='width'||k==='height')||animationEvents.descriptions(styles.of(p)).some(d=>(styles.keyframes.get(d.name)??[]).some(f=>'width'in f.values||'height'in f.values));
  const independentDirty=(node,owner)=>{
    for(const dirty of [...(tree.pendingFlowNodes??[]),...(styles.pendingRoots??[])]){
      if(!dirty?.isConnected)continue;
      let anchor=dirty.nodeType===3?dirty.parentElement:dirty;
      while(anchor&&!['absolute','fixed'].includes(styles.of(anchor).position))anchor=anchor.parentElement;
      if(!anchor||(owner&&anchor.contains(owner))||anchor===node.parentElement)return false;
    }
    return true;
  };
  host.patchMaxHeight=(node,base,next)=>layout.patchMaxHeight(node,base,next);
  host.moveAbsolute = (node,key) => {
    const cb=node.absoluteContext,base=node.computed;
    if(!cb||!host.canUsePaintLayout()||!['left','top'].includes(key)||!['absolute','fixed'].includes(base?.position))return false;
    const movable=n=>n._children.every(c=>c.nodeType!==1||(!['fixed','sticky'].includes(c.computed?.position)&&movable(c)));
    if(!movable(node))return false;
    const next=styles.of(node),extent=key==='left'?cb.width:cb.height;
    if(!Number.isFinite(styles.px(next.width,cb.width))||!Number.isFinite(styles.px(next.height,cb.height)))return false;
    const to=layout.position(next[key],extent),from=layout.position(base[key],extent);
    if(!Number.isFinite(to)||!Number.isFinite(from))return false;
    layout.shift(node,key==='left'?to-from:0,key==='top'?to-from:0);node.computed=next;tree.invalidateScroll();return true;
  };
  host.readOffset=(node,axis)=>{
    // A newly revealed, definite positioned box can answer its own size while
    // its unobserved descendants still await layout. Never mark that work done.
    if(!node._layoutInput&&node.isConnected&&stableGeometry()){
      const s=styles.of(node);
      if(['absolute','fixed'].includes(s.position)&&!animationEvents.previous.has(node)&&!animationEvents.running.get(node)?.size&&!animationEvents.transitions.get(node)?.size&&!animationEvents.descriptions(s).length){
        let owner=null;if(s.position!=='fixed'){for(let p=node.parentElement;p;p=p.parentElement)if(layout.absoluteContainer(p)){owner=p;break;}}
        if((!owner||!owner.layoutHidden&&owner._layoutInput)&&independentDirty(node,owner)){
          let hidden=false;for(let p=node;p;p=p.parentElement)if(styles.of(p).display==='none'||sizeMotion(p)){hidden=true;break;}
          const b=owner?.borders??[0,0,0,0],cb=owner?{width:owner.box.width-b[1]-b[3],height:owner.box.height-b[0]-b[2]}:host.size(),measured=hidden?null:layout.definiteDimension(s,cb,axis);
          if(measured){node.borders=measured.borders;node.padding=measured.padding;layout.lazyOffsetReads=(layout.lazyOffsetReads??0)+1;return measured.value;}
        }
      }
    }
    if(node.layoutHidden||!node.isConnected||!node.absoluteContext||!node._layoutInput?.style||layout.viewportWidth!==host.size().width||layout.viewportHeight!==host.size().height)return;
    const s=styles.of(node),old=node._layoutInput.style,cb=node.absoluteContext,suffix=axis==='width'?'Width':'Height',sides=axis==='width'?['left','right']:['top','bottom'],extent=axis==='width'?cb.width:cb.height,
      keys=[axis,'min'+suffix,'max'+suffix,'boxSizing','position','display','fontSize','fontFamily','fontWeight','fontStyle',...(axis==='width'?['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth']:['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'])];
    const nodes=animationEvents.targets(node);
    for(const n of nodes){const style=styles.of(n);if(styles.layoutMotion?.has(n)||[...(animationEvents.transitions.get(n)?.keys()??[])].some(k=>k==='width'||k==='height')||animationEvents.descriptions(style).some(d=>(styles.keyframes.get(d.name)??[]).some(f=>'width'in f.values||'height'in f.values)))return 'layout';}
    const definite=Number.isFinite(styles.px(s[axis],extent,layout.font(s)));
    if(!definite)keys.push(...sides);
    if(!['absolute','fixed'].includes(s.position)||keys.some(k=>(s[k]??'')!==(old[k]??''))||(!definite&&!sides.every(k=>Number.isFinite(styles.px(s[k],extent,layout.font(s))))))return;
    if(!host.canUsePaintLayout()){
      if(tree.pendingGlobalFlow||layout.styleVersion!==tree.styleRevision)return;
      const owner=node.absoluteOwner;
      // A dirty out-of-flow sibling or descendant cannot resize this existing
      // containing block. Ancestor/global/normal-flow changes retain layout.
      for(const dirty of [...(tree.pendingFlowNodes??[]),...(styles.pendingRoots??[])]){
        if(!dirty?.isConnected)continue;
        let anchor=dirty.nodeType===3?dirty.parentElement:dirty;
        while(anchor&&!['absolute','fixed'].includes(styles.of(anchor).position))anchor=anchor.parentElement;
        if(!anchor||(owner&&anchor.contains(owner))||anchor===node.parentElement)return;
      }
    }
    for(let p=node;p;p=p.parentElement)if(styles.of(p).display==='none')return;
    // offset dimensions ignore transforms. Flush this animation subtree to
    // preserve remove-class/offsetWidth/add-class restarts without measuring
    // or sampling unrelated scenes. Any possible size effect uses full layout.
    animationEvents.sample(nodes);return node.box[axis];
  };
  host.prepareRect=node=>{
    if(tree.inLayout||host.canUsePaintLayout()||!stableGeometry()||!node.isConnected||node.layoutHidden||!node.absoluteContext||!node._layoutInput)return false;
    const s=styles.of(node),old=node._layoutInput.style,cb=node.absoluteContext;
    const keys=['width','height','minWidth','maxWidth','minHeight','maxHeight','aspectRatio','boxSizing','position','display','fontSize','fontFamily','fontWeight','fontStyle','left','top','right','bottom','transform','transformOrigin',...['Top','Right','Bottom','Left'].flatMap(side=>['margin'+side,'padding'+side,'border'+side+'Width','border'+side+'Style'])];
    if(!['absolute','fixed'].includes(s.position)||keys.some(k=>(s[k]??'')!==(old[k]??''))||!independentDirty(node,node.absoluteOwner))return false;
    for(const [axis,extent,sides,forced]of [['width',cb.width,['left','right'],'forcedW'],['height',cb.height,['top','bottom'],'forcedH']])if(!Number.isFinite(styles.px(s[axis],extent,layout.font(s)))&&!(Number.isFinite(node._layoutInput[forced])&&sides.every(k=>Number.isFinite(styles.px(s[k],extent,layout.font(s))))))return false;
    const chain=[];for(let p=node;p;p=p.parentElement){
      const style=styles.of(p);if(style.display==='none'||style.position==='sticky'||p.scrollTop||p.scrollLeft||sizeMotion(p))return false;chain.unshift(p);
    }
    const previousTime=host.frameTime,revision=tree.revision;host.frameTime??=host.now?.()??Date.now();
    try{
      animationEvents.sample(chain);if(animationEvents.layoutChanged||tree.revision!==revision)return false;
      let matrix=[1,0,0,1,0,0],parentBox={x:0,y:0};for(const p of chain){matrix=p.world=layout.matrixSelf(p,matrix,parentBox);if(p.computed?.display!=='contents')parentBox=p.box;}
      layout.scopedRectReads=(layout.scopedRectReads??0)+1;return true;
    }finally{host.frameTime=previousTime;}
  };
  let motionSample;
  host.layout = () => {
    layout.run({deferMatrix:true});
    host.sampleMotion(true);
    if(layout.flowRevision===tree.flowRevision){tree.pendingFlowNodes?.clear();tree.pendingGlobalFlow=false;styles.pendingRoots?.clear();layout.styleVersion=tree.styleRevision;}
  };
  host.sampleMotion = (force=false) => {
    const now=host.frameTime??host.now?.()??Date.now(),key=now+'|'+tree.revision+'|'+tree.styleRevision;
    if(force||motionSample!==key){
      animationEvents.sample();
      if(animationEvents.layoutChanged){const was=tree.inLayout;tree.inLayout=true;try{if(!layout.patchSizeMotion(animationEvents.layoutNodes))layout.run({deferMatrix:true,force:true});animationEvents.reapply();}finally{tree.inLayout=was;}}
      layout.matrix(tree.documentElement,[1,0,0,1,0,0],{x:0,y:0});
      motionSample=now+'|'+tree.revision+'|'+tree.styleRevision;
    }
    if(animationEvents.moving)frames.invalidate();
  };
  host.hitTest = (x, y) => painter.hit(x, y);
  const normalized = (src) =>
    String(src)
      .split(/[?#]/)[0]
      .replace(/^\.\//, "")
      .replace(/^.*?\/(assets\/)/, "$1");
  const loadedStyles = new Set();
  host.addStyles = (css) => styles.add(css);
  host.loadStyles = (src) => {
    const key = normalized(src);
    if (!loadedStyles.has(key) && sheets[key]) {
      loadedStyles.add(key);
      styles.add(sheets[key]);
    }
  };
  const pendingScripts = [];
  host.loadScript = (src, node) => {
    const key = normalized(src);
    if (booting) pendingScripts.push({ key, node });
    else {
      execute(key);
      node?.fire(new UiEvent("load"));
    }
  };
  const storage = {
    getItem: (key) => host.storageGet?.(key) ?? null,
    setItem: (key, value) => host.storageSet?.(key, String(value)),
    removeItem: (key) => host.storageRemove?.(key),
    clear: () => host.storageClear?.(),
  };
  let startupDone;
  const ready = new Promise((resolve) => {
    startupDone = resolve;
  });
  const global = { __startupDone: startupDone };
  global.window = global;
  global.globalThis = global;
  global.self = global;
  global.console = console;
  global.__PORT_RNG = host.random;
  global.AzhuRewardRng = host.rewardRng;
  Object.assign(global, {
    addEventListener: (...args) => tree.addEventListener(...args),
    removeEventListener: (...args) => tree.removeEventListener(...args),
    fire: (event) => tree.fire(event),
    dispatchEvent: (event) => tree.fire(event),
    Event: UiEvent,
    CustomEvent: UiEvent,
    requestAnimationFrame: callback => frames.request(callback),
    cancelAnimationFrame: id => frames.cancel(id),
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (...args) => clearTimeout(...args),
    setInterval: (...args) => setInterval(...args),
    clearInterval: (...args) => clearInterval(...args),
    requestIdleCallback: host.idle
      ? (callback, options) => host.idle(callback, options)
      : undefined,
    cancelIdleCallback: host.cancelIdle
      ? (id) => host.cancelIdle(id)
      : undefined,
    TextEncoder: host.TextEncoder ?? globalThis.TextEncoder,
    crypto: host.crypto,
    navigator: host.device ?? { userAgent: "Canvas runtime" },
    isSecureContext: !!host.secureContext,
  });
  Object.defineProperties(global, {
    innerWidth: { get: () => host.size().width },
    innerHeight: { get: () => host.size().height },
    devicePixelRatio: { get: () => host.size().dpr ?? 1 },
  });
  const systemDialogs = dialogs(tree);
  Object.assign(global, {
    TextEncoder: host.TextEncoder ?? Utf8Encoder,
    TextDecoder: host.TextDecoder ?? Utf8Decoder,
    URL: host.URL ?? ResourceURL,
    URLSearchParams: host.URLSearchParams ?? QueryParams,
    atob: host.atob ?? b64decode,
    btoa: host.btoa ?? b64encode,
    structuredClone: host.structuredClone,
  });
  global.confirm = systemDialogs.confirm;
  global.alert = systemDialogs.alert;
  global.AudioContext = host.AudioContext;
  global.performance = { now: () => host.now?.() ?? Date.now() };
  global.crypto = host.crypto;
  global.queueMicrotask = (callback) => Promise.resolve().then(callback);
  global.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.targets = new Map();
      tree.resizeObservers.add(this);
    }
    observe(target) {
      this.targets.set(target, null);
      tree.invalidate();
    }
    disconnect() {
      this.targets.clear();
    }
    unobserve(target) {
      this.targets.delete(target);
    }
  };
  global.matchMedia = (query) => ({
    matches: styles.active([query]),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  });
  global.MutationObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.records = [];
      tree.observers.add(this);
    }
    observe(target, options) {
      this.target = target;
      this.options = options;
    }
    disconnect() {
      this.target = null;
      this.records = [];
    }
    takeRecords() {
      const r = this.records;
      this.records = [];
      return r;
    }
  };
  class ImageResource {
    constructor() {
      this.onload = null;
      this.onerror = null;
      this.width = 0;
      this.height = 0;
    }
    set src(src) {
      this._src = String(src??'');const request=this._request=(this._request??0)+1;
      if(!this._src.trim()){this.image=null;this.width=this.height=0;return;}
      host
        .image(this._src)
        .then((image) => {
          if(request!==this._request)return;
          this.image = image;
          this.width = image.width;
          this.height = image.height;
          this.onload?.();
        })
        .catch((error) => {if(request===this._request)this.onerror?.(error);});
    }
    get src() {
      return this._src;
    }
    get naturalWidth() {
      return this.width;
    }
    get naturalHeight() {
      return this.height;
    }
    get complete() {
      return !!this.image;
    }
  }
  class AudioResource {
    constructor(src) {
      this.resource = host.audio?.();
      if (src) this.src = src;
    }
    set src(v) {
      this._src = v;
      if (this.resource) this.resource.src = host.mediaPath?.(v) ?? v;
    }
    get src() {
      return this._src;
    }
    set preload(v) {
      if (this.resource) this.resource.preload = v;
    }
    get preload() {
      return this.resource?.preload ?? "none";
    }
    get readyState() {
      return this.resource?.readyState ?? 0;
    }
    get paused() {
      return this.resource?.paused ?? true;
    }
    get ended() {
      return this.resource?.ended ?? false;
    }
    get error() {
      return this.resource?.error ?? null;
    }
    get duration() {
      return this.resource?.duration ?? NaN;
    }
    set muted(v) {
      if (this.resource) this.resource.muted = v;
    }
    get muted() {
      return this.resource?.muted ?? false;
    }
    canPlayType(...args) {
      return this.resource?.canPlayType?.(...args) ?? "probably";
    }
    play() {
      return this.resource?.play?.() ?? Promise.resolve();
    }
    pause() {
      this.resource?.pause?.();
    }
    load() {
      this.resource?.load?.();
    }
    addEventListener(...args) {
      this.resource?.addEventListener?.(...args);
    }
    removeEventListener(...args) {
      this.resource?.removeEventListener?.(...args);
    }
    set volume(v) {
      if (this.resource) this.resource.volume = v;
    }
    get volume() {
      return this.resource?.volume ?? 1;
    }
    set loop(v) {
      if (this.resource) this.resource.loop = v;
    }
    get loop() {
      return this.resource?.loop ?? false;
    }
    set currentTime(v) {
      if (this.resource) this.resource.currentTime = v;
    }
    get currentTime() {
      return this.resource?.currentTime ?? 0;
    }
  }

  const env = {
    ui: tree,
    global,
    device: global.navigator,
    storage,
    styleOf: (node, pseudo) =>
      styles.of(node, pseudo?.replace(/^::?/, "") ?? ""),
    Image: ImageResource,
    Audio: AudioResource,
    Event: UiEvent,
    location: {
      href: "app://azhu",
      origin: "app://azhu",
      search: settings.baseline ? "?baseline=1" : "",
      reload: () => host.reload?.(),
    },
    baseline: !!settings.baseline,
  };
  Object.assign(global, host.globals ?? {});
  host.onVisibility = (hidden) => {
    tree.hidden = hidden;
    tree.visibilityState = hidden ? "hidden" : "visible";
    tree.fire(new UiEvent("visibilitychange"));
  };
  global.location = env.location;
  global.document = tree;
  global.localStorage = storage;
  global.getComputedStyle = env.styleOf;
  global.ui = tree;
  global.storage = storage;
  global.styleOf = env.styleOf;
  tree.defaultView = global;
  const executed = new Set();
  function execute(key) {
    if (executed.has(key)) return;
    if (!modules[key]) throw Error("Missing compiled module: " + key);
    executed.add(key);
    tree.currentScript = tree.createNode("script");
    tree.currentScript.src = key;
    try {
      modules[key].call(global, env);
    } catch (e) {
      tree.report(new Error(key + ": " + e.stack));
      throw e;
    }
  }
  tree.load(html);
  const loaded = await Promise.allSettled(
    (settings.preloadImages === false ? [] : assetFiles)
      .filter((f) => /\.(webp|png|jpe?g|svg)$/.test(f))
      .map((f) => host.image("full/media/" + f)),
  );
  if (loaded.some((r) => r.status === "rejected"))
    throw Error("Some local image assets failed to load");
  styles.fontAliases = (await host.fonts?.(styles.fonts)) ?? {};
  if(Object.keys(styles.fontAliases).length){tree.styleRevision++;tree.invalidate();}
  for (const key of initial) execute(key);
  tree.readyState = "interactive";
  tree.fire(new UiEvent("DOMContentLoaded"));
  for (const { key, node } of pendingScripts) {
    execute(key);
    node?.fire(new UiEvent("load"));
  }
  tree.readyState = "complete";
  tree.fire(new UiEvent("load"));
  if(settings.immediateReady)startupDone();
  await ready;
  for (let i = 0; i < 50; i++) await Promise.resolve();
  booting = false;
  engine = {
    tree,
    styles,
    layout,
    painter,
    frames,
    motion: animationEvents,
    global,
    env,
    draw: () => painter.draw(),
    dispose() {
      physics?.stop();
      animationEvents.dispose();
      frames.dispose();
    },
    async settleAssets() {
      for (let i = 0; i < 5; i++) {
        painter.draw();
        if (!pendingImages.size) return;
        await Promise.allSettled([...pendingImages.values()]);
      }
      painter.draw();
    },
    execute,
  };
  let gesture;
  const scrollLimit = (target,horizontal) => horizontal ? target.scrollWidth-target.clientWidth : target.scrollHeight-target.clientHeight;
  const physics = settings.kineticScroll ? createScrollPhysics(frames, scrollLimit) : null;
  const slop = settings.touchScrollSlop ?? host.touchScrollSlop ?? (physics ? 6 : 15);
  const scrollAt = (target,axis='y') => {
    const prop=axis==='x'?'overflowX':'overflowY';
    while (target) {
      if (['auto','scroll'].includes(target.computed?.[prop]) && scrollLimit(target,axis==='x')>1) return target;
      if (settings.scrollBoundary && target.nodeType===1 && target.className.split(/\s+/).includes(settings.scrollBoundary)) break;
      target=target.parent;
    }
    return null;
  };
  const pointer = (target, type, e) => {
    if (
      target?.name === "input" &&
      target.type === "range" &&
      ["pointerdown", "pointermove"].includes(type)
    ) {
      const rect = target.rect(),
        min = Number(target.attribs.min ?? 0),
        max = Number(target.attribs.max ?? 100),
        step = Number(target.attribs.step) || 1;
      target.value = String(
        Math.max(
          min,
          Math.min(
            max,
            Math.round(
              (min + ((max - min) * (e.x - rect.x)) / rect.width) / step,
            ) * step,
          ),
        ),
      );
      target.fire(new UiEvent("input"));
      if (type === "pointerdown") target.setPointerCapture(1);
    }
    if (
      target?.name === "input" &&
      target.type === "range" &&
      type === "pointerup"
    )
      target.fire(new UiEvent("change"));
    const eventMarker = 0;
    const event = new UiEvent(type, {
      ...e,
      clientX: e.x,
      clientY: e.y,
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      buttons: ['pointerup','pointercancel'].includes(type) ? 0 : 1,
      isTrusted: true,
    });
    target?.fire(event);
    return event;
  };
  const pressed = target => {
    const next=new Set();for(let n=target;n;n=n.parent)next.add(n);
    if([...next].every(n=>tree.pressed?.has(n))&&next.size===(tree.pressed?.size??0))return;
    styles.press(next);
  };
  const priorVisibility=host.onVisibility;
  host.onVisibility=hidden=>{
    if(hidden) physics?.stop();
    priorVisibility?.(hidden);
    animationEvents.visibility(hidden);
    frames.visibility(hidden);
  };
  const controls = {
    start(e) {
      const interrupted = physics?.stop();
      frames.input();
      const focusBefore=isFocusVisible(tree.activeElement),modalityChanged=tree.focusVisible!==false;
      tree.focusVisible = false;
      if(modalityChanged)host.focusChanged(tree.activeElement,tree.activeElement,focusBefore,isFocusVisible(tree.activeElement),true);
      const target = painter.hit(e.x, e.y);
      pressed(target);
      gesture = { target, start: e, last: e, at: frames.now(), moved: !!interrupted?.contains(target) };
      gesture.prevented = pointer(target, "pointerdown", e).defaultPrevented;
      const focusTarget=target?.closest('button,[tabindex]');
      if(!gesture.prevented&&focusTarget?.isConnected&&!focusTarget.disabled)focusTarget.focus();
    },
    move(e) {
      if (!gesture) return;
      const g=gesture;
      if (!g.pan) frames.input();
      const event=g.pan?null:pointer(tree.pointerCapture??g.target,'pointermove',e);
      const dx=g.start.x-e.x,dy=g.start.y-e.y;
      const axis=g.pan?.axis??(Math.abs(dx)>Math.abs(dy)?'x':'y');
      const horizontal=axis==='x', distance=horizontal?dx:dy;
      if(physics ? Math.abs(distance)>slop : Math.hypot(dx,dy)>6)g.moved=true;
      if(!g.prevented&&!event?.defaultPrevented&&!tree.pointerCapture){
        const key=horizontal?'scrollLeft':'scrollTop';
        const target=g.pan?.target??scrollAt(g.target,axis);
        let delta=horizontal?g.last.x-e.x:g.last.y-e.y;
        if(target&&!g.pan&&Math.abs(distance)>slop){
          pointer(g.target,'pointercancel',e);
          pressed(null);
          g.pan={target,axis};
          if(physics)g.pan.samples=[{at:g.at,position:target[key]}];
          delta=Math.sign(distance)*(Math.abs(distance)-slop);
        }
        if(g.pan && delta){
          const before=target[key];
          const next=Math.max(0,Math.min(scrollLimit(target,horizontal),before+delta));
          if(next!==before){frames.input();target[key]=next;}
          physics?.record(g.pan,before,frames.now());
        }
      }
      g.last=e;
    },
    end(e) {
      if (!gesture) return;
      const g=gesture;
      if(physics&&!g.prevented&&!tree.pointerCapture&&(e.x!==g.last.x||e.y!==g.last.y) &&
        (g.pan||Math.max(Math.abs(e.x-g.start.x),Math.abs(e.y-g.start.y))>slop))controls.move(e);
      if(!g.pan)frames.input();
      pressed(null);
      const target = tree.pointerCapture ?? g.target;
      if(!g.pan)pointer(target, "pointerup", e);
      if (!g.pan && !g.moved && target && !target.closest(":disabled")) {
        const accepted = target.fire(
          new UiEvent("click", { clientX: e.x, clientY: e.y, isTrusted: true }),
        );
        if (accepted) {
          target.closest("button,a")?.defaultAction();
          const summary = target.closest("summary");
          if (summary) {
            const d = summary.closest("details");
            if (d) {
              d.open = !d.open;
              d.fire(new UiEvent("toggle"));
            }
          }
          const label = target.closest("label");
          const directInput = target.closest("input,textarea,select");
          const input =
            directInput ??
            (label?.getAttribute("for")
              ? tree.byId(label.getAttribute("for"))
              : label?.find("input,textarea,select"));
          if (input && !directInput)
            input.fire(
              new UiEvent("click", {
                clientX: e.x,
                clientY: e.y,
                isTrusted: true,
              }),
            );
          if (input && !input.disabled) {
            input.focus();
            if (input.name === "select") systemDialogs.select(input);
            else if (["checkbox", "radio"].includes(input.type)) {
              if (input.type === "radio") {
                for (const radio of tree.findAll('input[type="radio"]'))
                  if (radio.getAttribute("name") === input.getAttribute("name"))
                    radio.checked = radio === input;
              } else input.checked = !input.checked;
              input.fire(new UiEvent("change"));
            } else if (input.type !== "range")
              host.input?.(
                input.value,
                (text) => {
                  input.value = text;
                  input.fire(new UiEvent("input"));
                },
                input,
                () => input.fire(new UiEvent("change")),
              );
          }
        }
      }
      tree.pointerCapture = null;
      gesture = null;
      if (g.pan) physics?.release(g.pan);
      else frames.finishInput();
    },
    cancel(e) {
      physics?.stop();
      pressed(null);
      if (gesture&&!gesture.pan)
        pointer(tree.pointerCapture ?? gesture.target, "pointercancel", e);
      tree.pointerCapture = null;
      gesture = null;
    },
    wheel(e) {
      physics?.stop();
      const target = scrollAt(painter.hit(e.x, e.y));
      if (target) {
        target.scrollTop = Math.max(
          0,
          Math.min(
            target.scrollHeight - target.clientHeight,
            target.scrollTop + e.deltaY,
          ),
        );

      }
    },
    key(e) {
      const focusBefore=isFocusVisible(tree.activeElement),modalityChanged=tree.focusVisible===false;
      tree.focusVisible = true;
      if(modalityChanged)host.focusChanged(tree.activeElement,tree.activeElement,focusBefore,isFocusVisible(tree.activeElement),true);
      tree.invalidate();
      const target = tree.activeElement,
        event = new UiEvent(e.type ?? "keydown", e);
      const focused=target?.isConnected?target:null;
      (focused??tree.body??tree.root).fire(event);
      if(event.defaultPrevented)return true;
      if(event.type!=='keydown'||e.metaKey||e.ctrlKey||e.altKey)return false;
      if(e.key==='Tab')return moveFocus(tree,!!e.shiftKey);
      if(focused?.isConnected && !focused.disabled && !focused.closest('[inert]') &&
          (['button','summary'].includes(focused.name)&&['Enter',' '].includes(e.key) ||
           focused.name==='a'&&e.key==='Enter' ||
           focused.name==='input'&&focused.type==='checkbox'&&e.key===' ')){
        focused.click({isTrusted:true});
        return true;
      }
      return false;
    },
    resize() {
      physics?.stop();
      tree.styleRevision++;
      tree.fire(new UiEvent("resize", { bubbles: false }));
      tree.invalidate();
    },
  };
  if(settings.measureInteractions===true)installInteractionMeter(engine,controls,host);
  host.bind?.(controls);

  if(settings.renderPower!==false)installRenderPower(engine,settings.renderPower);
  installSurfaceBudget(engine,settings.renderProfile);
  installScrollCache(engine,settings.renderProfile);
  if(settings.renderPower!==false&&!settings.renderPower?.scenes?.length)
    installOverlayCache(engine,settings.renderProfile);
  engine.draw();
  return engine;
}
