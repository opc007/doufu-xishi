import { screen as canvas } from "./layer-cache.js";
import { pointerToCanvasUV } from "./pointer-coordinates.js";
import { resolveSafeRegions, safeBox } from "./safe-layout.js";
import { createScene as createFeedScene } from "./scenes/feed.js";
import { sharedSession } from "./game/session.js";

const ready = dy.deferFeedReady();
const W = 720;
const H = 1560;
const view = { dpr: 1, scale: 1, ox: 0, oy: 0 };

function applyCanvasSize() {
  const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
  const nextW = Math.max(1, Math.round(window.innerWidth * nextDpr));
  const nextH = Math.max(1, Math.round(window.innerHeight * nextDpr));
  view.dpr = nextDpr;
  if (canvas.width !== nextW) canvas.width = nextW;
  if (canvas.height !== nextH) canvas.height = nextH;
  view.scale = Math.min(canvas.width / W, canvas.height / H);
  view.ox = (canvas.width - W * view.scale) / 2;
  view.oy = (canvas.height - H * view.scale) / 2;
}

applyCanvasSize();
const ctx = canvas.getContext("2d");
let snapshot = null;
let wanted = "feed";
let active = null;
let activeName = "";
let paused = false;
let readyCalled = false;
let last = performance.now();
let frameId = null;
const loaded = { feed: createFeedScene };

const app = {
  canvas,
  ctx,
  get Wview() {
    return window.innerWidth;
  },
  get Hview() {
    return window.innerHeight;
  },
  get safeTop() {
    const safe = snapshot?.safeArea;
    return safe ? safe.top : window.innerHeight * 0.06;
  },
  invalidate() {
    scheduleFrame();
  },
};

function pointerToDesign(e) {
  const uv = pointerToCanvasUV(e, canvas);
  if (!uv) return null;
  return { x: uv.x * W, y: uv.y * H };
}

function loadDetailModule() {
  return import("./scenes/detail.js");
}

function switchScene(name) {
  wanted = name;
  if (loaded[name]) {
    active?.unmount();
    active = loaded[name]();
    activeName = name;
    active.mount(app);
    return;
  }
  loadDetailModule()
    .then(async (mod) => {
      if (mod.prepareScene) await mod.prepareScene();
      loaded.detail = mod.createScene;
      if (wanted === "detail") switchScene("detail");
    })
    .catch((err) => console.warn("[scene] 详情加载失败", err));
}

function scheduleFrame() {
  if (paused || frameId !== null) return;
  frameId = requestAnimationFrame(frame);
}

function frame(now) {
  frameId = null;
  if (paused) return;
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  active?.update?.(dt);
  active?.render?.();
  if (!readyCalled) {
    readyCalled = true;
    ready();
  }
  scheduleFrame();
}

function handleLifecycle(state) {
  paused = !state.visible;
  if (paused) {
    active?.cancelPress?.();
    return;
  }
  switchScene(state.scene ?? "feed");
  scheduleFrame();
}

["pointerdown", "pointermove", "pointerup", "pointercancel"].forEach((type) => {
  canvas.addEventListener(type, (e) => {
    const point = pointerToDesign(e);
    if (paused || !point || !active) return;
    const action = active.onPointer(type, point, e);
    if (activeName === "feed" && action === "enter-detail") {
      Promise.resolve(dy.enterDetail()).catch((err) => console.warn("[scene] 进入详情失败", err));
    }
    if (type !== "pointermove") scheduleFrame();
  });
});

window.addEventListener("resize", () => {
  applyCanvasSize();
  active?.onLayout?.(true);
});

dy.watchSafeArea((next) => {
  snapshot = next;
  active?.onLayout?.(false);
});
dy.onLifecycleChange(handleLifecycle);
if (new URLSearchParams(location.search).get("debug") === "1") {
  globalThis.__doufu = sharedSession;
}
scheduleFrame();
