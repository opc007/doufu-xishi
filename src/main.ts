import "./style.css";
import { dishUrl, loadArt } from "./art";
import { WorkshopAudio } from "./audio";
import { setChildren } from "./dom";
import { MARKUP } from "./markup";
import { buzzDevice } from "./platform";
import { Renderer } from "./render";
import {
  ACHIEVEMENTS,
  DISHES,
  SENSITIVITY,
  dishName,
  dishesFor,
  finalScore,
  mainDish,
  newlyEarned,
  starsFor,
  swipeJumpReady,
  swipeStep,
  type DishId,
} from "./rules";
import { bindPosterHost, shareResult, type ShareRun } from "./share";
import { STUN_TIME, FLY_TIME, Sim, TRACK, type Difficulty, type SimEvent, type TutorialStep } from "./sim";
import { onPersistNotice, store } from "./store";
import { View } from "./view";

type Screen = "load" | "title" | "book" | "settings" | "play" | "pause" | "finale" | "result";

const LESSONS: Record<TutorialStep, string> = {
  move: "左右拖动，接住黄豆",
  dodge: "红色是落刀的地方，躲开它",
  jump: "黄色横刀躲不掉，上滑跳过去",
  counter: "豆香满了，点「糊脸」，再连点屏幕",
};

const LINES = {
  taunt: ["摸什么摸！", "敢挑衅我？", "有种别跑！", "豆腐也敢横？"],
  happy: ["砍到啦！", "嘿嘿，中了", "切得真匀"],
  big: ["这下跑不掉了！"],
  deflate: ["呼……砍空了", "手好酸……"],
  splat: ["哎呀！", "我的脸！", "糊住眼睛了！"],
  recover: ["你给我等着！", "气死我了！", "今晚就吃豆腐！"],
  ult: ["看我一刀两断！"],
  dodge: ["站住别动！", "怎么又没中？", "滑得跟泥鳅似的"],
};

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("missing app");
app.innerHTML = MARKUP;

const stage = must("#stage");
const canvas = must<HTMLCanvasElement>("#game");
const context = canvas.getContext("2d");
if (!context) throw new Error("canvas");
const ctx: CanvasRenderingContext2D = context;
const el = {
  hud: must("#hud"),
  percent: must("#percent"),
  percentCard: must("#percent-card"),
  score: must("#score"),
  mult: must("#mult"),
  bar: must("#bar"),
  trackTofu: must("#track-tofu"),
  fire: must("#fire"),
  speech: must("#speech"),
  banner: must("#banner"),
  lesson: must("#lesson"),
  lessonText: must("#lesson-text"),
  mash: must("#mash"),
  mashCount: must("#mash-count"),
  counter: must<HTMLButtonElement>("#counter"),
  jump: must<HTMLButtonElement>("#jump"),
  toast: must("#toast"),
  loadBar: must("#load-bar"),
  loadText: must("#load-text"),
  loadRetry: must("#load-retry"),
};

const params = new URLSearchParams(location.search);
const fast = params.get("fast") === "1";

const audio = new WorkshopAudio();
const view = new View();
const { art, ready } = loadArt((done, total) => {
  el.loadBar.style.width = `${Math.round((done / total) * 100)}%`;
});
const renderer = new Renderer(ctx, art, view);
const fx = renderer.fx;

let screen: Screen = "load";
let mode: Difficulty = "easy";
let sim: Sim | null = null;
let sensitivity = "normal" as ReturnType<typeof store.sensitivity>;
let lastTs = 0;
let slowSeconds = 0;
let fpsTime = 0;
let fpsFrames = 0;
let bannerTimer = 0;
let speechTimer = 0;
let toastTimer = 0;
let holdStart = 0;
let shownScore = 0;
let finaleT = 0;
let finaleSaid = 0;
let countUp = 0;
let ultBase = 0;
let lastRun: ShareRun | null = null;
const keys = { left: false, right: false };
const pointer = { id: -1, startX: 0, startY: 0, lastX: 0, at: 0, moved: 0, swiped: false };

resize();
window.addEventListener("resize", resize);
bindMenus();
bindPlay();
requestAnimationFrame(frame);
onPersistNotice((message) => toast(message));
bindPosterHost({
  toast,
  show: (dataUrl, hint) => {
    const img = must<HTMLImageElement>("#poster-img");
    img.src = dataUrl;
    must("#poster-hint").textContent = hint;
    must("#poster").classList.remove("hidden");
  },
});

void Promise.all([
  ready,
  store.init(),
  document.fonts && document.fonts.load
    ? document.fonts.load('40px "Ma Shan Zheng"', "豆腐西施").catch(() => undefined)
    : Promise.resolve(),
]).then(
  () => {
    sensitivity = store.sensitivity();
    audio.setMuted(store.muted());
    syncSettings();
    renderTitle();
    setScreen("title");
    const auto = params.get("autostart");
    if (auto === "easy" || auto === "hard") begin(auto);
  },
  () => {
    el.loadText.textContent = "有几张图没准备好，点下面再试一次";
    el.loadRetry.classList.remove("hidden");
  },
);

function bindMenus(): void {
  must("#start-easy").addEventListener("click", () => begin("easy"));
  must("#start-hard").addEventListener("click", () => begin("hard"));
  must("#retry").addEventListener("click", () => begin(mode));
  must("#restart").addEventListener("click", () => begin(mode));
  must("#resume").addEventListener("click", resume);
  must("#quit").addEventListener("click", () => setScreen("title"));
  must("#home").addEventListener("click", () => setScreen("title"));
  must("#open-book").addEventListener("click", () => {
    renderBook();
    setScreen("book");
  });
  must("#open-settings").addEventListener("click", () => setScreen("settings"));
  must("#replay-lesson").addEventListener("click", () => {
    store.setLearned(false);
    begin("easy");
  });
  must("#share").addEventListener("click", () => {
    if (lastRun) void shareResult(lastRun, lastRun.won ? art.kiss : art.fail);
  });
  must("#poster-close").addEventListener("click", () => must("#poster").classList.add("hidden"));
  el.loadRetry.addEventListener("click", () => location.reload());
  for (const button of document.querySelectorAll("[data-close]")) button.addEventListener("click", () => setScreen("title"));
  for (const box of document.querySelectorAll("[data-sens-box]")) {
    box.addEventListener("click", (event) => {
      const next = (event.target as HTMLElement).closest("button")?.dataset.sens;
      if (next !== "slow" && next !== "normal" && next !== "fast") return;
      sensitivity = next;
      store.setSensitivity(next);
      syncSettings();
    });
  }
  for (const button of document.querySelectorAll("[data-mute]")) {
    button.addEventListener("click", () => {
      audio.setMuted(!audio.muted);
      store.setMuted(audio.muted);
      syncSettings();
    });
  }
  stage.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).closest("button") && screen !== "play") void audio.unlock().then(() => audio.tap());
  });
}

function bindPlay(): void {
  must("#pause-btn").addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    if (screen === "play") setScreen("pause");
  });
  must("#lesson-skip").addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    sim?.skipTutorial();
  });
  el.jump.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    press(el.jump);
    if (sim?.stunned) sim.slap();
    else sim?.jump();
  });
  el.counter.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    press(el.counter);
    if (sim?.stunned) sim.slap();
    else tryCounter();
  });

  stage.addEventListener("pointerdown", (event) => {
    if (screen === "finale") {
      finaleT = Math.max(finaleT, 5.2);
      return;
    }
    if (screen !== "play" || !sim) return;
    if (sim.stunned) sim.slap();
    if (pointer.id >= 0) return;
    Object.assign(pointer, {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      at: performance.now(),
      moved: 0,
      swiped: false,
    });
    try {
      stage.setPointerCapture(event.pointerId);
    } catch {
      // The pointer can already be gone when the browser dispatches this late.
    }
  });
  stage.addEventListener("pointermove", (event) => {
    if (screen !== "play" || !sim || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.startX;
    const dy = event.clientY - pointer.startY;
    pointer.moved = Math.max(pointer.moved, Math.hypot(dx, dy));
    if (!pointer.swiped && swipeJumpReady(dx, dy)) {
      pointer.swiped = true;
      sim.jump();
    } else if (!pointer.swiped && swipeJumpReady(dx, -dy)) {
      pointer.swiped = true;
      tryCounter();
    }
    const du = swipeStep(event.clientX - pointer.lastX, view.boardWidth(sim.pos.y), SENSITIVITY[sensitivity] * 1.35);
    pointer.lastX = event.clientX;
    if (Math.abs(dy) < Math.abs(dx) * 1.4 || !pointer.swiped) sim.drag(du);
  });
  const release = (event: PointerEvent) => {
    if (pointer.id !== event.pointerId) return;
    pointer.id = -1;
    if (event.type !== "pointerup" || screen !== "play" || !sim || sim.stunned) return;
    const box = stage.getBoundingClientRect();
    const quick = performance.now() - pointer.at < 260 && pointer.moved < 12;
    if (quick && renderer.hitsXishi(event.clientX - box.left, event.clientY - box.top)) sim.taunt();
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (key === "arrowleft" || key === "a") keys.left = true;
    if (key === "arrowright" || key === "d") keys.right = true;
    if (key === "escape" || key === "p") {
      if (screen === "play") setScreen("pause");
      else if (screen === "pause") resume();
      else if (screen === "book" || screen === "settings") setScreen("title");
      return;
    }
    if (screen !== "play" || !sim) return;
    const act = key === " " || key === "arrowup" || key === "w";
    const hit = key === "arrowdown" || key === "s" || key === "enter" || key === "j";
    if (!act && !hit && key !== "t") return;
    event.preventDefault();
    if (event.repeat) return;
    if (sim.stunned) sim.slap();
    else if (act) sim.jump();
    else if (hit) tryCounter();
    else sim.taunt();
  });
  window.addEventListener("keyup", (event) => {
    const key = event.key.toLowerCase();
    if (key === "arrowleft" || key === "a") keys.left = false;
    if (key === "arrowright" || key === "d") keys.right = false;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && screen === "play") setScreen("pause");
  });
}

function press(button: HTMLElement): void {
  button.classList.remove("hop");
  void button.offsetWidth;
  button.classList.add("hop");
}

function tryCounter(): void {
  if (!sim || sim.counter() || sim.counterT >= 0) return;
  const p = renderer.tofuPoint(sim);
  fx.text("豆香还不够", p.x, p.y - 50 * view.px, "#f0d7b0", 22 * view.px, 0.7);
}

function begin(next: Difficulty): void {
  mode = next;
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  sim = new Sim({ hard: next === "hard", fast, seed, tutorial: !store.learned() && !fast && params.get("tutorial") !== "0" });
  sim.tempo = audio;
  ultBase = store.ultDodges();
  renderer.reset();
  shownScore = 0;
  holdStart = 0.35;
  bannerTimer = 0;
  speechTimer = 0;
  pointer.id = -1;
  el.banner.classList.remove("show");
  el.speech.classList.remove("show");
  el.fire.innerHTML = "<i></i>".repeat(sim.fireThreshold);
  audio.setRush(false);
  audio.setTense(false);
  setScreen("play");
  if (!sim.tutorial) showBanner(sim.phases[0].name);
  if (params.get("finale") === "1") startFinale();
}

function resume(): void {
  holdStart = 0.7;
  showBanner("接着来");
  setScreen("play");
}

function setScreen(next: Screen): void {
  screen = next;
  stage.dataset.screen = next;
  for (const id of ["load", "title", "book", "settings", "pause", "result"]) {
    must(`#${id}`).classList.toggle("show", id === next);
  }
  el.hud.classList.toggle("hidden", next !== "play" && next !== "pause");
  keys.left = false;
  keys.right = false;
  if (next === "title") {
    sim = null;
    renderTitle();
  }
  if (next === "play") {
    void audio.unlock().then(() => {
      if (screen === "play") audio.startMusic();
    });
  } else {
    audio.stopMusic();
  }
}

function frame(ts: number): void {
  const dt = Math.min(0.04, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  watchFps(dt);

  if (screen === "play" && sim) {
    if (holdStart > 0) holdStart -= dt;
    else if (fx.freeze > 0) fx.freeze -= dt;
    else sim.step(dt, (keys.right ? 1 : 0) - (keys.left ? 1 : 0));
    for (const event of sim.events.splice(0)) handle(event, sim);
    if (screen === "play") syncHud(sim, dt);
  }
  if (screen === "finale") updateFinale(dt);
  if (screen === "result") updateResult(dt);
  if (toastTimer > 0 && (toastTimer -= dt) <= 0) el.toast.classList.remove("show");
  if (screen !== "pause") renderer.update(dt, screen === "play" ? sim : null);
  draw();
  requestAnimationFrame(frame);
}

function draw(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, view.w, view.h);
  if ((screen === "play" || screen === "pause") && sim) renderer.drawRun(sim);
  else if (screen === "finale" && sim) renderer.drawFinale(finaleT, sim);
  else renderer.drawTitle();
}

function watchFps(dt: number): void {
  fpsTime += dt;
  fpsFrames += 1;
  if (fpsTime < 1) return;
  slowSeconds = fpsFrames < 42 ? slowSeconds + 1 : 0;
  if (slowSeconds >= 2) fx.low = true;
  fpsTime = 0;
  fpsFrames = 0;
}

function handle(event: SimEvent, run: Sim): void {
  const px = view.px;
  const tofu = renderer.tofuPoint(run);
  const above = (text: string, color: string, size: number, dy = 46) => fx.text(text, tofu.x, tofu.y - dy * px, color, size * px);
  const plus = (points: number) => (points > 0 ? ` +${points}` : "");

  switch (event.t) {
    case "phase":
      audio.phaseBell();
      showBanner(event.name);
      break;
    case "rush":
      audio.setRush(true);
      audio.phaseBell();
      showBanner("冲到她面前！");
      break;
    case "warn":
      if (event.kind === "ult") {
        audio.ultWarn();
        say(pick(LINES.ult));
        showBanner("大招！跳！");
      } else if (event.style === "sweep") {
        if (event.first) {
          audio.comboWarn();
          showBanner("横扫，跳！");
        }
      } else if (event.first) {
        audio.warn(run.hard);
        if (event.style === "cross") showBanner("交叉刀");
        if (event.style === "storm") showBanner("乱刀，看空当");
        if (event.style === "mince") showBanner("剁剁剁，找空当");
        if (event.style === "chase") showBanner("追着你砍");
      }
      break;
    case "lock":
      audio.lock();
      break;
    case "strike":
      audio.blade(event.index, event.of, event.lands, event.style === "sweep" ? (event.index % 2 ? -0.5 : 0.5) : lineX(event.line, 0.4), event.kind === "ult");
      if (event.of > 2 && event.index === event.of - 1) fx.flashOut(0.2, "206, 230, 255");
      break;
    case "board": {
      const { to } = view.ends(event.line);
      const hit = event.kind === "normal" ? view.project(lineX(event.line, run.pos.y), run.pos.y) : to;
      fx.scar(event.line, event.kind === "ult");
      fx.burst("glow", hit.x, hit.y, event.of > 2 ? 5 : 11, { speed: 260 * px, size: 3.2 * px, color: "255, 196, 110", gravity: 420 });
      fx.punch(event.kind === "ult" ? 1.6 : 0.55 + (event.index / Math.max(1, event.of)) * 0.4);
      if (event.kind === "ult") {
        audio.ultHit();
        fx.flashOut(0.4, "255, 150, 70");
      } else {
        audio.chopBoard(event.kind === "combo");
      }
      break;
    }
    case "cut": {
      const pivot = event.chip.reduce((sum, p) => ({ x: sum.x + p.x / event.chip.length, y: sum.y + p.y / event.chip.length }), { x: 0, y: 0 });
      const c = view.project(pivot.x, pivot.y);
      const unit = view.unit(run.pos.y);
      fx.chip(
        event.chip.map((p) => {
          const q = view.project(p.x, p.y);
          return { x: q.x - c.x, y: q.y - c.y };
        }),
        28 * unit,
        c.x,
        c.y - 26 * unit,
        pivot.x >= run.pos.x ? 1 : -1,
      );
      fx.burst("crumb", tofu.x, tofu.y - 14 * px, 18, { speed: 280 * px, up: 120 * px, gravity: 760, size: 4.2 * px, color: "255, 248, 232", maxLife: 0.7 });
      fx.text(`-${event.lost.toFixed(0)}%`, tofu.x, tofu.y - 54 * px, "#ff8f6b", 34 * px);
      fx.punch(1.5, event.kind === "ult" ? 0.12 : 0.085);
      fx.flashOut(0.42, "255, 96, 64");
      fx.zoomTo(tofu, 0.06);
      audio.duck();
      renderer.press(-0.34);
      renderer.hurt = 0.9;
      audio.cut(Math.min(1, event.lost / 30));
      buzz(35);
      break;
    }
    case "graze":
      audio.graze(event.streak + 1);
      above(event.streak > 1 ? `擦刀 ×${event.streak}${plus(event.points)}` : `擦刀！${plus(event.points)}`, "#ffe58a", 27);
      fx.ring(tofu.x, tofu.y, 74 * px, "255, 226, 140", 4);
      fx.burst("star", tofu.x, tofu.y - 16 * px, 7, { speed: 210 * px, size: 5 * px, color: "255, 222, 120" });
      fx.zoomTo(tofu, 0.05);
      buzz(12);
      break;
    case "dodge":
      if (event.streak % 5 === 0) {
        above(`连躲 ${event.streak}${plus(event.points)}`, "#ffe9c4", 24);
        say(pick(LINES.dodge));
      } else if (event.points > 0) above(`+${event.points}`, "#f7e0b5", 18);
      break;
    case "jumped":
      audio.setTense(false);
      audio.perfectJump();
      above(event.kind === "ult" ? `躲过大招！${plus(event.points)}` : `好跳！${plus(event.points)}`, "#ffe58a", event.kind === "ult" ? 34 : 27, 60);
      fx.ring(tofu.x, tofu.y, 110 * px, "255, 220, 130", 6);
      fx.burst("glow", tofu.x, tofu.y, 14, { speed: 240 * px, size: 4 * px, color: "255, 226, 150" });
      renderer.smile = 0.8;
      buzz(18);
      break;
    case "collect":
      collectFx(event, tofu);
      break;
    case "shieldBreak":
      audio.shieldBreak();
      above("碗挡住了！", "#bfe0ff", 28);
      fx.burst("shard", tofu.x, tofu.y - 34 * px, 15, { speed: 300 * px, up: 160 * px, gravity: 900, size: 7 * px, color: "240, 247, 255", maxLife: 0.8 });
      fx.punch(1, 0.06);
      buzz(25);
      break;
    case "pinWarn":
      audio.pinRoll();
      showBanner("擀面杖，跳！");
      break;
    case "pinHit":
      audio.pinHit();
      above("压扁了", "#ff9e7d", 28);
      fx.punch(1.1, 0.06);
      renderer.press(-0.62);
      renderer.hurt = 0.9;
      buzz(30);
      break;
    case "jump":
      audio.jump();
      renderer.press(0.34);
      fx.burst("glow", tofu.x, tofu.y, 8, { speed: 120 * px, size: 3 * px, color: "255, 236, 200" });
      break;
    case "jumpDenied":
      above("还没蓄好", "#f0d7b0", 20);
      break;
    case "land":
      audio.land();
      renderer.press(-0.3);
      fx.ring(tofu.x, tofu.y + 4 * px, 46 * px, "255, 236, 200", 3);
      break;
    case "happy":
      audio.setTense(false);
      audio.laugh(event.big);
      say(pick(event.big ? LINES.big : LINES.happy));
      break;
    case "deflate":
      audio.setTense(false);
      audio.deflate();
      say(pick(LINES.deflate));
      break;
    case "fire":
      audio.ember(event.level);
      break;
    case "ultReady": {
      audio.blast();
      const p = view.scene(0.5, 0.5);
      fx.ring(p.x, p.y, 230 * px, "255, 150, 60", 9, 0.8);
      fx.punch(0.9);
      showBanner("她火了！");
      break;
    }
    case "aromaFull":
      audio.aromaFull();
      above("豆香满了！", "#ffd76a", 30, 70);
      fx.burst("star", tofu.x, tofu.y - 20 * px, 10, { speed: 220 * px, size: 5 * px, color: "255, 214, 96" });
      buzz(20);
      break;
    case "counter":
      audio.setTense(false);
      audio.leap();
      fx.burst("glow", tofu.x, tofu.y, 16, { speed: 240 * px, size: 4 * px, color: "255, 236, 190" });
      break;
    case "splat": {
      const face = renderer.facePoint("splat");
      audio.splat();
      say(pick(LINES.splat));
      fx.zoomTo(face, 0.16);
      fx.flashOut(0.85);
      fx.punch(2, 0.13);
      fx.burst("crumb", face.x, face.y, 34, { speed: 460 * px, up: 120 * px, gravity: 820, size: 6 * px, color: "255, 250, 238", maxLife: 0.95 });
      fx.burst("star", face.x, face.y, 10, { speed: 360 * px, size: 8 * px, color: "255, 214, 86", maxLife: 0.7 });
      fx.ring(face.x, face.y, 210 * px, "255, 244, 214", 10, 0.9);
      fx.text(`糊脸！+${event.points}`, face.x, Math.max(view.h * 0.2, face.y - 90 * px), "#ffe07a", 46 * px, 1.2);
      buzz(60);
      break;
    }
    case "slap": {
      const face = renderer.facePoint("splat");
      const x = face.x + (Math.random() - 0.5) * 90 * px;
      const y = face.y + (Math.random() - 0.5) * 70 * px;
      audio.slap(event.count);
      renderer.slapFace();
      fx.burst("crumb", x, y, 7, { speed: 300 * px, up: 90 * px, gravity: 820, size: 4.6 * px, color: "255, 250, 238" });
      fx.burst("star", x, y, 2, { speed: 220 * px, size: 7 * px, color: "255, 214, 86" });
      if (event.count % 3 === 1) fx.text(pick(["啪！", "啪啪！", "哎哟"]), x + (Math.random() - 0.5) * 120 * px, y - 40 * px, "#fff0c4", 28 * px, 0.55);
      fx.punch(0.5);
      buzz(10);
      break;
    }
    case "recover":
      say(pick(LINES.recover));
      if (event.slaps > 0) above(`连拍 ${event.slaps} 下`, "#ffe07a", 28);
      break;
    case "taunt": {
      const face = renderer.facePoint();
      audio.taunt();
      say(pick(LINES.taunt));
      fx.text(`挑衅 +${event.points}`, face.x, Math.max(view.h * 0.2, face.y - 70 * px), "#ffb26b", 28 * px);
      renderer.slapFace();
      break;
    }
    case "tutorial":
      if (event.step === null) {
        store.setLearned(true);
        showBanner("开切！");
        toast("点她一下可以挑衅：加分，但她更火大");
      }
      break;
    case "retry":
      above("差一点，再来", "#ffd2a8", 26);
      renderer.press(-0.2);
      break;
    case "over":
      if (event.won) startFinale();
      else finish(false);
      break;
  }
  if (event.t === "cut" || event.t === "graze" || event.t === "jumped" || event.t === "splat") awardAchievements(false);
}

function collectFx(event: Extract<SimEvent, { t: "collect" }>, tofu: { x: number; y: number }): void {
  const px = view.px;
  const p = view.project(event.x, event.y);
  renderer.smile = 0.45;
  if (event.kind === "bean" || event.kind === "gold") {
    const button = el.counter.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    const target = { x: button.left - box.left + button.width / 2, y: button.top - box.top + button.height / 2 };
    fx.fly(art.sprites[event.kind], { x: p.x, y: p.y - 14 * px }, target, (event.kind === "gold" ? 32 : 22) * px);
  }
  if (event.kind === "bean") {
    audio.bean(event.chain);
    fx.burst("glow", p.x, p.y - 8 * px, 3, { speed: 90 * px, size: 2.6 * px, color: "255, 220, 120", maxLife: 0.35 });
    if (event.chain % 5 === 0) fx.text(`${event.chain} 连`, tofu.x, tofu.y - 44 * px, "#ffe7a0", 22 * px, 0.6);
  } else if (event.kind === "gold") {
    audio.gold();
    fx.text(event.air ? `凌空金豆 +${event.points}` : `金豆 +${event.points}`, tofu.x, tofu.y - 54 * px, "#ffd447", 27 * px);
    fx.burst("star", p.x, p.y - 20 * px, 8, { speed: 220 * px, size: 5 * px, color: "255, 212, 71" });
  } else {
    audio.treat();
    const label = event.kind === "oil" ? "香油回血" : event.kind === "scallion" ? "葱花满蓄" : "扣上一只碗";
    const color = event.kind === "oil" ? "#ffd28a" : event.kind === "scallion" ? "#c8f0a0" : "#c4deff";
    fx.text(label, tofu.x, tofu.y - 54 * px, color, 27 * px);
    fx.ring(tofu.x, tofu.y, 80 * px, "255, 236, 190", 4);
  }
}

function lineX(line: { nx: number; ny: number; c: number }, y: number): number {
  return Math.abs(line.nx) < 0.2 ? 0 : -(line.ny * y + line.c) / line.nx;
}

function syncHud(run: Sim, dt: number): void {
  const percent = run.percent;
  text(el.percent, `${percent.toFixed(0)}%`);
  el.percentCard.classList.toggle("danger", percent < 30);
  shownScore += (run.score - shownScore) * Math.min(1, dt * 12);
  text(el.score, Math.round(run.score - shownScore < 1 ? run.score : shownScore).toLocaleString("en-US"));
  const mult = `×${run.multiplier}`;
  if (el.mult.textContent !== mult) {
    text(el.mult, mult);
    el.mult.dataset.level = String(run.multiplier);
    press(el.mult);
  }
  const progress = `${((run.distance / TRACK) * 100).toFixed(1)}%`;
  el.bar.style.width = progress;
  el.trackTofu.style.left = progress;
  Array.from(el.fire.children).forEach((pip, i) => pip.classList.toggle("on", i < run.missStreak || run.ultPending));
  el.fire.classList.toggle("hot", run.ultPending);

  el.jump.style.setProperty("--charge", run.jumpCharge.toFixed(3));
  el.jump.classList.toggle("cooling", run.jumpCharge < 1);
  const jumpNow =
    run.slashes.some((slash) => slash.style === "sweep" && !slash.resolved && slash.telegraph - slash.age < 0.55) ||
    run.pins.some((pin) => !pin.judged && pin.y - run.pos.y < 0.26);
  el.jump.classList.toggle("alert", jumpNow && run.jumpCharge >= 1);
  el.counter.style.setProperty("--charge", run.aroma.toFixed(3));
  el.counter.classList.toggle("ready", run.counterReady);

  el.lesson.classList.toggle("show", run.tutorial !== null);
  if (run.tutorial) text(el.lessonText, LESSONS[run.tutorial]);
  el.mash.classList.toggle("show", run.stunned && run.counterT < FLY_TIME + STUN_TIME - 0.25);
  text(el.mashCount, run.slaps > 0 ? `${run.slaps} 下` : "");

  if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) el.banner.classList.remove("show");
  if (speechTimer > 0) {
    speechTimer -= dt;
    if (speechTimer <= 0) el.speech.classList.remove("show");
    const face = renderer.facePoint();
    el.speech.style.left = `${Math.min(view.w * 0.72, face.x + 40 * view.px)}px`;
    el.speech.style.top = `${Math.max(view.h * 0.155, face.y - 74 * view.px)}px`;
  }
  audio.setMood(run.hard, run.phaseIndex, run.fire);
  audio.setBlades(run.blades);
}

function text(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}

function say(line: string): void {
  el.speech.textContent = line;
  el.speech.classList.add("show");
  speechTimer = 1.3;
}

function showBanner(line: string): void {
  el.banner.textContent = line;
  el.banner.classList.remove("show");
  void el.banner.offsetWidth;
  el.banner.classList.add("show");
  bannerTimer = 1.1;
}

function toast(line: string): void {
  el.toast.textContent = line;
  el.toast.classList.add("show");
  toastTimer = 2.2;
}

function startFinale(): void {
  finaleT = 0;
  finaleSaid = 0;
  fx.clear();
  if (sim) {
    sim.slashes = [];
    sim.pins = [];
  }
  setScreen("finale");
}

function updateFinale(dt: number): void {
  finaleT += dt;
  if (finaleSaid === 0 && finaleT > 0.05) {
    finaleSaid = 1;
    audio.smash();
    audio.splat();
    fx.burst("crumb", view.w * 0.52, view.h * 0.36, 40, { speed: 520 * view.px, up: 140, gravity: 760, size: 7 * view.px, color: "255, 250, 238", maxLife: 1 });
    buzz(60);
  }
  if (finaleSaid === 1 && finaleT > 1.15) {
    finaleSaid = 2;
    audio.rage();
  }
  if (finaleSaid === 2 && finaleT > 2.6) {
    finaleSaid = 3;
    audio.kiss();
  }
  if (finaleT >= 5.2) finish(true);
}

function finish(won: boolean): void {
  if (!sim) return;
  const run = sim;
  const percent = run.percent;
  const score = finalScore(run.score, won, percent, run.hard);
  const stars = starsFor(won, percent);
  const fresh = store.addDishes(dishesFor({ won, percent, hard: run.hard, cuts: run.cuts, counters: run.counters }));
  const earned = awardAchievements(won);
  const record = score > store.bestScore(mode);
  if (record) store.setBestScore(mode, score);
  if (won && percent > store.bestPercent(mode)) store.setBestPercent(mode, percent);
  lastRun = {
    won,
    hard: run.hard,
    percent,
    distance: run.distance,
    score,
    stars,
    bestDodge: run.bestDodge,
    counters: run.counters,
  };

  must("#result").dataset.won = won ? "1" : "0";
  stage.dataset.ending = won ? "win" : "fail";
  must("#grade").textContent = dishName(percent, won);
  must<HTMLImageElement>("#dish").src = dishUrl(mainDish(percent, won));
  must("#stars").dataset.stars = String(stars);
  must("#record").classList.toggle("show", record);
  setChildren(
    must("#facts"),
    [
      [`${percent.toFixed(0)}%`, "剩下"],
      [String(run.beans), "黄豆"],
      [String(run.counters), "糊脸"],
      [String(run.bestDodge), "连躲"],
    ].map(([value, label]) => {
      const item = document.createElement("div");
      const strong = document.createElement("strong");
      const small = document.createElement("small");
      strong.textContent = value;
      small.textContent = label;
      item.appendChild(strong);
      item.appendChild(small);
      return item;
    }),
  );
  const news: string[] = [];
  if (fresh.length > 0) news.push(`新菜入谱：${fresh.map(dishLabel).join("、")}`);
  if (earned.length > 0) news.push(`新成就：${earned.join("、")}`);
  if (!won) news.push(`离她还差 ${Math.max(1, Math.ceil(TRACK - run.distance))} 厘米`);
  must("#fresh").textContent = news.join("\n");
  countUp = 0;
  if (won) audio.win();
  else audio.fail();
  setScreen("result");
}

function updateResult(dt: number): void {
  if (!lastRun) return;
  const before = countUp;
  countUp += dt;
  const t = Math.min(1, countUp / 1.1);
  text(must("#final-score"), Math.round(lastRun.score * (1 - (1 - t) ** 3)).toLocaleString("en-US"));
  for (let i = 0; i < lastRun.stars; i += 1) {
    const at = 0.45 + i * 0.28;
    if (before < at && countUp >= at) audio.star(i);
  }
}

function dishLabel(id: DishId): string {
  return DISHES.find((dish) => dish.id === id)?.name ?? "";
}

function awardAchievements(won: boolean): string[] {
  if (!sim || sim.tutorial) return [];
  const ultDodges = ultBase + sim.ultDodges;
  store.setUltDodges(ultDodges);
  const earned = newlyEarned(
    {
      won,
      percent: sim.percent,
      bestDodge: sim.bestDodge,
      bestGraze: sim.bestGraze,
      ultDodges,
      counters: sim.counters,
      dishCount: store.dishes().length,
    },
    store.achievements(),
  );
  if (earned.length === 0) return [];
  store.addAchievements(earned);
  const names = earned.map((id) => ACHIEVEMENTS.find((item) => item.id === id)?.name ?? "");
  if (!sim.over) toast(`成就 · ${names.join("、")}`);
  return names;
}

function renderTitle(): void {
  for (const key of ["easy", "hard"] as const) {
    const score = store.bestScore(key);
    must(`#best-${key}`).textContent = score > 0 ? `最高 ${score.toLocaleString("en-US")}` : "";
  }
  must("#book-count").textContent = `${store.dishes().length}/${DISHES.length}`;
}

function renderBook(): void {
  const owned = store.dishes();
  setChildren(
    must("#dishes"),
    DISHES.map((dish) => {
      const has = owned.indexOf(dish.id) >= 0;
      const card = document.createElement("div");
      card.className = has ? "dish" : "dish locked";
      const img = document.createElement("img");
      img.src = dishUrl(dish.id);
      img.alt = has ? dish.name : "还没做出来";
      const name = document.createElement("b");
      name.textContent = has ? dish.name : "？？？";
      const hint = document.createElement("small");
      hint.textContent = dish.hint;
      card.appendChild(img);
      card.appendChild(name);
      card.appendChild(hint);
      return card;
    }),
  );
  const done = store.achievements();
  must("#achieve-count").textContent = `${done.length}/${ACHIEVEMENTS.length}`;
  setChildren(
    must("#achieves"),
    ACHIEVEMENTS.map((item) => {
      const row = document.createElement("li");
      row.className = done.indexOf(item.id) >= 0 ? "on" : "";
      const name = document.createElement("b");
      name.textContent = item.name;
      const hint = document.createElement("span");
      hint.textContent = item.hint;
      row.appendChild(name);
      row.appendChild(hint);
      return row;
    }),
  );
}

function syncSettings(): void {
  for (const button of document.querySelectorAll<HTMLElement>("[data-sens]")) {
    button.classList.toggle("on", button.dataset.sens === sensitivity);
  }
  for (const button of document.querySelectorAll<HTMLElement>("[data-mute]")) {
    button.textContent = audio.muted ? "已关" : "已开";
    button.classList.toggle("on", !audio.muted);
  }
}

function resize(): void {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  view.resize(w, h);
  stage.style.fontSize = `${Math.max(9.5, Math.min(24, Math.min(w / 390, h / 760) * 16))}px`;
  renderer.resized();
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function buzz(ms: number): void {
  buzzDevice(ms);
}

function must<T extends HTMLElement = HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(selector);
  return node;
}

if (params.get("debug") === "1") {
  Object.assign(window, { __doufu: { sim: () => sim, screen: () => screen, renderer, audio } });
}
