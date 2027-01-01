import { dishUrl, loadArt, type Art } from "./art";
import { WorkshopAudio } from "./audio";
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
  type Sensitivity,
} from "./rules";
import { FLY_TIME, STUN_TIME, Sim, TRACK, type Difficulty, type SimEvent, type TutorialStep } from "./sim";
import { store } from "./store";
import { View } from "./view";

type Screen = "load" | "title" | "book" | "settings" | "play" | "pause" | "finale" | "result";

const LESSONS: Record<TutorialStep, string> = {
  move: "左右拖动，接住黄豆",
  dodge: "红色是落刀的地方，躲开它",
  jump: "黄色横刀躲不掉，上滑跳过去",
  counter: "豆香满了，点「糊脸」，再连点屏幕",
};

const FONT = '"Ma Shan Zheng", "STKaiti", "KaiTi", "PingFang SC", "Noto Sans SC", sans-serif';

type Hit = { id: string; x: number; y: number; w: number; h: number };

export type Session = ReturnType<typeof createSession>;

export function createSession() {
  const audio = new WorkshopAudio();
  audio.setMuted(store.muted());
  const view = new View();
  let art: Art | null = null;
  let renderer: Renderer | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let screen: Screen = "load";
  let mode: Difficulty = "easy";
  let sim: Sim | null = null;
  let sensitivity: Sensitivity = store.sensitivity();
  let lastTs = 0;
  let banner = "";
  let bannerTimer = 0;
  let speech = "";
  let speechTimer = 0;
  let toastLine = "";
  let toastTimer = 0;
  let holdStart = 0;
  let shownScore = 0;
  let finaleT = 0;
  let finaleSaid = 0;
  let countUp = 0;
  let ultBase = 0;
  let loadDone = 0;
  let loadTotal = 1;
  let loadFailed = false;
  let hits: Hit[] = [];
  let lastRun: {
    won: boolean;
    hard: boolean;
    percent: number;
    distance: number;
    score: number;
    stars: number;
    bestDodge: number;
    counters: number;
    beans: number;
    grade: string;
    dish: DishId;
    news: string;
    record: boolean;
  } | null = null;
  const pointer = { id: -1, startX: 0, startY: 0, lastX: 0, at: 0, moved: 0, swiped: false, hit: "" };
  const dishes: Partial<Record<DishId, HTMLImageElement>> = {};
  let feedMode = false;
  let onFeedEnter: (() => void) | null = null;

  function topSafe(safeTop = 0) {
    return Math.max(28, safeTop + 18);
  }

  function setScreen(next: Screen) {
    screen = next;
    pointer.id = -1;
    if (next === "title") sim = null;
    if (next === "play") {
      void audio.unlock().then(() => {
        if (screen === "play") audio.startMusic();
      });
    } else {
      audio.stopMusic();
    }
  }

  function begin(next: Difficulty) {
    mode = next;
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    sim = new Sim({ hard: next === "hard", fast: false, seed, tutorial: !store.learned() });
    sim.tempo = audio;
    ultBase = store.ultDodges();
    renderer?.reset();
    shownScore = 0;
    holdStart = 0.35;
    bannerTimer = 0;
    speechTimer = 0;
    pointer.id = -1;
    audio.setRush(false);
    audio.setTense(false);
    setScreen("play");
    if (!sim.tutorial) showBanner(sim.phases[0].name);
  }

  function resume() {
    holdStart = 0.7;
    showBanner("接着来");
    setScreen("play");
  }

  function showBanner(line: string) {
    banner = line;
    bannerTimer = 1.1;
  }
  function say(line: string) {
    speech = line;
    speechTimer = 1.3;
  }
  function toast(line: string) {
    toastLine = line;
    toastTimer = 2.2;
  }
  function pick<T>(items: readonly T[]): T {
    return items[Math.floor(Math.random() * items.length)];
  }
  function tryCounter() {
    if (!sim || sim.counter() || sim.counterT >= 0) return;
    const p = renderer!.tofuPoint(sim);
    renderer!.fx.text("豆香还不够", p.x, p.y - 50 * view.px, "#f0d7b0", 22 * view.px, 0.7);
  }

  function startLoad() {
    loadFailed = false;
    setScreen("load");
    const loaded = loadArt((done, total) => {
      loadDone = done;
      loadTotal = total;
    });
    art = loaded.art;
    loaded.ready.then(
      () => {
        if (!ctx || !art) return;
        renderer = new Renderer(ctx, art, view);
        setScreen("title");
      },
      () => {
        loadFailed = true;
      },
    );
  }

  function attach(nextCanvas: HTMLCanvasElement, nextCtx: CanvasRenderingContext2D) {
    canvas = nextCanvas;
    ctx = nextCtx;
    view.resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height);
    if (!art) startLoad();
    else if (!renderer) renderer = new Renderer(ctx, art, view);
  }

  function resize(w: number, h: number) {
    view.resize(w, h);
    renderer?.resized();
  }

  function pauseIfPlaying() {
    if (screen === "play") setScreen("pause");
    audio.stopMusic();
  }

  function roundRect(x: number, y: number, w: number, h: number, r: number) {
    if (!ctx) return;
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function button(id: string, x: number, y: number, w: number, h: number, fill: string, label: string, sub = "") {
    if (!ctx) return;
    hits.push({ id, x, y, w, h });
    roundRect(x, y, w, h, Math.min(18, h * 0.28));
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.fillStyle = "#fff6e4";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "28px " + FONT;
    ctx.fillText(label, x + w / 2, y + h / 2 + (sub ? -10 : 0));
    if (sub) {
      ctx.font = "16px " + FONT;
      ctx.fillStyle = "#ffe3c0";
      ctx.fillText(sub, x + w / 2, y + h / 2 + 18);
    }
  }

  function drawCover(image: HTMLImageElement | undefined) {
    if (!ctx) return;
    if (!image || !image.width) {
      ctx.fillStyle = "#1a0d07";
      ctx.fillRect(0, 0, view.w, view.h);
      return;
    }
    const scale = Math.max(view.w / image.width, view.h / image.height);
    const dw = image.width * scale;
    const dh = image.height * scale;
    ctx.drawImage(image, (view.w - dw) / 2, (view.h - dh) / 2, dw, dh);
  }

  function drawHud(safeTop: number) {
    if (!ctx || !sim || (screen !== "play" && screen !== "pause")) return;
    const top = topSafe(safeTop);
    ctx.save();
    const percentLabel = sim.percent.toFixed(0) + "%";
    ctx.font = "24px " + FONT;
    const cardW = Math.max(124, 30 + ctx.measureText("豆腐").width + 12 + ctx.measureText(percentLabel).width);
    roundRect(16, top, cardW, 58, 14);
    ctx.fillStyle = sim.percent < 30 ? "rgba(142, 28, 14, 0.86)" : "rgba(28, 12, 6, 0.72)";
    ctx.fill();
    ctx.fillStyle = "#f3d7b0";
    ctx.font = "13px " + FONT;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("豆腐", 30, top + 20);
    ctx.fillStyle = sim.percent < 30 ? "#ff8f6b" : "#fff4dc";
    ctx.font = "24px " + FONT;
    ctx.fillText(percentLabel, 30, top + 46);
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff4dc";
    ctx.font = "30px " + FONT;
    shownScore += (sim.score - shownScore) * 0.2;
    ctx.fillText(Math.round(shownScore).toLocaleString("en-US"), view.w / 2, top + 28);
    ctx.fillStyle = "#ffd27a";
    ctx.font = "16px " + FONT;
    ctx.fillText("×" + sim.multiplier, view.w / 2, top + 50);
    const pause = { id: "pause", x: view.w - 64, y: top, w: 48, h: 48 };
    hits.push(pause);
    ctx.beginPath();
    ctx.arc(pause.x + 24, pause.y + 24, 22, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(28, 12, 6, 0.7)";
    ctx.fill();
    ctx.fillStyle = "#fff4dc";
    ctx.fillRect(pause.x + 16, pause.y + 14, 5, 20);
    ctx.fillRect(pause.x + 27, pause.y + 14, 5, 20);
    const trackY = top + 68;
    roundRect(18, trackY, view.w - 36, 10, 5);
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fill();
    const progress = Math.max(0, Math.min(1, sim.distance / TRACK));
    roundRect(18, trackY, Math.max(8, (view.w - 36) * progress), 10, 5);
    ctx.fillStyle = "#f0c36a";
    ctx.fill();
    if (bannerTimer > 0) {
      ctx.font = "28px " + FONT;
      ctx.fillStyle = "#ffe7b0";
      ctx.fillText(banner, view.w / 2, view.h * 0.28);
    }
    if (speechTimer > 0 && renderer) {
      const face = renderer.facePoint();
      ctx.font = "18px " + FONT;
      const tw = ctx.measureText(speech).width + 24;
      const sx = Math.min(view.w - tw - 12, Math.max(12, face.x + 28));
      const sy = Math.max(top + 90, face.y - 78);
      roundRect(sx, sy, tw, 34, 12);
      ctx.fillStyle = "rgba(255, 246, 230, 0.92)";
      ctx.fill();
      ctx.fillStyle = "#4a2414";
      ctx.fillText(speech, sx + tw / 2, sy + 23);
    }
    if (sim.tutorial && screen === "play" && renderer) {
      const tofu = renderer.tofuPoint(sim);
      const boxH = 64;
      let boxY = Math.max(top + 86, view.h * 0.34);
      if (tofu.y - 36 < boxY + boxH && tofu.y + 36 > boxY) boxY = Math.max(top + 86, tofu.y - boxH - 28);
      roundRect(24, boxY, view.w - 48, boxH, 16);
      ctx.fillStyle = "rgba(255, 246, 226, 0.96)";
      ctx.fill();
      ctx.fillStyle = "#2a120a";
      ctx.font = "18px " + FONT;
      ctx.fillText(LESSONS[sim.tutorial], view.w / 2, boxY + 28);
      hits.push({ id: "skip", x: view.w / 2 - 48, y: boxY + 34, w: 96, h: 26 });
      ctx.fillStyle = "#8a4a22";
      ctx.font = "15px " + FONT;
      ctx.fillText("跳过教学", view.w / 2, boxY + 52);
    }
    if (sim.stunned && sim.counterT < FLY_TIME + STUN_TIME - 0.25) {
      ctx.fillStyle = "#ffe07a";
      ctx.font = "34px " + FONT;
      ctx.fillText("连点！", view.w / 2, view.h * 0.55);
    }
    const jump = { id: "jump", x: view.w - 108, y: view.h - 132, w: 88, h: 88 };
    const counter = { id: "counter", x: 20, y: view.h - 132, w: 88, h: 88 };
    hits.push(jump, counter);
    drawRoundButton(jump, "跳", sim.jumpCharge, "#c45a28");
    drawRoundButton(counter, "糊脸", sim.aroma, sim.counterReady ? "#d4a017" : "#8a3a22");
    ctx.restore();
  }

  function drawRoundButton(box: Hit, label: string, charge: number, color: string) {
    if (!ctx) return;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, box.w / 2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(20, 8, 4, 0.55)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, box.w / 2 - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, charge)));
    ctx.strokeStyle = "#ffe08a";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, box.w / 2 - 12, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = "#fff6e4";
    ctx.font = "24px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, cx, cy);
  }

  function drawMenus(safeTop: number) {
    if (!ctx) return;
    hits = hits.filter((h) => h.id === "pause" || h.id === "jump" || h.id === "counter" || h.id === "skip");
    const top = topSafe(safeTop);
    if (screen === "load") {
      ctx.fillStyle = "#1a0d07";
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.fillStyle = "#ffeec6";
      ctx.font = "56px " + FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("豆腐西施", view.w / 2, view.h * 0.42);
      ctx.fillStyle = "#e6c79a";
      ctx.font = "18px " + FONT;
      ctx.fillText(loadFailed ? "有几张图没加载下来" : "正在磨豆子", view.w / 2, view.h * 0.52);
      if (loadFailed) button("retry-load", view.w / 2 - 70, view.h * 0.62, 140, 48, "#8a3a22", "再试一次");
      return;
    }
    if (screen === "title") {
      drawCover(art?.title || art?.play);
      ctx.fillStyle = "rgba(16,6,2,0.45)";
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.fillStyle = "#ffeec6";
      ctx.font = "64px " + FONT;
      ctx.textAlign = "center";
      ctx.fillText("豆腐西施", view.w / 2, Math.max(top + 48, view.h * 0.16));
      ctx.font = "18px " + FONT;
      ctx.fillStyle = "#ffe9c8";
      ctx.fillText("接黄豆，躲菜刀，攒满豆香糊她一脸", view.w / 2, Math.max(top + 96, view.h * 0.16) + 40);
      if (feedMode) {
        button("enter-detail", view.w / 2 - 130, view.h * 0.72, 260, 88, "#c44528", "上案板躲刀", "点一下进入完整一局");
        return;
      }
      const gap = 12;
      const bw = (Math.min(view.w - 40, 340) - gap) / 2;
      const left = (view.w - bw * 2 - gap) / 2;
      const by = view.h - 220;
      button("easy", left, by, bw, 86, "#c44528", "简单", "一把刀");
      button("hard", left + bw + gap, by, bw, 86, "#2a3558", "难", "两把刀");
      button("book", left, by + 100, bw, 52, "rgba(40,18,10,0.78)", "菜谱");
      button("settings", left + bw + gap, by + 100, bw, 52, "rgba(40,18,10,0.78)", "设置");
      return;
    }
    if (screen === "pause") {
      ctx.fillStyle = "rgba(10, 4, 2, 0.55)";
      ctx.fillRect(0, 0, view.w, view.h);
      const pw = Math.min(320, view.w - 36);
      const ph = 340;
      const px = (view.w - pw) / 2;
      const py = (view.h - ph) / 2;
      roundRect(px, py, pw, ph, 22);
      ctx.fillStyle = "#3a1d12";
      ctx.fill();
      ctx.fillStyle = "#ffeec6";
      ctx.font = "36px " + FONT;
      ctx.textAlign = "center";
      ctx.fillText("先停一下", view.w / 2, py + 48);
      button("resume", px + 24, py + 78, pw - 48, 64, "#c44528", "继续");
      button("restart", px + 24, py + 158, (pw - 60) / 2, 52, "rgba(20,8,4,0.7)", "重来");
      button("quit", px + 36 + (pw - 60) / 2, py + 158, (pw - 60) / 2, 52, "rgba(20,8,4,0.7)", "回标题");
      const sens = sensitivity === "slow" ? "慢" : sensitivity === "fast" ? "快" : "标准";
      button("sens", px + 24, py + 230, (pw - 60) / 2, 40, "rgba(20,8,4,0.55)", "速度 " + sens);
      button("mute", px + 36 + (pw - 60) / 2, py + 230, (pw - 60) / 2, 40, "rgba(20,8,4,0.55)", audio.muted ? "声音 关" : "声音 开");
      return;
    }
    if (screen === "settings") {
      drawCover(art?.title || art?.play);
      ctx.fillStyle = "rgba(10,4,2,0.55)";
      ctx.fillRect(0, 0, view.w, view.h);
      button("sens-slow", 40, view.h * 0.32, 90, 48, sensitivity === "slow" ? "#c44528" : "rgba(20,8,4,0.7)", "慢");
      button("sens-normal", 150, view.h * 0.32, 90, 48, sensitivity === "normal" ? "#c44528" : "rgba(20,8,4,0.7)", "标准");
      button("sens-fast", 260, view.h * 0.32, 90, 48, sensitivity === "fast" ? "#c44528" : "rgba(20,8,4,0.7)", "快");
      button("mute", 40, view.h * 0.42, view.w - 80, 48, "rgba(20,8,4,0.7)", audio.muted ? "声音 已关" : "声音 已开");
      button("lesson", 40, view.h * 0.52, view.w - 80, 48, "rgba(20,8,4,0.7)", "再学一遍");
      button("close", 40, view.h * 0.64, view.w - 80, 52, "#c44528", "返回");
      return;
    }
    if (screen === "book") {
      drawCover(art?.title || art?.play);
      ctx.fillStyle = "rgba(10,4,2,0.62)";
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.fillStyle = "#ffeec6";
      ctx.font = "36px " + FONT;
      ctx.textAlign = "center";
      ctx.fillText("菜谱", view.w / 2, top + 28);
      const owned = store.dishes();
      DISHES.forEach((dish, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cw = (view.w - 48) / 2;
        const x = 16 + col * (cw + 16);
        const y = top + 56 + row * 92;
        roundRect(x, y, cw, 80, 14);
        ctx!.fillStyle = "rgba(40,18,10,0.82)";
        ctx!.fill();
        ctx!.fillStyle = "#fff4dc";
        ctx!.font = "18px " + FONT;
        ctx!.textAlign = "left";
        ctx!.fillText(owned.includes(dish.id) ? dish.name : "？？？", x + 16, y + 36);
      });
      button("close", view.w / 2 - 70, view.h - 78, 140, 48, "#c44528", "返回");
      return;
    }
    if (screen === "result" && lastRun) {
      drawCover(lastRun.won ? art?.kiss : art?.fail);
      ctx.fillStyle = "rgba(12, 5, 2, 0.48)";
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffeec6";
      ctx.font = "40px " + FONT;
      ctx.fillText(lastRun.grade, view.w / 2, top + 48);
      ctx.font = "28px " + FONT;
      ctx.fillStyle = "#ffd76a";
      ctx.fillText("★".repeat(lastRun.stars) + "☆".repeat(3 - lastRun.stars), view.w / 2, top + 110);
      ctx.fillStyle = "#fff6e4";
      ctx.font = "42px " + FONT;
      ctx.fillText(Math.round(lastRun.score).toLocaleString("en-US"), view.w / 2, top + 168);
      ctx.font = "18px " + FONT;
      ctx.fillStyle = "#ffe9c8";
      ctx.fillText(lastRun.percent.toFixed(0) + "% 剩下", view.w / 2, top + 210);
      button("retry", view.w / 2 - 120, view.h - 168, 240, 64, "#c44528", "再来一局");
      button("home", view.w / 2 - 70, view.h - 88, 140, 48, "rgba(40,18,10,0.8)", "回标题");
    }
  }

  function handle(event: SimEvent, run: Sim) {
    if (!renderer) return;
    const px = view.px;
    const tofu = renderer.tofuPoint(run);
    const above = (text: string, color: string, size: number, dy = 46) => renderer!.fx.text(text, tofu.x, tofu.y - dy * px, color, size * px);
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
          say("看我一刀两断！");
          showBanner("大招！跳！");
        } else if (event.style === "sweep") {
          if (event.first) {
            audio.comboWarn();
            showBanner("横扫，跳！");
          }
        } else if (event.first) {
          audio.warn(run.hard);
        }
        break;
      case "lock":
        audio.lock();
        break;
      case "strike":
        audio.blade(event.index, event.of, event.lands, 0, event.kind === "ult");
        break;
      case "board":
        if (event.kind === "ult") audio.ultHit();
        else audio.chopBoard(event.kind === "combo");
        break;
      case "cut":
        audio.duck();
        audio.cut(Math.min(1, event.lost / 30));
        break;
      case "graze":
        audio.graze(event.streak + 1);
        above("擦刀！", "#ffe58a", 27);
        break;
      case "jumped":
        audio.setTense(false);
        audio.perfectJump();
        break;
      case "collect":
        if (event.kind === "bean") audio.bean(event.chain);
        else if (event.kind === "gold") audio.gold();
        else audio.treat();
        break;
      case "shieldBreak":
        audio.shieldBreak();
        break;
      case "pinWarn":
        audio.pinRoll();
        showBanner("擀面杖，跳！");
        break;
      case "pinHit":
        audio.pinHit();
        break;
      case "jump":
        audio.jump();
        break;
      case "land":
        audio.land();
        break;
      case "happy":
        audio.laugh(event.big);
        break;
      case "deflate":
        audio.deflate();
        break;
      case "fire":
        audio.ember(event.level);
        break;
      case "ultReady":
        audio.blast();
        break;
      case "aromaFull":
        audio.aromaFull();
        break;
      case "counter":
        audio.leap();
        break;
      case "splat":
        audio.splat();
        break;
      case "slap":
        audio.slap(event.count);
        break;
      case "taunt":
        audio.taunt();
        break;
      case "tutorial":
        if (event.step === null) store.setLearned(true);
        break;
      case "over":
        if (event.won) startFinale();
        else finish(false);
        break;
    }
  }

  function startFinale() {
    finaleT = 0;
    finaleSaid = 0;
    renderer?.fx.clear();
    if (sim) {
      sim.slashes = [];
      sim.pins = [];
    }
    setScreen("finale");
  }

  function finish(won: boolean) {
    if (!sim) return;
    const run = sim;
    const percent = run.percent;
    const score = finalScore(run.score, won, percent, run.hard);
    const stars = starsFor(won, percent);
    store.addDishes(dishesFor({ won, percent, hard: run.hard, cuts: run.cuts, counters: run.counters }));
    const record = score > store.bestScore(mode);
    if (record) store.setBestScore(mode, score);
    lastRun = {
      won,
      hard: run.hard,
      percent,
      distance: run.distance,
      score,
      stars,
      bestDodge: run.bestDodge,
      counters: run.counters,
      beans: run.beans,
      grade: dishName(percent, won),
      dish: mainDish(percent, won),
      news: "",
      record,
    };
    if (won) audio.win();
    else audio.fail();
    setScreen("result");
  }

  function hitAt(x: number, y: number) {
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h.id;
    }
    return "";
  }

  function activate(id: string) {
    if (id === "enter-detail") onFeedEnter?.();
    else if (id === "easy") begin("easy");
    else if (id === "hard") begin("hard");
    else if (id === "retry" || id === "restart") begin(mode);
    else if (id === "resume") resume();
    else if (id === "quit" || id === "home" || id === "close") setScreen("title");
    else if (id === "pause" && screen === "play") setScreen("pause");
    else if (id === "book") setScreen("book");
    else if (id === "settings") setScreen("settings");
    else if (id === "skip") sim?.skipTutorial();
    else if (id === "mute") {
      audio.setMuted(!audio.muted);
      store.setMuted(audio.muted);
    } else if (id === "sens") {
      sensitivity = sensitivity === "slow" ? "normal" : sensitivity === "normal" ? "fast" : "slow";
      store.setSensitivity(sensitivity);
    } else if (id === "sens-slow" || id === "sens-normal" || id === "sens-fast") {
      sensitivity = id === "sens-slow" ? "slow" : id === "sens-fast" ? "fast" : "normal";
      store.setSensitivity(sensitivity);
    } else if (id === "lesson") {
      store.setLearned(false);
      begin("easy");
    } else if (id === "jump") {
      if (sim?.stunned) sim.slap();
      else sim?.jump();
    } else if (id === "counter") {
      if (sim?.stunned) sim.slap();
      else tryCounter();
    } else if (id === "retry-load") startLoad();
    audio.tap();
  }

  function onPointer(type: string, x: number, y: number, id: number) {
    if (feedMode) {
      if (type === "pointerup") {
        const hit = hitAt(x, y);
        if (hit) activate(hit);
      }
      return;
    }
    if (type === "pointerdown") {
      const hit = hitAt(x, y);
      if (screen === "finale") {
        finaleT = Math.max(finaleT, 5.2);
        return;
      }
      if (hit && hit !== "jump" && hit !== "counter") {
        pointer.hit = hit;
        pointer.id = id;
        return;
      }
      if (hit === "jump" || hit === "counter") {
        activate(hit);
        pointer.hit = hit;
        pointer.id = id;
        return;
      }
      pointer.hit = "";
      if (screen !== "play" || !sim) return;
      if (sim.stunned) sim.slap();
      Object.assign(pointer, { id, startX: x, startY: y, lastX: x, at: performance.now(), moved: 0, swiped: false });
      return;
    }
    if (type === "pointermove") {
      if (screen !== "play" || !sim || pointer.id !== id || pointer.hit) return;
      const dx = x - pointer.startX;
      const dy = y - pointer.startY;
      pointer.moved = Math.max(pointer.moved, Math.hypot(dx, dy));
      if (!pointer.swiped && swipeJumpReady(dx, dy)) {
        pointer.swiped = true;
        sim.jump();
      } else if (!pointer.swiped && swipeJumpReady(dx, -dy)) {
        pointer.swiped = true;
        tryCounter();
      }
      const du = swipeStep(x - pointer.lastX, view.boardWidth(sim.pos.y), SENSITIVITY[sensitivity] * 1.35);
      pointer.lastX = x;
      if (Math.abs(dy) < Math.abs(dx) * 1.4 || !pointer.swiped) sim.drag(du);
      if (Math.hypot(x - pointer.lastX, 0) > 0) audio.slide(Math.min(1, Math.abs(du) * 8));
      return;
    }
    if (pointer.id !== id) return;
    const hit = pointer.hit;
    pointer.id = -1;
    pointer.hit = "";
    if (type !== "pointerup") return;
    if (hit && hit !== "jump" && hit !== "counter") {
      if (hitAt(x, y) === hit) activate(hit);
      return;
    }
    if (hit === "jump" || hit === "counter") return;
    if (screen !== "play" || !sim || sim.stunned || !renderer) return;
    const quick = performance.now() - pointer.at < 260 && pointer.moved < 12;
    if (quick && renderer.hitsXishi(x, y)) sim.taunt();
  }

  function step(dt: number) {
    if (screen === "play" && sim) {
      if (holdStart > 0) holdStart -= dt;
      else if (renderer && renderer.fx.freeze > 0) renderer.fx.freeze -= dt;
      else sim.step(dt, 0);
      for (const event of sim.events.splice(0)) handle(event, sim);
    }
    if (screen === "finale") {
      finaleT += dt;
      if (finaleSaid === 0 && finaleT > 0.05) {
        finaleSaid = 1;
        audio.smash();
        audio.splat();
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
    if (bannerTimer > 0) bannerTimer -= dt;
    if (speechTimer > 0) speechTimer -= dt;
    if (toastTimer > 0) toastTimer -= dt;
    if (screen !== "pause") renderer?.update(dt, screen === "play" ? sim : null);
    if (sim && screen === "play") {
      audio.setMood(sim.hard, sim.phaseIndex, sim.fire);
      audio.setBlades(sim.blades);
    }
  }

  function paint(safeTop = 0) {
    if (!ctx) return;
    hits = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dpr = canvas ? canvas.width / Math.max(1, view.w) : 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    if ((screen === "play" || screen === "pause") && sim && renderer) renderer.drawRun(sim);
    else if (screen === "finale" && sim && renderer) renderer.drawFinale(finaleT, sim);
    else if (screen !== "load" && renderer) renderer.drawTitle();
    if (screen === "play" || screen === "pause") drawHud(safeTop);
    drawMenus(safeTop);
    if (toastTimer > 0 && ctx) {
      ctx.font = "16px " + FONT;
      ctx.fillStyle = "#fff1d2";
      ctx.textAlign = "center";
      ctx.fillText(toastLine, view.w / 2, view.h * 0.18);
    }
  }

  return {
    attach,
    resize,
    step,
    paint,
    onPointer,
    pauseIfPlaying,
    setFeedMode(on: boolean, enter?: () => void) {
      feedMode = on;
      onFeedEnter = enter || null;
      if (on) setScreen(art ? "title" : "load");
    },
    screen: () => screen,
    sim: () => sim,
    hits: () => hits,
    audio,
  };
}

export const sharedSession = createSession();
