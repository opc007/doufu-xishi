import "./style.css";
import { WorkshopAudio } from "./audio";
import {
  bounds,
  centroid,
  distanceToPolygon,
  lineFromSegment,
  polygonArea,
  splitByLine,
  starterTofu,
  type Line,
  type Point,
} from "./geometry";

type Screen = "title" | "play" | "pause" | "finale" | "fail" | "win";
type Difficulty = "easy" | "hard";
type SlashKind = "normal" | "combo" | "ult";
type Mood = "chop" | "happy" | "deflate";

type Slash = {
  kind: SlashKind;
  lines: Line[];
  telegraph: number;
  strike: number;
  react: number;
  age: number;
  warned: boolean;
  struck: boolean;
  resolved: boolean;
  hit: boolean;
  grazed: boolean;
  jumped: boolean;
  comboIndex: number;
  comboTotal: number;
};

type Chip = {
  poly: Point[];
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
};

type Phase = {
  name: string;
  until: number;
  interval: number;
  telegraph: number;
  diagonal: number;
};

const EASY: Phase[] = [
  { name: "她抬刀了", until: 100, interval: 1.55, telegraph: 1.02, diagonal: 0 },
  { name: "刀快一点", until: 200, interval: 1.18, telegraph: 0.76, diagonal: 0.25 },
  { name: "斜着砍", until: 300, interval: 0.98, telegraph: 0.6, diagonal: 0.55 },
];

const HARD: Phase[] = [
  { name: "双刀", until: 100, interval: 1.28, telegraph: 0.82, diagonal: 0.15 },
  { name: "交错", until: 200, interval: 1.02, telegraph: 0.64, diagonal: 0.55 },
  { name: "连砍", until: 300, interval: 0.84, telegraph: 0.5, diagonal: 0.75 },
];

const BOARD = {
  nearLeft: { x: 0.198, y: 0.948 },
  nearRight: { x: 0.828, y: 0.948 },
  farLeft: { x: 0.408, y: 0.568 },
  farRight: { x: 0.59, y: 0.568 },
};

const EDGE = 0.9;
const JUMP_TIME = 0.9;

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("missing app");

app.innerHTML = `
  <div class="shell">
    <div class="stage" id="stage">
      <canvas id="game"></canvas>
      <div class="hud" id="hud">
        <div class="topbar">
          <div class="stat"><small>还剩</small><strong id="percent">100.0%</strong></div>
          <button class="icon-btn" id="mute" type="button">声音</button>
          <div class="stat" style="text-align:right"><small>还剩</small><strong id="remain">300厘米</strong></div>
        </div>
        <div class="progress"><span id="bar"></span></div>
        <div class="banner" id="banner"></div>
        <div class="speech" id="speech"></div>
        <div class="jump-cue" id="jump-cue">跳！</div>
        <div class="hint" id="hint">左右滑动躲开菜刀<br>砍空案板会起火，火旺了放大招<br>连环砍和大招可以跳起来</div>
        <button class="jump-btn" id="jump" type="button">跳</button>
      </div>
      <button class="icon-btn mute-float" id="mute-title" type="button">声音</button>
      <section class="screen title-screen show" id="title">
        <div class="brand">
          <h1>豆腐西施</h1>
          <p>豆腐自己往前走。<br>左右滑动躲开菜刀。<br>砍空了案板会起火，火旺了她会放大招。<br>连环砍和大招，可以跳起来。</p>
        </div>
        <div class="actions">
          <p class="best" id="best-title">本机最好成绩：还没有</p>
          <button class="primary diff" id="start-easy" type="button">简单<small>她出刀慢，只用一把刀</small></button>
          <button class="secondary diff" id="start-hard" type="button">难<small>她双手双刀，还会突然出大招</small></button>
        </div>
      </section>
      <section class="screen" id="pause">
        <div class="result-copy">
          <h2>先停一下</h2>
          <p>豆腐还在案板上。</p>
        </div>
        <div class="actions">
          <button class="primary" id="resume" type="button">继续</button>
        </div>
      </section>
      <section class="screen" id="fail">
        <div class="result-copy">
          <h2>成了豆腐汤</h2>
          <p class="percent-big" id="fail-percent">0%</p>
          <p id="fail-copy"></p>
        </div>
        <div class="actions">
          <button class="primary" id="retry-fail" type="button">再来一局</button>
          <button class="secondary" id="share-fail" type="button">保存成绩图</button>
        </div>
      </section>
      <section class="screen" id="win">
        <div class="result-copy">
          <h2 id="grade">上桌了</h2>
          <p class="percent-big" id="win-percent">100%</p>
          <p id="win-copy"></p>
        </div>
        <div class="actions">
          <button class="primary" id="retry-win" type="button">再来一局</button>
          <button class="secondary" id="share-win" type="button">保存成绩图</button>
        </div>
      </section>
    </div>
  </div>
`;

const stage = must("#stage");
const canvas = must<HTMLCanvasElement>("#game");
const context = canvas.getContext("2d");
if (!context) throw new Error("canvas");
const ctx: CanvasRenderingContext2D = context;
const hud = must("#hud");
const titleEl = must("#title");
const pauseEl = must("#pause");
const failEl = must("#fail");
const winEl = must("#win");
const percentEl = must("#percent");
const remainEl = must("#remain");
const barEl = must("#bar");
const bannerEl = must("#banner");
const speechEl = must("#speech");
const jumpCueEl = must("#jump-cue");
const hintEl = must("#hint");
const muteBtn = must<HTMLButtonElement>("#mute");
const muteTitleBtn = must<HTMLButtonElement>("#mute-title");
const jumpBtn = must<HTMLButtonElement>("#jump");

const audio = new WorkshopAudio();
const images = {
  title: loadImage("/art/title.jpg"),
  play: loadImage("/art/play.jpg"),
  fail: loadImage("/art/fail.jpg"),
  win: loadImage("/art/end-kiss.jpg"),
  smash: loadImage("/art/end-smash.jpg"),
  rub: loadImage("/art/end-rub.jpg"),
  hearts: loadImage("/art/end-hearts.jpg"),
  kiss: loadImage("/art/end-kiss.jpg"),
  chopHappy: loadImage("/art/chop-happy.webp"),
  chopDeflate: loadImage("/art/chop-deflate.webp"),
  chopPoster: loadImage("/art/chop-poster.webp"),
  dualHappy: loadImage("/art/dual-happy.webp"),
  dualDeflate: loadImage("/art/dual-deflate.webp"),
  dualPoster: loadImage("/art/dual-poster.webp"),
};

const chopLoop = makeLoop("/art/chop-loop.mp4");
const dualLoop = makeLoop("/art/dual-loop.mp4");
const keyCanvas = document.createElement("canvas");
const keyContext = keyCanvas.getContext("2d", { willReadFrequently: true });
if (!keyContext) throw new Error("key canvas");
const keyCtx: CanvasRenderingContext2D = keyContext;
const sampleCanvas = document.createElement("canvas");
sampleCanvas.width = 48;
sampleCanvas.height = 64;
const sampleContext = sampleCanvas.getContext("2d", { willReadFrequently: true });

const params = new URLSearchParams(location.search);
const fast = params.get("fast") === "1";
const runSeconds = fast ? 16 : 60;
const speed = 300 / runSeconds;

let screen: Screen = "title";
let difficulty: Difficulty = "easy";
let tofu = starterTofu();
let startArea = polygonArea(tofu);
let pos = { x: 0, y: 0.16 };
let distance = 0;
let slashes: Slash[] = [];
let chips: Chip[] = [];
let spawnAt = 1.15;
let elapsed = 0;
let phaseIndex = 0;
let bannerTimer = 0;
let speechTimer = 0;
let shake = 0;
let hitFlash = 0;
let seed = 1;
let rng = mulberry32(1);
let pointerId: number | null = null;
let lastPointerX = 0;
let pointerStartX = 0;
let pointerStartY = 0;
let keys = { left: false, right: false };
let lowFx = false;
let fpsWindow = 0;
let fpsFrames = 0;
let lastTs = 0;
let resultPercent = 100;
let resultDistance = 0;
let missStreak = 0;
let comboLeft = 0;
let jumpT = -1;
let landLock = 0;
let fire = 0;
let fireGoal = 0;
let mood: Mood = "chop";
let moodT = 0;
let ultPending = false;
let finaleT = 0;
let finaleSaid = 0;

stage.style.backgroundImage = "url(/art/title.jpg)";
hud.classList.add("hidden");
refreshBest();
resize();
window.addEventListener("resize", resize);
requestAnimationFrame(frame);

must("#start-easy").addEventListener("click", () => {
  void begin("easy");
});
must("#start-hard").addEventListener("click", () => {
  void begin("hard");
});
must("#resume").addEventListener("click", () => setScreen("play"));
must("#retry-fail").addEventListener("click", () => {
  void begin(difficulty);
});
must("#retry-win").addEventListener("click", () => {
  void begin(difficulty);
});
must("#share-fail").addEventListener("click", () => {
  void shareResult(false);
});
must("#share-win").addEventListener("click", () => {
  void shareResult(true);
});
muteBtn.addEventListener("click", toggleMute);
muteTitleBtn.addEventListener("click", toggleMute);
jumpBtn.addEventListener("pointerdown", (event) => {
  event.stopPropagation();
  tryJump();
});

stage.addEventListener("pointerdown", (event) => {
  if (screen === "finale") {
    finaleT = 99;
    return;
  }
  if (screen !== "play") return;
  pointerId = event.pointerId;
  lastPointerX = event.clientX;
  pointerStartX = event.clientX;
  pointerStartY = event.clientY;
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener("pointermove", (event) => {
  if (screen !== "play" || pointerId !== event.pointerId) return;
  const boardWidth = boardPixelWidth();
  const du = ((event.clientX - lastPointerX) / Math.max(80, boardWidth)) * 2;
  lastPointerX = event.clientX;
  nudge(du);
});
stage.addEventListener("pointerup", (event) => {
  if (pointerId === event.pointerId) {
    const dx = event.clientX - pointerStartX;
    const dy = event.clientY - pointerStartY;
    if (dy < -46 && Math.abs(dy) > Math.abs(dx) * 1.15) tryJump();
  }
  endPointer(event);
});
stage.addEventListener("pointercancel", endPointer);

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") keys.left = true;
  if (event.key === "ArrowRight") keys.right = true;
  if (event.code === "Space") {
    event.preventDefault();
    if (!event.repeat) tryJump();
  }
});
window.addEventListener("keyup", (event) => {
  if (event.key === "ArrowLeft") keys.left = false;
  if (event.key === "ArrowRight") keys.right = false;
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && screen === "play") setScreen("pause");
});

async function begin(next: Difficulty): Promise<void> {
  difficulty = next;
  resetRun();
  setScreen("play");
  showBanner(phases()[0].name);
  if (params.get("finale") === "1") startFinale();
  await audio.unlock();
  if (screen === "play") audio.startMusic();
}

function resetRun(): void {
  tofu = starterTofu();
  startArea = polygonArea(tofu);
  pos = { x: 0, y: 0.16 };
  distance = 0;
  slashes = [];
  chips = [];
  spawnAt = 1.15;
  elapsed = 0;
  phaseIndex = 0;
  shake = 0;
  hitFlash = 0;
  missStreak = 0;
  comboLeft = 0;
  jumpT = -1;
  landLock = 0;
  fire = 0;
  fireGoal = 0;
  mood = "chop";
  moodT = 0;
  ultPending = false;
  finaleT = 0;
  finaleSaid = 0;
  startChopLoops();
  seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  rng = mulberry32(seed || 1);
  audio.setMood(difficulty === "hard", 0);
  audio.setTense(false);
  hintEl.classList.remove("hidden");
  jumpCueEl.classList.remove("show");
  speechEl.classList.remove("show");
  bannerEl.classList.remove("show");
  speechTimer = 0;
  bannerTimer = 0;
}

function setScreen(next: Screen): void {
  screen = next;
  stage.dataset.screen = next;
  titleEl.classList.toggle("show", next === "title");
  pauseEl.classList.toggle("show", next === "pause");
  failEl.classList.toggle("show", next === "fail");
  winEl.classList.toggle("show", next === "win");
  hud.classList.toggle("hidden", next !== "play" && next !== "pause");
  muteTitleBtn.classList.toggle("hidden", next === "play" || next === "pause" || next === "finale");
  const bg =
    next === "fail"
      ? "/art/fail.jpg"
      : next === "win"
        ? "/art/end-kiss.jpg"
        : next === "title"
          ? "/art/title.jpg"
          : "/art/play.jpg";
  stage.style.backgroundImage = next === "finale" ? "none" : `url(${bg})`;
  if (next !== "play") audio.stopMusic();
  if (next === "play") {
    startChopLoops();
    void audio.unlock().then(() => {
      if (screen === "play") audio.startMusic();
    });
  } else {
    pauseChopLoops();
  }
  if (next !== "play") jumpCueEl.classList.remove("show");
}

function toggleMute(): void {
  audio.setMuted(!audio.muted);
  const label = audio.muted ? "静音" : "声音";
  muteBtn.textContent = label;
  muteTitleBtn.textContent = label;
}

function frame(ts: number): void {
  const dt = Math.min(0.033, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  fpsWindow += dt;
  fpsFrames += 1;
  if (fpsWindow > 1) {
    if (fpsFrames < 42) lowFx = true;
    fpsWindow = 0;
    fpsFrames = 0;
  }
  if (screen === "play") update(dt);
  if (screen === "finale") updateFinale(dt);
  try {
    draw();
  } catch {
    // Keep the loop alive so a bad character frame cannot leave only the table.
  }
  requestAnimationFrame(frame);
}

function update(dt: number): void {
  elapsed += dt;
  distance = Math.min(300, elapsed * speed);
  pos.y = 0.16 + (distance / 300) * 0.7;

  const nextPhase = phases().findIndex((phase) => distance < phase.until);
  const resolvedPhase = nextPhase < 0 ? phases().length - 1 : nextPhase;
  if (resolvedPhase !== phaseIndex && distance < 300) {
    phaseIndex = resolvedPhase;
    audio.setMood(difficulty === "hard", phaseIndex);
    audio.phaseBell();
    showBanner(phases()[phaseIndex].name);
  }

  let keyDir = 0;
  if (keys.left) keyDir -= 1;
  if (keys.right) keyDir += 1;
  if (keyDir !== 0) nudge(keyDir * 1.35 * dt);

  if (jumpT >= 0) {
    jumpT += dt;
    if (jumpT >= JUMP_TIME) {
      jumpT = -1;
      landLock = 0.12;
      audio.land();
    }
  } else if (landLock > 0) {
    landLock -= dt;
  }

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) bannerEl.classList.remove("show");
  }
  if (speechTimer > 0) {
    speechTimer -= dt;
    if (speechTimer <= 0) speechEl.classList.remove("show");
  }
  if (elapsed > 2.8) hintEl.classList.add("hidden");
  if (shake > 0) shake = Math.max(0, shake - dt * 8);
  if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt * 3);
  const fireSpeed = mood === "deflate" ? 6.2 : 1.15;
  fire += (fireGoal - fire) * Math.min(1, dt * fireSpeed);
  if (mood !== "chop") {
    moodT += dt;
    if (mood === "happy" && moodT > 1.25) resumeChopping();
    if (mood === "deflate" && moodT > 1.35) resumeChopping();
  }
  syncChopRate();

  const busy = slashes.some((slash) => slash.age < slash.telegraph + slash.strike + slash.react);
  const holding = mood !== "chop";
  if (!holding && !busy && comboLeft > 0 && distance < 292) {
    spawnSlash("combo", comboLeft);
  } else if (!holding && !busy && elapsed >= spawnAt && distance < 292) {
    const kind = chooseKind();
    if (kind === "combo") {
      comboLeft = difficulty === "hard" ? 4 : 3;
      spawnSlash("combo", comboLeft);
      showBanner("连环砍");
    } else if (kind === "ult") {
      ultPending = false;
      spawnSlash("ult", 1);
      showBanner("大招");
    } else {
      spawnSlash("normal", 1);
    }
    const pace = missStreak === 0 ? 1.16 : 1 - fire * 0.32;
    spawnAt = elapsed + phases()[phaseIndex].interval * pace * (fast ? 0.78 : 1);
  }

  for (const slash of slashes) {
    slash.age += dt;
    if (!slash.warned && slash.age > 0.02) {
      slash.warned = true;
      hintEl.classList.add("hidden");
      speechEl.classList.remove("show");
      speechTimer = 0;
      if (slash.kind === "ult") audio.ultWarn();
      else if (slash.kind === "combo" && slash.comboIndex === 1) audio.comboWarn();
      else audio.warn();
    }
    if (!slash.struck && slash.age >= slash.telegraph) {
      slash.struck = true;
      if (mood === "chop") activeLoop().currentTime = 0.5;
      if (slash.kind !== "ult") audio.whoosh(slash.kind === "combo");
    }
    if (!slash.resolved && slash.age >= slash.telegraph + slash.strike) resolveSlash(slash);
  }
  slashes = slashes.filter((slash) => slash.age < slash.telegraph + slash.strike + slash.react);

  jumpCueEl.classList.toggle(
    "show",
    slashes.some((slash) => slash.kind !== "normal" && !slash.resolved && slash.telegraph - slash.age < 0.5),
  );

  for (const chip of chips) {
    chip.life -= dt;
    chip.x += chip.vx * dt;
    chip.y += chip.vy * dt;
    chip.vy += 280 * dt;
    chip.rot += chip.vr * dt;
  }
  chips = chips.filter((chip) => chip.life > 0);

  const percent = currentPercent();
  percentEl.textContent = `${percent.toFixed(1)}%`;
  remainEl.textContent = `${Math.max(0, Math.ceil(300 - distance))}厘米`;
  barEl.style.width = `${(distance / 300) * 100}%`;
  stage.dataset.percent = percent.toFixed(1);
  stage.dataset.distance = distance.toFixed(1);
  stage.dataset.jump = jumpHeight().toFixed(2);

  if (percent < 10) {
    finish(false);
    return;
  }
  if (distance >= 300) startFinale();
}

function fireThreshold(): number {
  return difficulty === "hard" ? 4 : 3;
}

function chooseKind(): SlashKind {
  if (ultPending) return "ult";
  if (elapsed < 5) return "normal";
  if (missStreak >= 2 && rng() < 0.72) return "combo";
  return "normal";
}

function spawnSlash(kind: SlashKind, comboMark: number): void {
  const phase = phases()[phaseIndex];
  const lines = buildLines(kind);
  const telegraph =
    kind === "ult"
      ? (difficulty === "hard" ? 0.92 : 1.18) * (fast ? 0.85 : 1)
      : kind === "combo"
        ? (difficulty === "hard" ? 0.4 : 0.5) * (fast ? 0.85 : 1)
        : phase.telegraph * (fast ? 0.85 : 1);
  const comboTotal = kind === "combo" ? (difficulty === "hard" ? 4 : 3) : 1;
  const comboIndex = kind === "combo" ? comboTotal - comboMark + 1 : 1;
  if (kind === "combo") comboLeft = comboMark - 1;
  slashes.push({
    kind,
    lines,
    telegraph,
    strike: kind === "ult" ? 0.26 : 0.2,
    react: kind === "combo" && comboMark > 1 ? 0.16 : 0.58,
    age: 0,
    warned: false,
    struck: false,
    resolved: false,
    hit: false,
    grazed: false,
    jumped: false,
    comboIndex,
    comboTotal,
  });
}

function buildLines(kind: SlashKind): Line[] {
  const half = Math.max(0.05, extentX());
  const through = clamp(pos.x, -0.86, 0.86);
  const dual = difficulty === "hard";
  if (!dual) {
    const phase = phases()[phaseIndex];
    if (kind === "ult") return [verticalLine(through)];
    return [phase.diagonal > rng() ? diagonalLine(through, (rng() > 0.5 ? 1 : -1) * (0.2 + rng() * 0.26)) : verticalLine(through)];
  }
  const blockSide = through >= 0 ? -1 : 1;
  let second = through + blockSide * (half * 2 + (kind === "ult" ? 0.32 : 0.26));
  if (second < -0.94 || second > 0.94) second = through - blockSide * (half * 2 + 0.26);
  second = clamp(second, -0.94, 0.94);
  return [verticalLine(through), verticalLine(second)];
}

function verticalLine(u: number): Line {
  return lineFromSegment({ x: u, y: 0 }, { x: u, y: 1 });
}

function diagonalLine(u: number, slope: number): Line {
  return lineFromSegment({ x: u - slope * 0.2, y: pos.y - 0.2 }, { x: u + slope * 0.2, y: pos.y + 0.2 });
}

function resolveSlash(slash: Slash): void {
  slash.resolved = true;
  const airborne = jumpHeight() > 0.32;
  const jumpSafe = slash.kind !== "normal" && airborne;
  if (slash.kind === "ult") audio.ultHit();
  if (jumpSafe) {
    slash.jumped = true;
    audio.graze();
    buzz(10);
  } else {
    let hit = false;
    let grazed = false;
    for (const line of slash.lines) {
      const local = toLocalLine(line);
      const worldPoly = tofu.map((p) => ({ x: p.x + pos.x, y: p.y + pos.y }));
      const split = splitByLine(worldPoly, line);
      if (split) {
        hit = true;
        const before = polygonArea(tofu);
        tofu = split.kept.map((p) => ({ x: p.x - pos.x, y: p.y - pos.y }));
        const lost = before - polygonArea(tofu);
        spawnChip(split.chip);
        audio.cut(Math.min(1, (lost / Math.max(startArea, 0.001)) * 4));
        shake = 1;
        hitFlash = 1;
        recenterTofu();
      } else if (distanceToPolygon(worldPoly, line) < 0.05 || distanceToPolygon(tofu, local) < 0.05) {
        grazed = true;
      }
    }
    slash.hit = hit;
    slash.grazed = grazed;
    if (!hit && grazed) {
      audio.graze();
      buzz(12);
    } else if (hit) {
      buzz(28);
    }
  }

  const lastOfCombo = slash.kind !== "combo" || slash.comboIndex >= slash.comboTotal;
  if (slash.kind === "combo" && lastOfCombo) audio.comboEnd();
  if (slash.hit) {
    missStreak = 0;
    ultPending = false;
    fireGoal = 0;
    if (lastOfCombo) beginHappy(slash.kind === "ult");
  } else {
    missStreak += 1;
    fireGoal = Math.min(1, missStreak / fireThreshold());
    audio.ember(fireGoal);
    if (slash.kind === "ult" && lastOfCombo) beginDeflate();
    else if (missStreak >= fireThreshold()) ultPending = true;
  }
}

function beginHappy(big: boolean): void {
  mood = "happy";
  moodT = 0;
  pauseChopLoops();
  say(big ? "哈哈，这下跑不掉了！" : "哈哈，砍到了！");
  audio.laugh(big);
}

function beginDeflate(): void {
  mood = "deflate";
  moodT = 0;
  missStreak = 0;
  ultPending = false;
  fireGoal = 0;
  comboLeft = 0;
  pauseChopLoops();
  say("……砍空了。");
  audio.deflate();
}

function resumeChopping(): void {
  mood = "chop";
  moodT = 0;
  if (screen === "play") startChopLoops();
}

function say(text: string): void {
  speechEl.textContent = text;
  speechEl.classList.add("show");
  speechTimer = 1.15;
  audio.speak(text);
}

function toLocalLine(line: Line): Line {
  return { nx: line.nx, ny: line.ny, c: line.c + line.nx * pos.x + line.ny * pos.y };
}

function spawnChip(worldChip: Point[]): void {
  const c = centroid(worldChip);
  const screenPt = project(c.x, c.y);
  chips.push({
    poly: worldChip.map((p) => ({ x: p.x - c.x, y: p.y - c.y })),
    x: screenPt.x,
    y: screenPt.y,
    vx: (c.x >= pos.x ? 1 : -1) * (80 + rng() * 90),
    vy: -120 - rng() * 80,
    rot: 0,
    vr: (rng() - 0.5) * 8,
    life: lowFx ? 0.45 : 0.8,
  });
}

function nudge(du: number): void {
  if (Math.abs(du) < 0.0001) return;
  hintEl.classList.add("hidden");
  pos.x += du;
  clampTofu();
  audio.slide(Math.abs(du) / 0.016);
}

function tryJump(): void {
  if (screen !== "play") return;
  if (jumpT >= 0 || landLock > 0) return;
  jumpT = 0;
  hintEl.classList.add("hidden");
  audio.jump();
}

function jumpHeight(): number {
  if (jumpT < 0) return 0;
  return Math.sin(Math.PI * clamp(jumpT / JUMP_TIME, 0, 1));
}

function recenterTofu(): void {
  const c = centroid(tofu);
  tofu = tofu.map((p) => ({ x: p.x - c.x, y: p.y - c.y }));
  pos.x += c.x;
  clampTofu();
}

function clampTofu(): void {
  const box = bounds(tofu);
  pos.x = clamp(pos.x, -EDGE - box.minX, EDGE - box.maxX);
}

function extentX(): number {
  const box = bounds(tofu);
  return Math.max(Math.abs(box.minX), Math.abs(box.maxX));
}

function currentPercent(): number {
  return (polygonArea(tofu) / startArea) * 100;
}

function startFinale(): void {
  resultPercent = currentPercent();
  resultDistance = distance;
  finaleT = 0;
  finaleSaid = 0;
  audio.stopMusic();
  setScreen("finale");
}

function updateFinale(dt: number): void {
  finaleT += dt;
  if (finaleSaid === 0 && finaleT > 0.15) {
    finaleSaid = 1;
    audio.smash();
  }
  if (finaleSaid === 1 && finaleT > 1.15) {
    finaleSaid = 2;
    say("哎呀！");
    audio.rage();
  }
  if (finaleSaid === 2 && finaleT > 3.3) {
    finaleSaid = 3;
    audio.kiss();
  }
  if (finaleT >= 4.6) finish(true);
}

function finish(won: boolean): void {
  resultPercent = currentPercent() || resultPercent;
  if (!won) resultDistance = distance;
  const key = bestKey();
  if (won) {
    const best = Number(localStorage.getItem(key) || "0");
    if (resultPercent > best) localStorage.setItem(key, resultPercent.toFixed(1));
    refreshBest();
    must("#win-percent").textContent = `${resultPercent.toFixed(1)}%`;
    must("#grade").textContent = gradeFor(resultPercent);
    must("#win-copy").textContent = `${difficulty === "hard" ? "难" : "简单"} · 豆腐撞上了西施 · 最好 ${bestText()}`;
    audio.win();
    setScreen("win");
  } else {
    must("#fail-percent").textContent = `${resultPercent.toFixed(1)}%`;
    must("#fail-copy").textContent = `走了 ${Math.floor(resultDistance)} 厘米，还差 ${Math.max(0, Math.ceil(300 - resultDistance))} 厘米。`;
    audio.fail();
    setScreen("fail");
  }
}

function gradeFor(percent: number): string {
  if (percent >= 90) return "几乎没动刀";
  if (percent >= 75) return "只缺一角";
  if (percent >= 50) return "还能上桌";
  if (percent >= 25) return "刀下留情";
  return "险些成汤";
}

function bestKey(): string {
  return difficulty === "hard" ? "doufu-xishi-best-hard" : "doufu-xishi-best-easy";
}

function refreshBest(): void {
  must("#best-title").textContent = `简单最好 ${readBest("doufu-xishi-best-easy")} · 难最好 ${readBest("doufu-xishi-best-hard")}`;
}

function readBest(key: string): string {
  const best = localStorage.getItem(key);
  return best ? `${best}%` : "还没有";
}

function bestText(): string {
  return readBest(bestKey());
}

function showBanner(text: string): void {
  bannerEl.textContent = text;
  bannerEl.classList.add("show");
  bannerTimer = 1.15;
}

function phases(): Phase[] {
  return difficulty === "hard" ? HARD : EASY;
}

function draw(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) resize();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (screen === "finale") {
    drawFinale(w, h);
    return;
  }
  if (screen !== "play" && screen !== "pause") return;

  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * 8 * shake, (Math.random() - 0.5) * 6 * shake);
  if (slashes.some((slash) => slash.kind === "ult" && !slash.resolved)) {
    ctx.fillStyle = "rgba(20, 4, 4, 0.28)";
    ctx.fillRect(0, 0, w, h);
  }

  drawXishi();

  ctx.save();
  path([project(-1, 0), project(1, 0), project(1, 1), project(-1, 1)]);
  ctx.clip();
  for (const slash of slashes) drawSlash(slash);
  ctx.restore();
  for (const chip of chips) drawChip(chip);
  drawBoardFire();
  drawTofu();
  if (currentPercent() < 28) drawSteam();
  if (hitFlash > 0) {
    ctx.fillStyle = `rgba(255, 236, 220, ${0.16 * hitFlash})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function activeLoop(): HTMLVideoElement {
  return difficulty === "hard" ? dualLoop : chopLoop;
}

function startChopLoops(): void {
  const video = activeLoop();
  const other = video === chopLoop ? dualLoop : chopLoop;
  other.pause();
  video.playbackRate = chopRate();
  void video.play().catch(() => undefined);
}

function pauseChopLoops(): void {
  chopLoop.pause();
  dualLoop.pause();
}

function chopRate(): number {
  if (mood === "deflate") return 0.62;
  return (difficulty === "hard" ? 1.05 : 0.92) + fire * 0.55;
}

function syncChopRate(): void {
  if (mood !== "chop" || screen !== "play") return;
  const video = activeLoop();
  video.playbackRate = chopRate();
  if (video.paused) void video.play().catch(() => undefined);
}

function drawXishi(): void {
  const hard = difficulty === "hard";
  const stand = project(0, 1);
  const drawH = stage.clientHeight * 0.48;
  let source: CanvasImageSource | null = null;
  let srcW = 0;
  let srcH = 0;
  if (mood === "happy" && moodT > 0.28) {
    const face = hard ? images.dualHappy : images.chopHappy;
    if (face.complete && face.naturalWidth > 0) {
      source = face;
      srcW = face.naturalWidth;
      srcH = face.naturalHeight;
    }
  } else if (mood === "deflate") {
    const face = hard ? images.dualDeflate : images.chopDeflate;
    if (face.complete && face.naturalWidth > 0) {
      source = face;
      srcW = face.naturalWidth;
      srcH = face.naturalHeight;
    }
  }
  if (!source) {
    const video = activeLoop();
    if (video.readyState >= 2 && video.videoWidth > 0 && sourceHasPicture(video)) {
      source = video;
      srcW = video.videoWidth;
      srcH = video.videoHeight;
    } else {
      const poster = hard ? images.dualPoster : images.chopPoster;
      if (!poster.complete || poster.naturalWidth === 0) return;
      source = poster;
      srcW = poster.naturalWidth;
      srcH = poster.naturalHeight;
    }
  }
  const drawW = drawH * (srcW / srcH);
  const x = stand.x - drawW / 2;
  const y = stand.y - drawH * 0.9;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, stage.clientWidth, stand.y + 6);
  ctx.clip();
  drawActor(source, x, y, drawW, drawH, source instanceof HTMLVideoElement);
  ctx.restore();
}

function sourceHasPicture(source: CanvasImageSource): boolean {
  if (!sampleContext) return true;
  try {
    sampleContext.clearRect(0, 0, sampleCanvas.width, sampleCanvas.height);
    sampleContext.drawImage(source, 0, 0, sampleCanvas.width, sampleCanvas.height);
    const data = sampleContext.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
    let visible = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] > 20 && data[i] + data[i + 1] + data[i + 2] > 40) visible += 1;
    }
    return visible > 12;
  } catch {
    return false;
  }
}

function drawActor(source: CanvasImageSource, x: number, y: number, w: number, h: number, keyed: boolean): void {
  const dw = Math.max(1, Math.round(w));
  const dh = Math.max(1, Math.round(h));
  if (keyCanvas.width !== dw || keyCanvas.height !== dh) {
    keyCanvas.width = dw;
    keyCanvas.height = dh;
  }
  try {
    keyCtx.clearRect(0, 0, dw, dh);
    keyCtx.drawImage(source, 0, 0, dw, dh);
    const frame = keyCtx.getImageData(0, 0, dw, dh);
    const data = frame.data;
    const woodFrom = Math.floor(dh * 0.88);
    const fadeFrom = Math.floor(dh * 0.86);
    let opaque = 0;
    for (let i = 0; i < data.length; i += 4) {
      const py = Math.floor(i / 4 / dw);
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (keyed && g > 70 && g > r + 16 && g > b + 16) {
        const dist = g - Math.max(r, b);
        data[i + 3] = dist > 36 ? 0 : Math.max(0, Math.round(255 * (1 - (dist - 16) / 20)));
        data[i + 1] = Math.min(g, Math.max(r, b) + 8);
      } else if (keyed && py > woodFrom && b < 110 && r < 170 && g < 140 && r + 8 >= g && !(r > 150 && g > 100 && b > 70)) {
        data[i + 3] = 0;
      }
      if (py > fadeFrom) {
        const fade = 1 - (py - fadeFrom) / Math.max(1, dh - fadeFrom);
        data[i + 3] = Math.round(data[i + 3] * fade);
      }
      if (data[i + 3] > 24) opaque += 1;
    }
    if (opaque < 80) {
      drawPosterFallback(x, y, w, h);
      return;
    }
    keyCtx.putImageData(frame, 0, 0);
    ctx.drawImage(keyCanvas, x, y, w, h);
  } catch {
    if (source instanceof HTMLVideoElement) drawPosterFallback(x, y, w, h);
    else ctx.drawImage(source, x, y, w, h);
  }
}

function drawPosterFallback(x: number, y: number, w: number, h: number): void {
  const poster = difficulty === "hard" ? images.dualPoster : images.chopPoster;
  if (!poster.complete || poster.naturalWidth === 0) return;
  ctx.drawImage(poster, x, y, w, h);
}

function drawBoardFire(): void {
  if (fire < 0.02) return;
  const heat = fire;
  const glow = project(0, 0.62);
  const radius = boardPixelWidth() * (0.22 + heat * 0.72);
  const pulse = 0.9 + Math.sin(elapsed * (5 + heat * 7)) * 0.1;
  ctx.save();
  path([project(-1, 0), project(1, 0), project(1, 1), project(-1, 1)]);
  ctx.clip();
  ctx.fillStyle = `rgba(120, 28, 8, ${0.04 + heat * 0.2})`;
  ctx.fillRect(0, 0, stage.clientWidth, stage.clientHeight);
  const bloom = ctx.createRadialGradient(glow.x, glow.y, 6, glow.x, glow.y, radius * pulse);
  bloom.addColorStop(0, `rgba(255, 214, 96, ${0.16 + heat * 0.42})`);
  bloom.addColorStop(0.42, `rgba(255, 96, 28, ${0.12 + heat * 0.36})`);
  bloom.addColorStop(1, "rgba(70, 12, 4, 0)");
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, stage.clientWidth, stage.clientHeight);
  const tongues = 4 + Math.round(heat * 10);
  ctx.shadowColor = `rgba(255, 110, 28, ${0.35 + heat * 0.45})`;
  ctx.shadowBlur = 12 + heat * 22;
  for (let i = 0; i < tongues; i += 1) {
    const u = -0.7 + (i / Math.max(1, tongues - 1)) * 1.4;
    const v = 0.34 + ((i * 13) % 9) * 0.055;
    const base = project(u, v);
    const flick = Math.sin(elapsed * (7 + i * 0.6) + i * 1.3) * 0.5 + 0.5;
    const swell = 0.28 + heat * 0.95;
    const height = (14 + heat * 118) * swell * (0.7 + flick * 0.45) * (0.55 + v * 0.6);
    const width = (10 + heat * 28) * swell * (0.7 + flick * 0.35);
    const flame = ctx.createRadialGradient(base.x, base.y - height * 0.35, 2, base.x, base.y - height * 0.2, Math.max(width, height * 0.55));
    flame.addColorStop(0, `rgba(255, 236, 170, ${0.28 + heat * 0.4})`);
    flame.addColorStop(0.38, `rgba(255, ${Math.round(120 + flick * 60)}, 36, ${0.22 + heat * 0.38})`);
    flame.addColorStop(1, "rgba(180, 32, 8, 0)");
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y - height * 0.38, width * 0.72, height * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  const sparks = Math.round(heat * 10);
  for (let i = 0; i < sparks; i += 1) {
    const rise = (elapsed * (28 + i * 6) + i * 17) % 70;
    const spark = project(-0.5 + ((i * 29) % 100) / 100, 0.42 + ((i * 7) % 8) * 0.05);
    ctx.fillStyle = `rgba(255, 210, 120, ${0.25 + heat * 0.45})`;
    ctx.beginPath();
    ctx.arc(spark.x, spark.y - rise * (0.4 + heat), 1.4 + heat * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSlash(slash: Slash): void {
  const urgency = Math.min(1, slash.age / Math.max(0.001, slash.telegraph));
  const striking = slash.struck && !slash.resolved;
  const strikeT = striking ? clamp((slash.age - slash.telegraph) / slash.strike, 0, 1) : slash.resolved ? 1 : 0;
  for (const line of slash.lines) {
    const ends = lineEnds(line);
    if (!ends) continue;
    const a = project(ends[0].x, ends[0].y);
    const b = project(ends[1].x, ends[1].y);
    if (!slash.struck) {
      const hot = slash.kind === "ult";
      ctx.strokeStyle = hot ? `rgba(255, 72, 48, ${0.55 + urgency * 0.45})` : `rgba(214, 62, 46, ${0.5 + urgency * 0.45})`;
      ctx.lineWidth = (hot ? 7 : 5) + urgency * 4;
      ctx.shadowColor = hot ? "rgba(255, 80, 40, 0.95)" : "rgba(255, 92, 64, 0.9)";
      ctx.shadowBlur = hot ? 22 : 16;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (striking || (slash.resolved && slash.age < slash.telegraph + slash.strike + 0.12)) {
      const tip = {
        x: a.x + (b.x - a.x) * strikeT,
        y: a.y + (b.y - a.y) * strikeT,
      };
      ctx.strokeStyle = `rgba(255, 248, 236, ${0.85 - strikeT * 0.25})`;
      ctx.lineWidth = slash.kind === "ult" ? 10 : 6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      drawBlade(tip.x, tip.y, Math.atan2(b.y - a.y, b.x - a.x), slash.kind === "ult", boardPixelWidth());
    }
  }
}

function drawBlade(x: number, y: number, angle: number, heavy: boolean, boardWidth: number): void {
  const s = Math.max(0.72, Math.min(1.35, boardWidth / 280)) * (heavy ? 1.25 : 1);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = "#5c3a24";
  ctx.fillRect(-34 * s, -5 * s, 24 * s, 10 * s);
  ctx.fillStyle = "#e8eef3";
  ctx.beginPath();
  ctx.moveTo(-8 * s, -9 * s);
  ctx.lineTo(42 * s, -13 * s);
  ctx.lineTo(46 * s, 11 * s);
  ctx.lineTo(-6 * s, 12 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(4 * s, -8 * s);
  ctx.lineTo(40 * s, -11 * s);
  ctx.stroke();
  ctx.restore();
}

function drawTofu(): void {
  const hop = jumpHeight();
  const wobble = Math.sin(elapsed * 9) * (0.003 + (1 - currentPercent() / 100) * 0.005);
  const ground = tofu.map((p) => project(p.x + pos.x + wobble, p.y + pos.y));
  const lift = hop * stage.clientHeight * 0.17;
  const top = ground.map((p) => ({ x: p.x, y: p.y - lift }));
  const depth = (10 + (1 - pos.y) * 16) * (1 - hop * 0.35);
  const side = top.map((p) => ({ x: p.x, y: p.y + depth }));
  const shadow = ground.map((p) => ({ x: p.x + 4, y: p.y + 6 }));

  ctx.fillStyle = `rgba(28, 14, 8, ${0.32 - hop * 0.16})`;
  path(shadow);
  ctx.fill();

  ctx.fillStyle = "#d9cbb6";
  ctx.beginPath();
  for (let i = 0; i < top.length; i++) {
    const a = top[i];
    const b = top[(i + 1) % top.length];
    const a2 = side[i];
    const b2 = side[(i + 1) % side.length];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.lineTo(a2.x, a2.y);
    ctx.closePath();
  }
  ctx.fill();

  const c = centroid(top);
  const grad = ctx.createLinearGradient(c.x, c.y - 28, c.x, c.y + 22);
  grad.addColorStop(0, "#fffefb");
  grad.addColorStop(0.55, "#f7f0e4");
  grad.addColorStop(1, "#efe4d2");
  ctx.fillStyle = grad;
  path(top);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 252, 246, 0.95)";
  ctx.lineWidth = 2;
  path(top);
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
  ctx.beginPath();
  ctx.ellipse(c.x - 10, c.y - 6, 18, 7, -0.45, 0, Math.PI * 2);
  ctx.fill();
}

function drawChip(chip: Chip): void {
  ctx.save();
  ctx.translate(chip.x, chip.y);
  ctx.rotate(chip.rot);
  ctx.globalAlpha = Math.max(0, chip.life);
  ctx.fillStyle = "#f7f1e6";
  ctx.beginPath();
  chip.poly.forEach((p, i) => {
    const s = project(pos.x + p.x, pos.y + p.y);
    const origin = project(pos.x, pos.y);
    const x = s.x - origin.x;
    const y = s.y - origin.y;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSteam(): void {
  const c = project(pos.x, pos.y);
  const lift = jumpHeight() * stage.clientHeight * 0.17;
  for (let i = 0; i < 3; i++) {
    const t = (elapsed * 0.7 + i * 0.3) % 1;
    ctx.strokeStyle = `rgba(255, 244, 230, ${0.35 * (1 - t)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x - 8 + i * 8, c.y - lift - 10 - t * 28);
    ctx.quadraticCurveTo(c.x + i * 4, c.y - lift - 24 - t * 28, c.x - 4 + i * 10, c.y - lift - 36 - t * 28);
    ctx.stroke();
  }
}

function drawFinale(w: number, h: number): void {
  const shots = [
    { until: 1.15, image: images.smash },
    { until: 2.5, image: images.rub },
    { until: 3.4, image: images.hearts },
    { until: 99, image: images.kiss },
  ];
  const shot = shots.find((item) => finaleT < item.until) ?? shots[shots.length - 1];
  drawCover(shot.image, w, h, finaleT > 1.15 && finaleT < 2.5 ? Math.sin(finaleT * 28) * 6 : 0);
  if (finaleT < 2.5 && finaleT > 1.15) {
    ctx.fillStyle = "rgba(255, 244, 230, 0.9)";
    ctx.font = "700 28px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("哎呀！", w / 2, h * 0.18);
  }
  if (finaleT > 3.3) {
    for (let i = 0; i < 5; i++) {
      const t = (finaleT - 3.3 + i * 0.18) % 1.1;
      ctx.fillStyle = `rgba(214, 48, 62, ${0.85 - t * 0.6})`;
      drawHeart(w * (0.42 + i * 0.04), h * (0.42 - t * 0.18), 10 + i);
    }
  }
  ctx.fillStyle = "rgba(246, 239, 228, 0.8)";
  ctx.font = "16px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("点一下跳过", w / 2, h - 28);
}

function drawCover(image: HTMLImageElement, w: number, h: number, shakeX: number): void {
  if (!image.complete || image.naturalWidth === 0) return;
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const dw = image.naturalWidth * scale;
  const dh = image.naturalHeight * scale;
  ctx.drawImage(image, (w - dw) / 2 + shakeX, (h - dh) / 2, dw, dh);
}

function drawHeart(x: number, y: number, size: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.3);
  ctx.bezierCurveTo(x, y, x - size, y, x - size, y + size * 0.35);
  ctx.bezierCurveTo(x - size, y + size * 0.7, x, y + size, x, y + size * 1.15);
  ctx.bezierCurveTo(x, y + size, x + size, y + size * 0.7, x + size, y + size * 0.35);
  ctx.bezierCurveTo(x + size, y, x, y, x, y + size * 0.3);
  ctx.fill();
}

function lineEnds(line: Line): [Point, Point] | null {
  const pts: Point[] = [];
  const samples = [
    { x: -1, y: 0.04 },
    { x: 1, y: 0.04 },
    { x: -1, y: 0.96 },
    { x: 1, y: 0.96 },
  ];
  for (const a of samples) {
    for (const b of samples) {
      if (a === b) continue;
      const da = line.nx * a.x + line.ny * a.y + line.c;
      const db = line.nx * b.x + line.ny * b.y + line.c;
      if (da === db) continue;
      if ((da > 0 && db > 0) || (da < 0 && db < 0)) continue;
      const t = da / (da - db);
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      if (x >= -1.02 && x <= 1.02 && y >= 0 && y <= 1) pts.push({ x, y });
    }
  }
  if (pts.length < 2) {
    const y0 = 0.04;
    const y1 = 0.96;
    if (Math.abs(line.nx) < 1e-4) return null;
    const x0 = -(line.ny * y0 + line.c) / line.nx;
    const x1 = -(line.ny * y1 + line.c) / line.nx;
    return [
      { x: clamp(x0, -1, 1), y: y0 },
      { x: clamp(x1, -1, 1), y: y1 },
    ];
  }
  pts.sort((p, q) => p.y - q.y);
  return [pts[0], pts[pts.length - 1]];
}

function project(u: number, v: number): Point {
  const img = images.play;
  const imgW = img.naturalWidth || 720;
  const imgH = img.naturalHeight || 1280;
  const viewW = stage.clientWidth;
  const viewH = stage.clientHeight;
  const scale = Math.max(viewW / imgW, viewH / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const ox = (viewW - drawW) / 2;
  const oy = (viewH - drawH) / 2;
  const left = lerpPoint(BOARD.nearLeft, BOARD.farLeft, v);
  const right = lerpPoint(BOARD.nearRight, BOARD.farRight, v);
  const p = lerpPoint(left, right, (u + 1) / 2);
  return { x: ox + p.x * drawW, y: oy + p.y * drawH };
}

function boardPixelWidth(): number {
  const a = project(-1, pos.y);
  const b = project(1, pos.y);
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function resize(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(stage.clientWidth * dpr);
  canvas.height = Math.floor(stage.clientHeight * dpr);
}

async function shareResult(won: boolean): Promise<void> {
  const card = document.createElement("canvas");
  card.width = 720;
  card.height = 1280;
  const g = card.getContext("2d");
  if (!g) return;
  const bg = await (won ? images.kiss : images.fail);
  g.drawImage(bg, 0, 0, 720, 1280);
  g.fillStyle = "rgba(16, 10, 8, 0.55)";
  g.fillRect(0, 860, 720, 420);
  g.fillStyle = "#f6efe4";
  g.textAlign = "center";
  g.font = "700 64px sans-serif";
  g.fillText("豆腐西施", 360, 940);
  g.font = "700 92px sans-serif";
  g.fillText(`${resultPercent.toFixed(1)}%`, 360, 1050);
  g.font = "32px sans-serif";
  g.fillText(won ? gradeFor(resultPercent) : `走了 ${Math.floor(resultDistance)} 厘米，成了豆腐汤`, 360, 1110);
  g.font = "26px sans-serif";
  g.fillText(difficulty === "hard" ? "难 · 双刀" : "简单 · 单刀", 360, 1170);

  const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, "image/png"));
  if (!blob) return;
  const file = new File([blob], "doufu-xishi.png", { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "豆腐西施" });
      return;
    } catch {
      // fall through to download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "豆腐西施.png";
  a.click();
  URL.revokeObjectURL(url);
}

function path(points: Point[]): void {
  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function mulberry32(seedValue: number): () => number {
  let t = seedValue >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function buzz(ms: number): void {
  if (navigator.vibrate) navigator.vibrate(ms);
}

function loadImage(src: string): HTMLImageElement {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  return img;
}

function makeLoop(src: string): HTMLVideoElement {
  const video = document.createElement("video");
  video.className = "chop-loop";
  video.crossOrigin = "anonymous";
  video.src = src;
  video.loop = true;
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.setAttribute("playsinline", "true");
  video.setAttribute("webkit-playsinline", "true");
  video.setAttribute("x5-playsinline", "true");
  video.setAttribute("muted", "");
  stage.appendChild(video);
  return video;
}

function must<T extends HTMLElement = HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(selector);
  return el;
}

function endPointer(event: PointerEvent): void {
  if (pointerId === event.pointerId) pointerId = null;
}

setScreen("title");
void Promise.all(Object.values(images).map((img) => img.decode().catch(() => undefined))).then(() => {
  const auto = params.get("autostart");
  if (auto === "easy" || auto === "hard") void begin(auto);
});

if (params.get("debug") === "1") {
  (window as Window & { __doufu?: () => unknown }).__doufu = () => ({
    screen,
    difficulty,
    x: pos.x,
    y: pos.y,
    percent: currentPercent(),
    distance,
    jump: jumpHeight(),
    mood,
    fire: Number(fire.toFixed(3)),
    missStreak,
    ultPending,
    lines: slashes
      .filter((slash) => !slash.resolved)
      .flatMap((slash) => slash.lines.map((line) => ({ ...line, kind: slash.kind }))),
  });
}
