import "./style.css";
import QRCode from "qrcode";
import { WorkshopAudio } from "./audio";
import {
  bounds,
  centroid,
  distanceToPolygon,
  growPolygon,
  lineFromSegment,
  polygonArea,
  splitByLine,
  starterTofu,
  type Line,
  type Point,
} from "./geometry";
import {
  ACHIEVEMENTS,
  PLAY_URL,
  SENSITIVITY,
  challengeCopy,
  dishName,
  grazeCharge,
  hardBladePair,
  advanceJumpCharge,
  canJump,
  jumpClearsSlash,
  newlyEarned,
  swipeJumpReady,
  swipeStep,
  type AchievementId,
  type Sensitivity,
} from "./rules";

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
  airClear: boolean;
  peakJump: number;
  comboIndex: number;
  comboTotal: number;
  hold: number;
  paired: boolean;
  followUp: boolean;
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
  maxLife: number;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  glow: boolean;
};

type Ring = {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
};

type FloatText = {
  text: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
};

type Pickup = {
  kind: "oil" | "scallion";
  x: number;
  y: number;
};

type Mote = {
  x: number;
  y: number;
  r: number;
  vy: number;
  drift: number;
  phase: number;
  alpha: number;
};

type Phase = {
  name: string;
  until: number;
  interval: number;
  telegraph: number;
  diagonal: number;
};

const EASY: Phase[] = [
  { name: "她抬刀了", until: 100, interval: 1.5, telegraph: 1.0, diagonal: 0 },
  { name: "刀快一点", until: 200, interval: 1.15, telegraph: 0.76, diagonal: 0.28 },
  { name: "斜着砍", until: 300, interval: 0.96, telegraph: 0.6, diagonal: 0.56 },
];

const HARD: Phase[] = [
  { name: "双刀", until: 100, interval: 1.24, telegraph: 0.8, diagonal: 0.16 },
  { name: "交错", until: 200, interval: 1.0, telegraph: 0.62, diagonal: 0.55 },
  { name: "连砍", until: 300, interval: 0.82, telegraph: 0.5, diagonal: 0.76 },
];

const BOARD = {
  nearLeft: { x: 0.198, y: 0.948 },
  nearRight: { x: 0.828, y: 0.948 },
  farLeft: { x: 0.408, y: 0.568 },
  farRight: { x: 0.59, y: 0.568 },
};

const EDGE = 0.88;
const JUMP_TIME = 0.86;
const START_BOARD_Y = 0.28;
const END_BOARD_Y = 0.84;

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("missing app");

app.innerHTML = `
  <div class="shell">
    <div class="stage" id="stage">
      <canvas id="game"></canvas>
      <div class="hud" id="hud">
        <div class="topbar">
          <div class="stat" id="percent-card"><small>还剩</small><strong id="percent">100.0%</strong></div>
          <button class="icon-btn" id="mute" type="button">声音</button>
          <div class="stat" style="text-align:right"><small>还剩</small><strong id="remain">300厘米</strong></div>
        </div>
        <div class="progress-wrap">
          <div class="progress" id="progress"><span id="bar"></span></div>
        </div>
        <div class="streak-badge" id="streak-badge">连躲 ×0</div>
        <div class="fire-badge" id="fire-badge">火势 0/3</div>
        <div class="banner" id="banner"></div>
        <div class="speech" id="speech"></div>
        <div class="jump-cue" id="jump-cue">跳！</div>
        <div class="hint" id="hint">竖劈左右躲，横扫要跳</div>
        <button class="jump-btn" id="jump" type="button"><span class="jump-label">跳</span></button>
        <div class="jump-meter" id="jump-meter" aria-hidden="true"><span id="jump-meter-fill"></span></div>
        <div class="achieve-toast" id="achieve-toast"></div>
      </div>
      <button class="icon-btn mute-float" id="mute-title" type="button">声音</button>
      <section class="screen title-screen show" id="title">
        <div class="brand">
          <h1>豆腐西施</h1>
          <p>竖劈左右躲，横扫要跳起来。<br>跳一次后要等蓄力完成，才能再跳。<br>砍空案板起火，火旺了她放大招。</p>
        </div>
        <div class="actions">
          <p class="best" id="best-title">本机最好成绩：还没有</p>
          <p class="best" id="achieve-title">成就 0/5</p>
          <div class="sens" id="sens">
            <span>滑动</span>
            <button type="button" data-sens="slow">慢</button>
            <button type="button" data-sens="normal">标准</button>
            <button type="button" data-sens="fast">快</button>
          </div>
          <button class="primary diff" id="start-easy" type="button">简单<small>她出刀慢，只用一把刀</small></button>
          <button class="secondary diff" id="start-hard" type="button">难<small>两把刀错开砍，刀缝里还能躲开</small></button>
        </div>
      </section>
      <section class="screen" id="pause">
        <div class="result-copy">
          <h2>先停一下</h2>
          <p>豆腐还在案板上。</p>
        </div>
        <div class="actions">
          <button class="primary" id="resume" type="button">继续</button>
          <button class="secondary" id="home-pause" type="button">返回首页</button>
        </div>
      </section>
      <section class="screen" id="fail">
        <div class="result-copy">
          <h2>成了豆腐汤</h2>
          <p class="percent-big" id="fail-percent">0%</p>
          <p id="fail-copy"></p>
          <p class="achieve-line" id="fail-achieve"></p>
        </div>
        <div class="actions">
          <button class="primary" id="retry-fail" type="button">再来一局</button>
          <div class="actions-row">
            <button class="secondary" id="share-fail" type="button">分享成绩</button>
            <button class="secondary" id="home-fail" type="button">返回首页</button>
          </div>
        </div>
      </section>
      <section class="screen" id="win">
        <div class="result-copy">
          <h2 id="grade">上桌了</h2>
          <p class="percent-big" id="win-percent">100%</p>
          <p id="win-copy"></p>
          <p class="achieve-line" id="win-achieve"></p>
        </div>
        <div class="actions">
          <button class="primary" id="retry-win" type="button">再来一局</button>
          <div class="actions-row">
            <button class="secondary" id="share-win" type="button">分享成绩</button>
            <button class="secondary" id="home-win" type="button">返回首页</button>
          </div>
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
const percentCard = must("#percent-card");
const remainEl = must("#remain");
const barEl = must("#bar");
const progressEl = must("#progress");
const bannerEl = must("#banner");
const speechEl = must("#speech");
const jumpCueEl = must("#jump-cue");
const streakBadge = must("#streak-badge");
const fireBadge = must("#fire-badge");
const hintEl = must("#hint");
const muteBtn = must<HTMLButtonElement>("#mute");
const muteTitleBtn = must<HTMLButtonElement>("#mute-title");
const jumpBtn = must<HTMLButtonElement>("#jump");
const jumpMeterFill = must("#jump-meter-fill");
const jumpLabel = jumpBtn.querySelector<HTMLElement>(".jump-label");
const achieveToast = must("#achieve-toast");
const sensBox = must("#sens");

const audio = new WorkshopAudio();
const images = {
  title: loadImage("./art/title.jpg"),
  play: loadImage("./art/play.jpg"),
  fail: loadImage("./art/fail.jpg"),
  win: loadImage("./art/end-kiss.jpg"),
  smash: loadImage("./art/end-smash.jpg"),
  rub: loadImage("./art/end-rub.jpg"),
  hearts: loadImage("./art/end-hearts.jpg"),
  kiss: loadImage("./art/end-kiss.jpg"),
  chopHappy: loadImage("./art/chop-happy.webp", "./art/chop-happy.png"),
  chopDeflate: loadImage("./art/chop-deflate.webp", "./art/chop-deflate.png"),
  chopPoster: loadImage("./art/chop-poster.webp", "./art/chop-poster.png"),
  dualHappy: loadImage("./art/dual-happy.webp", "./art/dual-happy.png"),
  dualDeflate: loadImage("./art/dual-deflate.webp", "./art/dual-deflate.png"),
  dualPoster: loadImage("./art/dual-poster.webp", "./art/dual-poster.png"),
};

const chopLoop = makeLoop("./art/chop-loop.mp4");
const dualLoop = makeLoop("./art/dual-loop.mp4");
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
let pos = { x: 0, y: START_BOARD_Y };
let distance = 0;
let slashes: Slash[] = [];
let pickup: Pickup | null = null;
let pickupAt = 6.5;
let chips: Chip[] = [];
let particles: Particle[] = [];
let rings: Ring[] = [];
let floats: FloatText[] = [];
let motes: Mote[] = Array.from({ length: 22 }, (_, i) => ({
  x: Math.random(),
  y: Math.random(),
  r: 1.2 + Math.random() * 2.4,
  vy: 0.014 + Math.random() * 0.025,
  drift: (Math.random() - 0.5) * 0.018,
  phase: i * 0.85,
  alpha: 0.16 + Math.random() * 0.34,
}));

let spawnAt = 1.25;
let elapsed = 0;
let ambientT = 0;
let phaseIndex = 0;
let bannerTimer = 0;
let speechTimer = 0;
let shake = 0;
let hitFlash = 0;
let hitStop = 0;
let dodgeStreak = 0;
let bestDodge = 0;
let grazeStreak = 0;
let bestGraze = 0;
let ultDodges = 0;
let sensitivity: Sensitivity = readSensitivity();
let cancelFollowUp = false;
let squash = 0;
let jiggleVel = 0;
let tilt = 0;
let seed = 1;
let rng = mulberry32(1);
let pointerId: number | null = null;
let swipeJumped = false;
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
let jumpCharge = 1;
let blastT = 0;
let dashLeft = 0;
let firstSlashDone = false;
let comboCleared = false;
let rushOn = false;
let fire = 0;
let fireGoal = 0;
let mood: Mood = "chop";
let moodT = 0;
let ultPending = false;
let finaleT = 0;
let finaleSaid = 0;

stage.style.backgroundImage = "url(./art/title.jpg)";
hud.classList.add("hidden");
refreshBest();
refreshAchievements();
syncSensitivityButtons();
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
must("#home-pause").addEventListener("click", () => setScreen("title"));
must("#retry-fail").addEventListener("click", () => {
  void begin(difficulty);
});
must("#home-fail").addEventListener("click", () => setScreen("title"));
must("#retry-win").addEventListener("click", () => {
  void begin(difficulty);
});
must("#home-win").addEventListener("click", () => setScreen("title"));
must("#share-fail").addEventListener("click", () => {
  void shareResult(false);
});
must("#share-win").addEventListener("click", () => {
  void shareResult(true);
});
muteBtn.addEventListener("click", toggleMute);
muteTitleBtn.addEventListener("click", toggleMute);
isolateHudButton(muteBtn);
isolateHudButton(muteTitleBtn);
isolateHudButton(jumpBtn);
jumpBtn.addEventListener("pointerdown", (event) => {
  event.stopPropagation();
  jumpBtn.classList.add("pressed");
  tryJump();
});
jumpBtn.addEventListener("pointerup", () => jumpBtn.classList.remove("pressed"));
jumpBtn.addEventListener("pointercancel", () => jumpBtn.classList.remove("pressed"));
sensBox.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button");
  const next = button?.dataset.sens;
  if (next === "slow" || next === "normal" || next === "fast") {
    sensitivity = next;
    localStorage.setItem("doufu-xishi-sens", next);
    syncSensitivityButtons();
  }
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
  swipeJumped = false;
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener("pointermove", (event) => {
  if (screen !== "play" || pointerId !== event.pointerId) return;
  const dx = event.clientX - pointerStartX;
  const dy = event.clientY - pointerStartY;
  if (!swipeJumped && swipeJumpReady(dx, dy)) {
    swipeJumped = true;
    tryJump();
  }
  const boardWidth = boardPixelWidth();
  const du = swipeStep(event.clientX - lastPointerX, boardWidth, SENSITIVITY[sensitivity]);
  lastPointerX = event.clientX;
  if (!swipeJumped) nudge(du);
});
stage.addEventListener("pointerup", (event) => {
  endPointer(event);
});
stage.addEventListener("pointercancel", endPointer);

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") keys.left = true;
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") keys.right = true;
  if (event.code === "Space" || event.key === "ArrowUp" || event.key === "w" || event.key === "W") {
    event.preventDefault();
    if (!event.repeat) tryJump();
  }
});
window.addEventListener("keyup", (event) => {
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") keys.left = false;
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") keys.right = false;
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
  pos = { x: 0, y: START_BOARD_Y };
  distance = 0;
  slashes = [];
  chips = [];
  particles = [];
  rings = [];
  floats = [];
  spawnAt = 1.25;
  elapsed = 0;
  phaseIndex = 0;
  shake = 0;
  hitFlash = 0;
  hitStop = 0;
  dodgeStreak = 0;
  bestDodge = 0;
  grazeStreak = 0;
  bestGraze = 0;
  ultDodges = readUltDodges();
  cancelFollowUp = false;
  squash = 0;
  jiggleVel = 0;
  tilt = 0;
  missStreak = 0;
  comboLeft = 0;
  jumpT = -1;
  landLock = 0;
  jumpCharge = 1;
  blastT = 0;
  dashLeft = 0;
  firstSlashDone = false;
  comboCleared = false;
  rushOn = false;
  pickup = null;
  pickupAt = 6.5;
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
  audio.setMood(difficulty === "hard", 0, 0);
  audio.setTense(false);
  audio.setRush(false);
  hintEl.classList.remove("hidden");
  jumpCueEl.classList.remove("show");
  jumpBtn.classList.remove("alert", "cooling");
  syncJumpMeter();
  streakBadge.classList.remove("show");
  fireBadge.classList.remove("show");
  percentCard.classList.remove("danger");
  progressEl.classList.remove("rush");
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
      ? "./art/fail.jpg"
      : next === "win"
        ? "./art/end-kiss.jpg"
        : next === "title"
          ? "./art/title.jpg"
          : "./art/play.jpg";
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
  if (next !== "play") {
    jumpCueEl.classList.remove("show");
    jumpBtn.classList.remove("alert");
  }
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
  ambientT += dt;
  fpsWindow += dt;
  fpsFrames += 1;
  if (fpsWindow > 1) {
    if (fpsFrames < 42) lowFx = true;
    fpsWindow = 0;
    fpsFrames = 0;
  }

  for (const m of motes) {
    m.y -= m.vy * dt;
    m.x += Math.sin(ambientT * 0.7 + m.phase) * m.drift * dt;
    if (m.y < -0.04) {
      m.y = 1.04;
      m.x = Math.random();
    }
  }

  if (screen === "play") {
    if (hitStop > 0) {
      hitStop = Math.max(0, hitStop - dt);
      shake = Math.max(0, shake - dt * 2.5);
    } else {
      update(dt);
    }
  }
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
  let step = speed * dt;
  if (dashLeft > 0) {
    const extra = Math.min(dashLeft, 22 * dt);
    dashLeft -= extra;
    step += extra;
  }
  distance = Math.min(300, distance + step);
  pos.y = START_BOARD_Y + (distance / 300) * (END_BOARD_Y - START_BOARD_Y);
  const nextRush = 300 - distance <= 50 && distance < 300;
  if (nextRush !== rushOn) {
    rushOn = nextRush;
    progressEl.classList.toggle("rush", rushOn);
    audio.setRush(rushOn);
    if (rushOn) showBanner("马上到盘子啦！");
  }

  const nextPhase = phases().findIndex((phase) => distance < phase.until);
  const resolvedPhase = nextPhase < 0 ? phases().length - 1 : nextPhase;
  if (resolvedPhase !== phaseIndex && distance < 300) {
    phaseIndex = resolvedPhase;
    audio.phaseBell();
    showBanner(phases()[phaseIndex].name);
  }

  let keyDir = 0;
  if (keys.left) keyDir -= 1;
  if (keys.right) keyDir += 1;
  if (keyDir !== 0) nudge(keyDir * 1.48 * dt);

  // Tofu springy wobble/squash decay
  tilt += (0 - tilt) * Math.min(1, dt * 11);
  jiggleVel += -squash * 120 * dt;
  jiggleVel *= Math.pow(0.08, dt);
  squash += jiggleVel * dt;

  if (jumpT >= 0) {
    jumpT += dt;
    if (jumpT >= JUMP_TIME) {
      jumpT = -1;
      landLock = 0.1;
      squash = -0.26;
      jiggleVel = 1.2;
      audio.land();
      const landPt = project(pos.x, pos.y);
      spawnBurst(landPt.x, landPt.y + 4, 8, "#fff3df", 85, 190, false);
    }
  } else if (landLock > 0) {
    landLock -= dt;
  }
  jumpCharge = advanceJumpCharge(jumpCharge, dt, jumpT >= 0);
  syncJumpMeter();
  if (blastT > 0) blastT = Math.max(0, blastT - dt);

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) bannerEl.classList.remove("show");
  }
  if (speechTimer > 0) {
    speechTimer -= dt;
    if (speechTimer <= 0) speechEl.classList.remove("show");
  }
  if (firstSlashDone || elapsed > 4.2) hintEl.classList.add("hidden");
  if (shake > 0) shake = Math.max(0, shake - dt * 6.5);
  if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt * 3.6);
  const fireSpeed = mood === "deflate" ? 6.2 : 1.35;
  fire += (fireGoal - fire) * Math.min(1, dt * fireSpeed);
  audio.setMood(difficulty === "hard", phaseIndex, fire);

  if (mood !== "chop") {
    moodT += dt;
    if (mood === "happy" && moodT > 1.2) resumeChopping();
    if (mood === "deflate" && moodT > 1.3) resumeChopping();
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
      showBanner("连环砍 · 快跳！");
    } else if (kind === "ult") {
      ultPending = false;
      spawnSlash("ult", 1);
      showBanner("大招来袭 · 跳！");
    } else {
      spawnSlash("normal", 1);
    }
    const pace = missStreak === 0 ? 1.12 : Math.max(0.68, 1 - fire * 0.3);
    spawnAt = elapsed + phases()[phaseIndex].interval * pace * (fast ? 0.78 : 1);
  }

  cancelFollowUp = false;
  for (const slash of slashes) {
    if (slash.hold > 0) {
      slash.hold = Math.max(0, slash.hold - dt);
      continue;
    }
    slash.age += dt;
    slash.peakJump = Math.max(slash.peakJump, jumpHeight());
    if (!slash.warned && slash.age > 0.02) {
      slash.warned = true;
      if (firstSlashDone || elapsed > 4.2) hintEl.classList.add("hidden");
      speechEl.classList.remove("show");
      speechTimer = 0;
      if (slash.kind === "ult") audio.ultWarn();
      else if (slash.kind === "combo" && slash.comboIndex === 1) audio.comboWarn();
      else audio.warn(difficulty === "hard");
    }
    if (!slash.struck && slash.age >= slash.telegraph) {
      slash.struck = true;
      // Judge the jump when the blade arrives. The strike animation lasts
      // long enough that a cue-timed jump can land before the slash resolves.
      slash.airClear = jumpClearsSlash(slash.kind, Math.max(jumpHeight(), slash.peakJump));
      if (mood === "chop") activeLoop().currentTime = 0.5;
      if (slash.kind !== "ult") audio.whoosh(slash.kind === "combo");
    }
    if (!slash.resolved && slash.age >= slash.telegraph + slash.strike) resolveSlash(slash);
  }
  if (cancelFollowUp) slashes = slashes.filter((slash) => !(slash.followUp && !slash.resolved));
  slashes = slashes.filter((slash) => slash.hold > 0 || slash.age < slash.telegraph + slash.strike + slash.react);
  updatePickup();

  const showJumpCue = slashes.some(
    (slash) => slash.kind !== "normal" && !slash.resolved && slash.telegraph - slash.age < 0.58,
  );
  jumpCueEl.classList.toggle("show", showJumpCue);
  jumpBtn.classList.toggle("alert", showJumpCue);

  for (const chip of chips) {
    chip.life -= dt;
    chip.x += chip.vx * dt;
    chip.y += chip.vy * dt;
    chip.vy += 360 * dt;
    chip.rot += chip.vr * dt;
  }
  chips = chips.filter((chip) => chip.life > 0);

  for (const p of particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
  }
  particles = particles.filter((p) => p.life > 0);

  for (const r of rings) {
    r.life -= dt;
    const t = 1 - r.life / r.maxLife;
    r.r = r.maxR * (0.2 + 0.8 * Math.sqrt(t));
  }
  rings = rings.filter((r) => r.life > 0);

  for (const f of floats) {
    f.life -= dt;
    f.y += f.vy * dt;
  }
  floats = floats.filter((f) => f.life > 0);

  const percent = currentPercent();
  percentEl.textContent = `${percent.toFixed(1)}%`;
  percentCard.classList.toggle("danger", percent < 28);
  remainEl.textContent = `${Math.max(0, Math.ceil(300 - distance))}厘米`;
  barEl.style.width = `${(distance / 300) * 100}%`;

  streakBadge.textContent = `连躲 ×${dodgeStreak}`;
  streakBadge.classList.toggle("show", dodgeStreak >= 2);
  fireBadge.textContent = ultPending
    ? "大招蓄满！"
    : `火势 ${Math.min(missStreak, fireThreshold())}/${fireThreshold()}`;
  fireBadge.classList.toggle("show", missStreak > 0 || ultPending);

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
  if (elapsed < 4.5) return "normal";
  if (missStreak >= 2 && rng() < 0.72) return "combo";
  return "normal";
}

function spawnSlash(kind: SlashKind, comboMark: number): void {
  const phase = phases()[phaseIndex];
  const telegraph =
    kind === "ult"
      ? (difficulty === "hard" ? 0.92 : 1.15) * (fast ? 0.85 : 1)
      : kind === "combo"
        ? (difficulty === "hard" ? 0.44 : 0.52) * (fast ? 0.85 : 1)
        : phase.telegraph * (fast ? 0.85 : 1);
  const strike = kind === "ult" ? 0.24 : 0.18;
  const lines = buildLines(kind, telegraph + strike);
  const comboTotal = kind === "combo" ? (difficulty === "hard" ? 4 : 3) : 1;
  const comboIndex = kind === "combo" ? comboTotal - comboMark + 1 : 1;
  if (kind === "combo") comboLeft = comboMark - 1;
  if (kind === "combo" && comboIndex === 1) comboCleared = false;
  const paired = difficulty === "hard" && kind === "normal";
  const firstKnife = !firstSlashDone && kind === "normal";
  slashes.push({
    kind,
    lines,
    telegraph: firstKnife ? telegraph * 1.75 : telegraph,
    strike,
    react: kind === "combo" && comboMark > 1 ? 0.16 : 0.56,
    age: 0,
    warned: false,
    struck: false,
    resolved: false,
    hit: false,
    grazed: false,
    jumped: false,
    airClear: false,
    peakJump: 0,
    comboIndex,
    comboTotal,
    hold: 0,
    paired,
    followUp: false,
  });
  if (!paired) return;
  const [, second] = hardBladePair(pos.x, Math.max(0.05, extentX()), false);
  slashes.push({
    kind: "normal",
    lines: [verticalLine(second)],
    telegraph: Math.max(0.52, (firstKnife ? telegraph * 1.75 : telegraph) - 0.08),
    strike: 0.18,
    react: 0.42,
    age: 0,
    warned: false,
    struck: false,
    resolved: false,
    hit: false,
    grazed: false,
    jumped: false,
    airClear: false,
    peakJump: 0,
    comboIndex: 1,
    comboTotal: 1,
    hold: 0.36,
    paired: true,
    followUp: true,
  });
}

function buildLines(kind: SlashKind, lead: number): Line[] {
  if (kind !== "normal") return [sweepLine(lead)];
  const through = clamp(pos.x, -0.84, 0.84);
  const phase = phases()[phaseIndex];
  return [
    phase.diagonal > rng()
      ? diagonalLine(through, (rng() > 0.5 ? 1 : -1) * (0.18 + rng() * 0.24))
      : verticalLine(through),
  ];
}

function sweepLine(lead: number): Line {
  const box = bounds(tofu);
  // The tofu keeps walking while the sweep is telegraphed. Place the locked
  // line ahead so the blade lands on the far rim and only shaves a strip.
  const travel = speed * lead * ((END_BOARD_Y - START_BOARD_Y) / 300);
  const rim = Math.max(0.024, box.maxY * 0.9);
  const y = clamp(pos.y + rim + travel, 0.08, 0.97);
  return lineFromSegment({ x: -1, y }, { x: 1, y });
}

function verticalLine(u: number): Line {
  return lineFromSegment({ x: u, y: 0 }, { x: u, y: 1 });
}

function diagonalLine(u: number, slope: number): Line {
  return lineFromSegment(
    { x: u - slope * 0.2, y: pos.y - 0.2 },
    { x: u + slope * 0.2, y: pos.y + 0.2 },
  );
}

function resolveSlash(slash: Slash): void {
  slash.resolved = true;
  const airborne = jumpHeight();
  const jumpSafe =
    slash.airClear ||
    jumpClearsSlash(slash.kind, Math.max(airborne, slash.peakJump)) ||
    (slash.kind === "combo" && comboCleared);
  if (jumpSafe && slash.kind === "combo") comboCleared = true;
  const tofuPt = project(pos.x, pos.y);
  const lift = jumpHeight() * stage.clientHeight * 0.17;

  if (slash.kind === "ult") audio.ultHit();
  else if (!jumpSafe) audio.chopBoard(slash.kind === "combo");

  if (jumpSafe) {
    slash.jumped = true;
    dodgeStreak += 1;
    bestDodge = Math.max(bestDodge, dodgeStreak);
    grazeStreak = 0;
    if (slash.kind === "ult") {
      ultDodges += 1;
      localStorage.setItem("doufu-xishi-ult-dodges", String(ultDodges));
      dashLeft = 25;
      spawnFloat("冲刺！", tofuPt.x, tofuPt.y - lift - 62, "#ffe49e", 20);
    }
    audio.perfectJump();
    jumpBtn.classList.add("saved");
    window.setTimeout(() => jumpBtn.classList.remove("saved"), 420);
    spawnRing(tofuPt.x, tofuPt.y - lift, 128, "#ffd884", 5);
    spawnBurst(tofuPt.x, tofuPt.y - lift, 18, "#ffe39c", 200, 120, true);
    spawnFloat(slash.kind === "ult" ? "完美跳避！" : "身法绝了！", tofuPt.x, tofuPt.y - lift - 36, "#ffe49e", 24);
    buzz(18);
    noteProgress();
  } else {
    let hit = false;
    let grazed = false;
    let totalLostPct = 0;
    for (const line of slash.lines) {
      const local = toLocalLine(line);
      const worldPoly = tofu.map((p) => ({ x: p.x + pos.x, y: p.y + pos.y }));
      const split = splitByLine(worldPoly, line);
      const ends = lineEnds(line);
      if (ends) {
        const hitPt = project(ends[1].x, Math.min(ends[1].y, pos.y + 0.08));
        spawnBurst(hitPt.x, hitPt.y, slash.kind === "ult" ? 18 : 10, "#ffbe6b", 190, 260, true);
      }
      if (split) {
        hit = true;
        const before = polygonArea(tofu);
        tofu = split.kept.map((p) => ({ x: p.x - pos.x, y: p.y - pos.y }));
        const lost = before - polygonArea(tofu);
        totalLostPct += (lost / Math.max(startArea, 0.001)) * 100;
        spawnChip(split.chip);
        audio.cut(Math.min(1, (lost / Math.max(startArea, 0.001)) * 4));
        shake = slash.kind === "ult" ? 1.4 : 1.0;
        hitFlash = 1.0;
        hitStop = slash.kind === "ult" ? 0.075 : 0.048;
        squash = -0.32;
        jiggleVel = 1.8;
        recenterTofu();
      } else if (distanceToPolygon(worldPoly, line) < 0.075 || distanceToPolygon(tofu, local) < 0.075) {
        grazed = true;
      }
    }
    slash.hit = hit;
    slash.grazed = grazed;

    if (hit) {
      dodgeStreak = 0;
      grazeStreak = 0;
      if (slash.paired && !slash.followUp) cancelFollowUp = true;
      spawnBurst(tofuPt.x, tofuPt.y - lift, 18, "#fff8eb", 220, 320, false);
      spawnRing(tofuPt.x, tofuPt.y - lift, 80, "#ff7854", 3.5);
      if (totalLostPct >= 1) {
        spawnFloat(`-${totalLostPct.toFixed(1)}%`, tofuPt.x, tofuPt.y - lift - 34, "#ff9e7d", 24);
      }
      buzz(30);
    } else if (grazed) {
      dodgeStreak += 1;
      bestDodge = Math.max(bestDodge, dodgeStreak);
      grazeStreak += 1;
      bestGraze = Math.max(bestGraze, grazeStreak);
      audio.graze(dodgeStreak);
      noteProgress();
      spawnBurst(tofuPt.x, tofuPt.y - lift, 12, "#ffd97d", 170, 90, true);
      spawnRing(tofuPt.x, tofuPt.y - lift, 64, "#ffe296", 2.5);
      spawnFloat(
        dodgeStreak >= 2 ? `擦刀！×${dodgeStreak}` : "惊险擦刀！",
        tofuPt.x,
        tofuPt.y - lift - 32,
        "#ffe7a3",
        20,
      );
      jumpCharge = grazeCharge(jumpCharge);
      syncJumpMeter();
      spawnFloat("蓄力 +", tofuPt.x + 28, tofuPt.y - lift - 8, "#d7f0c2", 15);
      buzz(12);
    } else {
      dodgeStreak += 1;
      bestDodge = Math.max(bestDodge, dodgeStreak);
      grazeStreak = 0;
      noteProgress();
      if (dodgeStreak >= 3) {
        spawnFloat(`连躲 ×${dodgeStreak}`, tofuPt.x, tofuPt.y - lift - 28, "#f7e0b5", 17);
      }
    }
  }

  const lastOfCombo = slash.kind !== "combo" || slash.comboIndex >= slash.comboTotal;
  if (slash.kind === "combo" && lastOfCombo) {
    audio.comboEnd();
    comboCleared = false;
  }
  if (!firstSlashDone && slash.kind === "normal" && (!slash.paired || slash.followUp)) {
    firstSlashDone = true;
    hintEl.classList.add("hidden");
  }
  if (slash.hit) {
    missStreak = 0;
    ultPending = false;
    fireGoal = 0;
    if (lastOfCombo) beginHappy(slash.kind === "ult");
  } else if (slash.paired && !slash.followUp) {
    // The delayed second knife decides whether this hard-mode swing missed.
  } else {
    missStreak += 1;
    fireGoal = Math.min(1, missStreak / fireThreshold());
    audio.ember(fireGoal);
    if (slash.kind === "ult" && lastOfCombo) beginDeflate();
    else if (missStreak >= fireThreshold() && !ultPending) {
      ultPending = true;
      triggerBlast();
    }
  }
}

function beginHappy(big: boolean): void {
  mood = "happy";
  moodT = 0;
  pauseChopLoops();
  say(big ? "这下跑不掉了" : "砍到了");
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
  say("砍空了");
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
}

function toLocalLine(line: Line): Line {
  return { nx: line.nx, ny: line.ny, c: line.c + line.nx * pos.x + line.ny * pos.y };
}

function spawnChip(worldChip: Point[]): void {
  const c = centroid(worldChip);
  const screenPt = project(c.x, c.y);
  const life = lowFx ? 0.48 : 0.85;
  chips.push({
    poly: worldChip.map((p) => ({ x: p.x - c.x, y: p.y - c.y })),
    x: screenPt.x,
    y: screenPt.y,
    vx: (c.x >= pos.x ? 1 : -1) * (95 + rng() * 110),
    vy: -155 - rng() * 90,
    rot: 0,
    vr: (rng() - 0.5) * 9,
    life,
    maxLife: life,
  });
}

function spawnBurst(
  x: number,
  y: number,
  count: number,
  color: string,
  speedMax: number,
  gravity: number,
  glow: boolean,
): void {
  const n = lowFx ? Math.max(4, Math.floor(count * 0.5)) : count;
  for (let i = 0; i < n; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = (0.35 + Math.random() * 0.75) * speedMax;
    const life = 0.28 + Math.random() * 0.34;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 45,
      r: 2 + Math.random() * 3.4,
      color,
      alpha: 1,
      life,
      maxLife: life,
      gravity,
      glow,
    });
  }
}

function spawnRing(x: number, y: number, maxR: number, color: string, lineWidth: number): void {
  rings.push({ x, y, r: 8, maxR, color, life: 0.34, maxLife: 0.34, lineWidth });
}

function spawnFloat(text: string, x: number, y: number, color: string, size: number): void {
  // Stagger nearby popups vertically so heal / damage / graze callouts never overlap.
  let fy = y;
  for (let pass = 0; pass < 4; pass++) {
    const clash = floats.find((f) => f.life > 0.15 && Math.abs(f.x - x) < 72 && Math.abs(f.y - fy) < 28);
    if (!clash) break;
    fy = clash.y - 30;
  }
  fy = Math.max(110, fy);
  floats.push({ text, x, y: fy, vy: -52, color, size, life: 0.84, maxLife: 0.84 });
}

function nudge(du: number): void {
  if (Math.abs(du) < 0.0001) return;
  if (firstSlashDone || elapsed > 4.2) hintEl.classList.add("hidden");
  pos.x += du;
  clampTofu();
  tilt = clamp(tilt + du * 4.5, -0.22, 0.22);
  audio.slide(Math.abs(du) / 0.016);
}

function syncJumpMeter(): void {
  const ready = jumpCharge >= 1;
  jumpMeterFill.style.width = `${Math.round(jumpCharge * 100)}%`;
  jumpBtn.style.setProperty("--charge", jumpCharge.toFixed(3));
  jumpBtn.classList.toggle("cooling", !ready);
  if (jumpLabel) jumpLabel.textContent = ready ? "跳" : "蓄";
}

function triggerBlast(): void {
  blastT = 0.62;
  shake = Math.max(shake, 1.25);
  hitFlash = Math.max(hitFlash, 0.85);
  const heart = project(0, 0.58);
  spawnRing(heart.x, heart.y, 168, "#ffd27a", 6);
  spawnRing(heart.x, heart.y, 112, "#ff6a32", 4);
  spawnBurst(heart.x, heart.y, 28, "#ffb15a", 260, 80, true);
  spawnBurst(heart.x, heart.y - 10, 16, "#fff1c2", 180, 40, true);
  audio.blast();
}

function tryJump(): void {
  if (screen !== "play") return;
  if (!canJump(jumpCharge, jumpT >= 0, landLock > 0)) {
    if (jumpCharge < 1) {
      const pt = project(pos.x, pos.y);
      spawnFloat("蓄力中", pt.x, pt.y - 28, "#f0d7b0", 16);
    }
    return;
  }
  jumpCharge = 0;
  jumpT = 0;
  squash = 0.3;
  jiggleVel = 0;
  if (firstSlashDone || elapsed > 4.2) hintEl.classList.add("hidden");
  jumpBtn.classList.add("hop");
  window.setTimeout(() => jumpBtn.classList.remove("hop"), 280);
  audio.jump();
  const pt = project(pos.x, pos.y);
  spawnBurst(pt.x, pt.y + 4, 10, "#f7e5c6", 90, 160, false);
  spawnRing(pt.x, pt.y, 54, "#ffe7b0", 3);
  spawnFloat("跳！", pt.x, pt.y - 28, "#fff1cf", 20);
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
  const unlocked = awardAchievements(won);
  const key = bestKey();
  if (won) {
    const best = Number(localStorage.getItem(key) || "0");
    if (resultPercent > best) localStorage.setItem(key, resultPercent.toFixed(1));
    refreshBest();
    must("#win-percent").textContent = `${resultPercent.toFixed(1)}%`;
    must("#grade").textContent = gradeFor(resultPercent);
    must("#win-copy").textContent =
      `${difficulty === "hard" ? "难" : "简单"} · 最高连躲 ${bestDodge} 次\n最好 ${bestText()}`;
    must("#win-achieve").textContent = achievementLine(unlocked);
    audio.win();
    setScreen("win");
  } else {
    must("#fail-percent").textContent = `${resultPercent.toFixed(1)}%`;
    must("#fail-copy").textContent =
      `走了 ${Math.floor(resultDistance)} 厘米，还差 ${Math.max(0, Math.ceil(300 - resultDistance))} 厘米\n最高连躲 ${bestDodge} 次`;
    must("#fail-achieve").textContent = achievementLine(unlocked);
    audio.fail();
    setScreen("fail");
  }
}

function gradeFor(percent: number): string {
  return dishName(percent, true);
}

function bestKey(): string {
  return difficulty === "hard" ? "doufu-xishi-best-hard" : "doufu-xishi-best-easy";
}

function refreshBest(): void {
  must("#best-title").textContent = `简单最好 ${readBest("doufu-xishi-best-easy")} · 难最好 ${readBest("doufu-xishi-best-hard")}`;
}

function readOwned(): AchievementId[] {
  try {
    const raw = JSON.parse(localStorage.getItem("doufu-xishi-achievements") || "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((id): id is AchievementId => ACHIEVEMENTS.some((item) => item.id === id));
  } catch {
    return [];
  }
}

function refreshAchievements(): void {
  must("#achieve-title").textContent = `成就 ${readOwned().length}/${ACHIEVEMENTS.length}`;
}

function readUltDodges(): number {
  const value = Number(localStorage.getItem("doufu-xishi-ult-dodges") || "0");
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function readSensitivity(): Sensitivity {
  const value = localStorage.getItem("doufu-xishi-sens");
  return value === "slow" || value === "fast" ? value : "normal";
}

function syncSensitivityButtons(): void {
  for (const button of sensBox.querySelectorAll("button")) {
    button.classList.toggle("on", button.dataset.sens === sensitivity);
  }
}

function runStats(won: boolean) {
  return {
    won,
    percent: won ? resultPercent : currentPercent(),
    bestDodge,
    bestGraze,
    ultDodges,
  };
}

function noteProgress(): void {
  awardAchievements(false);
}

function awardAchievements(won: boolean): AchievementId[] {
  const owned = readOwned();
  const earned = newlyEarned(runStats(won), owned);
  if (earned.length === 0) return [];
  localStorage.setItem("doufu-xishi-achievements", JSON.stringify([...owned, ...earned]));
  refreshAchievements();
  const names = earned.map((id) => ACHIEVEMENTS.find((item) => item.id === id)?.name ?? id);
  achieveToast.textContent = `成就 · ${names.join("、")}`;
  achieveToast.classList.add("show");
  window.setTimeout(() => achieveToast.classList.remove("show"), 1800);
  return earned;
}

function achievementLine(unlocked: AchievementId[]): string {
  const owned = readOwned();
  const names = owned.map((id) => ACHIEVEMENTS.find((item) => item.id === id)?.name ?? id);
  const fresh = unlocked.length > 0 ? `新达成 ${unlocked.map((id) => ACHIEVEMENTS.find((item) => item.id === id)?.name ?? id).join("、")} · ` : "";
  return `${fresh}成就 ${owned.length}/${ACHIEVEMENTS.length}${names.length ? ` · ${names.join("、")}` : ""}`;
}

function isolateHudButton(button: HTMLElement): void {
  button.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
  });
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

  if (screen === "title") {
    drawAmbientMotes(w, h, 0.8);
    return;
  }
  if (screen === "finale") {
    drawFinale(w, h);
    return;
  }
  if (screen !== "play" && screen !== "pause") return;

  ctx.save();
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * 11 * shake, (Math.random() - 0.5) * 8 * shake);
  }
  if (slashes.some((slash) => slash.kind === "ult" && !slash.resolved)) {
    ctx.fillStyle = "rgba(26, 4, 4, 0.34)";
    ctx.fillRect(0, 0, w, h);
  }

  drawAmbientMotes(w, h, 0.48 + fire * 0.4);
  drawPlayBackdrop();
  drawXishi();
  drawBoardEdgeShadow();

  drawBoardFire();
  drawBlast();
  if (rushOn) drawPlate();

  ctx.save();
  path([project(-1, 0), project(1, 0), project(1, 1), project(-1, 1)]);
  ctx.clip();
  for (const slash of slashes) drawSlash(slash);
  ctx.restore();

  drawPickup();
  drawTofu();
  drawTeachArrows();
  for (const chip of chips) drawChip(chip);
  drawRings();
  drawParticles();
  drawFloats();

  if (currentPercent() < 30) drawSteam();
  if (fire > 0.35) {
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.65, w * 0.2, w * 0.5, h * 0.65, Math.max(w, h) * 0.72);
    vig.addColorStop(0, "rgba(255, 80, 20, 0)");
    vig.addColorStop(1, `rgba(180, 32, 12, ${(fire - 0.35) * 0.42})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
  if (hitFlash > 0) {
    ctx.fillStyle = `rgba(255, 240, 224, ${0.24 * hitFlash})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawPlayBackdrop(): void {
  const img = images.play;
  if (!img.complete || img.naturalWidth === 0) return;
  const viewW = stage.clientWidth;
  const viewH = stage.clientHeight;
  const scale = Math.max(viewW / img.naturalWidth, viewH / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  ctx.drawImage(img, (viewW - drawW) / 2, (viewH - drawH) / 2, drawW, drawH);
}

function drawAmbientMotes(w: number, h: number, strength: number): void {
  ctx.save();
  for (const m of motes) {
    const x = m.x * w;
    const y = m.y * h;
    const flicker = 0.75 + Math.sin(ambientT * 2.4 + m.phase) * 0.25;
    ctx.fillStyle = `rgba(255, 220, 152, ${m.alpha * strength * flicker})`;
    ctx.beginPath();
    ctx.arc(x, y, m.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function updatePickup(): void {
  if (pickup) {
    const box = bounds(tofu);
    const inside =
      pickup.x >= pos.x + box.minX - 0.02 &&
      pickup.x <= pos.x + box.maxX + 0.02 &&
      pickup.y >= pos.y + box.minY - 0.02 &&
      pickup.y <= pos.y + box.maxY + 0.03;
    if (!inside) return;
    const pt = project(pickup.x, pickup.y);
    if (pickup.kind === "oil") {
      const now = polygonArea(tofu);
      const target = Math.min(startArea, now + startArea * 0.05);
      tofu = growPolygon(tofu, target);
      clampTofu();
      spawnFloat("香油回血", pt.x, pt.y - 28, "#ffe7b0", 18);
    } else {
      jumpCharge = 1;
      syncJumpMeter();
      spawnFloat("葱花满蓄", pt.x, pt.y - 28, "#d7f0c2", 18);
    }
    spawnBurst(pt.x, pt.y, 12, pickup.kind === "oil" ? "#ffd27a" : "#b7e39a", 140, 80, true);
    pickup = null;
    pickupAt = elapsed + 7.5 + rng() * 4;
    return;
  }
  if (elapsed < pickupAt || distance > 286) return;
  const line = slashes.find((slash) => !slash.resolved)?.lines[0];
  const ends = line ? lineEnds(line) : null;
  const nearY = ends ? (ends[0].y + ends[1].y) / 2 : pos.y + 0.08;
  pickup = {
    kind: rng() > 0.5 ? "oil" : "scallion",
    x: clamp((rng() - 0.5) * 1.2, -0.72, 0.72),
    y: clamp(nearY + 0.05, 0.1, 0.9),
  };
  pickupAt = elapsed + 8;
}

function drawPickup(): void {
  if (!pickup) return;
  const pt = project(pickup.x, pickup.y);
  const bobY = Math.sin(elapsed * 5.2) * 3.5;
  const pulse = 1.15 + Math.sin(elapsed * 6.4) * 0.1;
  ctx.save();
  ctx.translate(pt.x, pt.y + bobY);
  // Crisp outer collectible ring so pickups pop against the dark wood grain
  ctx.strokeStyle =
    pickup.kind === "oil"
      ? `rgba(255, 224, 130, ${0.45 + Math.sin(elapsed * 7) * 0.25})`
      : `rgba(176, 240, 140, ${0.45 + Math.sin(elapsed * 7) * 0.25})`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 2, 30 * pulse, 19 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.scale(pulse, pulse);
  ctx.fillStyle = pickup.kind === "oil" ? "rgba(255, 196, 84, 0.38)" : "rgba(126, 196, 92, 0.38)";
  ctx.beginPath();
  ctx.ellipse(0, 2, 26, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  if (pickup.kind === "oil") {
    ctx.fillStyle = "rgba(168, 104, 22, 0.96)";
    ctx.beginPath();
    ctx.ellipse(0, 1, 18, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 214, 112, 0.95)";
    ctx.beginPath();
    ctx.ellipse(-5, -4, 6, 3.6, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#3f8d38";
    ctx.beginPath();
    ctx.ellipse(-10, -2, 6, 15, -0.45, 0, Math.PI * 2);
    ctx.ellipse(1, -6, 6.4, 16, 0.08, 0, Math.PI * 2);
    ctx.ellipse(12, -1, 5.6, 14, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f7f3e6";
    ctx.fillRect(-9, 8, 18, 5);
  }
  ctx.restore();
}

function drawPlate(): void {
  const left = project(-0.98, 0.9);
  const right = project(0.98, 0.9);
  const near = project(0, 0.84);
  const far = project(0, 0.98);
  const cx = (left.x + right.x) / 2;
  const cy = (near.y + far.y) / 2;
  const rx = Math.max(36, (right.x - left.x) / 2);
  const ry = Math.max(12, Math.abs(near.y - far.y) / 2);
  ctx.save();
  ctx.fillStyle = "rgba(248, 242, 232, 0.42)";
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 250, 242, 0.96)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(196, 168, 122, 0.9)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 3, rx * 0.86, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawTeachArrows(): void {
  if (firstSlashDone || screen !== "play") return;
  const c = project(pos.x, pos.y);
  const lift = jumpHeight() * stage.clientHeight * 0.17;
  const pulse = 0.78 + Math.sin(elapsed * 8) * 0.22;
  ctx.save();
  ctx.globalAlpha = pulse;
  const drawArrow = (x: number, dir: number) => {
    ctx.beginPath();
    ctx.moveTo(x + dir * 18, c.y - lift - 6);
    ctx.lineTo(x - dir * 12, c.y - lift - 22);
    ctx.lineTo(x - dir * 12, c.y - lift + 10);
    ctx.closePath();
    ctx.fillStyle = "rgba(28, 12, 6, 0.72)";
    ctx.fill();
    ctx.save();
    ctx.translate(-dir * 1.5, 0);
    ctx.beginPath();
    ctx.moveTo(x + dir * 15, c.y - lift - 6);
    ctx.lineTo(x - dir * 9, c.y - lift - 18);
    ctx.lineTo(x - dir * 9, c.y - lift + 6);
    ctx.closePath();
    ctx.fillStyle = "#fff4d2";
    ctx.fill();
    ctx.strokeStyle = "rgba(48, 18, 8, 0.95)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  };
  drawArrow(c.x - 62, -1);
  drawArrow(c.x + 62, 1);
  ctx.restore();
}

function drawBoardEdgeShadow(): void {
  const fl = project(-1.18, 1);
  const fr = project(1.18, 1);
  const grad = ctx.createLinearGradient(0, fl.y - 34, 0, fl.y + 20);
  grad.addColorStop(0, "rgba(18, 10, 6, 0)");
  grad.addColorStop(0.55, "rgba(14, 7, 4, 0.68)");
  grad.addColorStop(1, "rgba(14, 7, 4, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(fl.x - 28, fl.y - 34, fr.x - fl.x + 56, 54);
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
  return (difficulty === "hard" ? 1.08 : 0.94) + fire * 0.6;
}

function syncChopRate(): void {
  if (mood !== "chop" || screen !== "play") return;
  const video = activeLoop();
  video.playbackRate = chopRate();
  if (video.paused) void video.play().catch(() => undefined);
}

function readyImage(image: HTMLImageElement): boolean {
  return image.complete && image.naturalWidth > 0;
}

function actorStill(): HTMLImageElement | null {
  const hard = difficulty === "hard";
  if (mood === "happy" && moodT > 0.25) {
    const face = hard ? images.dualHappy : images.chopHappy;
    if (readyImage(face)) return face;
  } else if (mood === "deflate") {
    const face = hard ? images.dualDeflate : images.chopDeflate;
    if (readyImage(face)) return face;
  }
  const poster = hard ? images.dualPoster : images.chopPoster;
  return readyImage(poster) ? poster : null;
}

function drawXishi(): void {
  const stand = project(0, 1);
  const drawH = stage.clientHeight * 0.5;
  const still = actorStill();
  const video = activeLoop();
  const videoReady =
    mood === "chop" && video.readyState >= 2 && video.videoWidth > 0 && videoHasActor(video);
  const srcW = videoReady ? video.videoWidth : (still?.naturalWidth ?? 0);
  const srcH = videoReady ? video.videoHeight : (still?.naturalHeight ?? 0);
  if (srcW <= 0 || srcH <= 0) return;
  const drawW = drawH * (srcW / srcH);
  // Sink slightly deeper behind the board edge to eliminate any gap/seam above the table.
  const bob = mood === "chop" ? Math.sin(elapsed * (difficulty === "hard" ? 7.2 : 6.1)) * 2.2 : 0;
  const x = stand.x - drawW / 2;
  const y = stand.y - drawH * 0.8 + bob;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, stage.clientWidth, stand.y + 2);
  ctx.clip();
  // Never stack the static still underneath the keyed video, or extra arms/cleavers peek through.
  const drewVideo = videoReady && drawKeyedVideo(video, x, y, drawW, drawH);
  if (!drewVideo && still) drawStill(still, x, y, drawW, drawH);
  ctx.restore();
}

function videoHasActor(source: HTMLVideoElement): boolean {
  if (!sampleContext) return true;
  try {
    sampleContext.clearRect(0, 0, sampleCanvas.width, sampleCanvas.height);
    sampleContext.drawImage(source, 0, 0, sampleCanvas.width, sampleCanvas.height);
    const data = sampleContext.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
    let actor = 0;
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const greenScreen = g > 80 && g > r + 24 && g > b + 24;
      if (data[i + 3] > 20 && !greenScreen && r + g + b > 40) actor += 1;
    }
    return actor > 8;
  } catch {
    return false;
  }
}

function drawStill(image: HTMLImageElement, x: number, y: number, w: number, h: number): void {
  ctx.drawImage(image, x, y, w, h);
}

function drawKeyedVideo(source: HTMLVideoElement, x: number, y: number, w: number, h: number): boolean {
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
    const woodFrom = Math.floor(dh * 0.84);
    const fadeFrom = Math.floor(dh * 0.74);
    let opaque = 0;
    for (let i = 0; i < data.length; i += 4) {
      const py = Math.floor(i / 4 / dw);
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxRB = Math.max(r, b);
      if (g > 60 && g > maxRB + 12) {
        const dist = g - maxRB;
        data[i + 3] = dist > 30 ? 0 : Math.max(0, Math.round(255 * (1 - (dist - 12) / 18)));
        data[i + 1] = Math.min(g, maxRB + 4);
      } else if (g > maxRB + 6 && g > 50) {
        data[i + 1] = Math.min(g, maxRB + 3);
      }
      if (py > woodFrom && b < 110 && r < 170 && g < 140 && r + 8 >= g && !(r > 150 && g > 100 && b > 70)) {
        data[i + 3] = 0;
      }
      if (py > fadeFrom) {
        const fade = Math.max(0, 1 - (py - fadeFrom) / Math.max(1, dh * 0.94 - fadeFrom));
        data[i + 3] = Math.round(data[i + 3] * fade);
      }
      if (data[i + 3] > 24) opaque += 1;
    }
    if (opaque < 80) return false;
    keyCtx.putImageData(frame, 0, 0);
    ctx.drawImage(keyCanvas, x, y, w, h);
    return true;
  } catch {
    return false;
  }
}

function drawBlast(): void {
  if (blastT <= 0) return;
  const t = 1 - blastT / 0.62;
  const heart = project(0, 0.58);
  const radius = boardPixelWidth() * (0.18 + t * 0.95);
  ctx.save();
  const flash = ctx.createRadialGradient(heart.x, heart.y, 4, heart.x, heart.y, radius);
  flash.addColorStop(0, `rgba(255, 244, 210, ${0.72 * (1 - t)})`);
  flash.addColorStop(0.28, `rgba(255, 132, 42, ${0.5 * (1 - t)})`);
  flash.addColorStop(1, "rgba(120, 16, 4, 0)");
  ctx.fillStyle = flash;
  ctx.fillRect(0, 0, stage.clientWidth, stage.clientHeight);
  ctx.strokeStyle = `rgba(255, 214, 140, ${0.85 * (1 - t)})`;
  ctx.lineWidth = 8 * (1 - t) + 2;
  ctx.beginPath();
  ctx.arc(heart.x, heart.y, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBoardFire(): void {
  if (fire < 0.02) return;
  const heat = fire;
  const glow = project(0, 0.62);
  const radius = boardPixelWidth() * (0.24 + heat * 0.78);
  const pulse = 0.9 + Math.sin(elapsed * (5.5 + heat * 8)) * 0.1;
  ctx.save();
  path([project(-1, 0), project(1, 0), project(1, 1), project(-1, 1)]);
  ctx.clip();
  ctx.fillStyle = `rgba(128, 28, 8, ${0.04 + heat * 0.22})`;
  ctx.fillRect(0, 0, stage.clientWidth, stage.clientHeight);
  const bloom = ctx.createRadialGradient(glow.x, glow.y, 6, glow.x, glow.y, radius * pulse);
  bloom.addColorStop(0, `rgba(255, 218, 102, ${0.18 + heat * 0.44})`);
  bloom.addColorStop(0.45, `rgba(255, 94, 24, ${0.14 + heat * 0.36})`);
  bloom.addColorStop(1, "rgba(70, 12, 4, 0)");
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, stage.clientWidth, stage.clientHeight);

  const tongues = 5 + Math.round(heat * 10);
  ctx.shadowColor = `rgba(255, 110, 28, ${0.38 + heat * 0.45})`;
  ctx.shadowBlur = 12 + heat * 22;
  for (let i = 0; i < tongues; i += 1) {
    const u = -0.74 + (i / Math.max(1, tongues - 1)) * 1.48;
    const v = 0.32 + ((i * 13) % 9) * 0.06;
    const base = project(u, v);
    const flick = Math.sin(elapsed * (7.5 + i * 0.65) + i * 1.3) * 0.5 + 0.5;
    const swell = 0.3 + heat * 0.96;
    const height = (14 + heat * 124) * swell * (0.7 + flick * 0.45) * (0.55 + v * 0.6);
    const width = (10 + heat * 28) * swell * (0.7 + flick * 0.35);
    const flame = ctx.createRadialGradient(
      base.x,
      base.y - height * 0.35,
      2,
      base.x,
      base.y - height * 0.2,
      Math.max(width, height * 0.55),
    );
    flame.addColorStop(0, `rgba(255, 240, 178, ${0.3 + heat * 0.42})`);
    flame.addColorStop(0.38, `rgba(255, ${Math.round(122 + flick * 64)}, 34, ${0.24 + heat * 0.38})`);
    flame.addColorStop(1, "rgba(180, 32, 8, 0)");
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y - height * 0.38, width * 0.72, height * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  const sparks = Math.round(heat * 12);
  for (let i = 0; i < sparks; i += 1) {
    const rise = (elapsed * (34 + i * 7) + i * 17) % 85;
    const spark = project(-0.55 + ((i * 29) % 110) / 100, 0.4 + ((i * 7) % 8) * 0.055);
    ctx.fillStyle = `rgba(255, 218, 128, ${0.3 + heat * 0.5})`;
    ctx.beginPath();
    ctx.arc(spark.x + Math.sin(elapsed * 5 + i) * 4, spark.y - rise * (0.45 + heat), 1.4 + heat * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSlash(slash: Slash): void {
  if (slash.resolved && slash.followUp && slash.age === 0) return;
  const urgency = slash.hold > 0 ? 0.18 : Math.min(1, slash.age / Math.max(0.001, slash.telegraph));
  const striking = slash.struck && !slash.resolved;
  const strikeT = striking ? clamp((slash.age - slash.telegraph) / slash.strike, 0, 1) : slash.resolved ? 1 : 0;
  for (const line of slash.lines) {
    const ends = lineEnds(line);
    if (!ends) continue;
    const a = project(ends[0].x, ends[0].y);
    const b = project(ends[1].x, ends[1].y);
    if (!slash.struck) {
      const hot = slash.kind === "ult";
      const bandWidth = (hot ? 38 : 26) * (1 - urgency * 0.62) + 8;
      // Outer danger zone band narrowing in as the blade nears impact
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = hot
        ? `rgba(255, 76, 36, ${0.14 + urgency * 0.28})`
        : `rgba(240, 68, 44, ${0.12 + urgency * 0.24})`;
      ctx.lineWidth = bandWidth;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Core pulsing blade line
      ctx.strokeStyle =
        urgency > 0.78
          ? `rgba(255, 232, 196, ${0.7 + urgency * 0.3})`
          : hot
            ? `rgba(255, 92, 48, ${0.65 + urgency * 0.35})`
            : `rgba(242, 74, 52, ${0.6 + urgency * 0.4})`;
      ctx.lineWidth = (hot ? 5.5 : 4) + urgency * 3;
      ctx.setLineDash(urgency > 0.72 ? [] : [14, 10]);
      ctx.lineDashOffset = -elapsed * 110;
      ctx.shadowColor = hot ? "rgba(255, 86, 40, 0.95)" : "rgba(255, 102, 64, 0.9)";
      ctx.shadowBlur = hot ? 24 : 16;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
    if (striking || (slash.resolved && slash.age < slash.telegraph + slash.strike + 0.16)) {
      const fade = slash.resolved ? Math.max(0, 1 - (slash.age - slash.telegraph - slash.strike) / 0.16) : 1;
      const tip = {
        x: a.x + (b.x - a.x) * strikeT,
        y: a.y + (b.y - a.y) * strikeT,
      };
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = `rgba(255, 210, 140, ${0.42 * fade})`;
      ctx.lineWidth = slash.kind === "ult" ? 26 : 16;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 252, 244, ${0.95 * fade})`;
      ctx.lineWidth = slash.kind === "ult" ? 9 : 5.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      ctx.restore();

      if (striking || fade > 0.35) {
        drawBlade(tip.x, tip.y, Math.atan2(b.y - a.y, b.x - a.x), slash.kind === "ult", boardPixelWidth(), fade);
      }
    }
  }
}

function drawBlade(
  x: number,
  y: number,
  angle: number,
  heavy: boolean,
  boardWidth: number,
  alpha = 1,
): void {
  const s = Math.max(0.76, Math.min(1.42, boardWidth / 270)) * (heavy ? 1.28 : 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Subtle drop shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
  ctx.beginPath();
  ctx.ellipse(12 * s, 10 * s, 32 * s, 9 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Riveted hardwood handle
  const handleGrad = ctx.createLinearGradient(-38 * s, -6 * s, -38 * s, 6 * s);
  handleGrad.addColorStop(0, "#7c4c2c");
  handleGrad.addColorStop(0.5, "#59331c");
  handleGrad.addColorStop(1, "#331b0e");
  ctx.fillStyle = handleGrad;
  ctx.beginPath();
  ctx.roundRect(-36 * s, -5.5 * s, 26 * s, 11 * s, 3.5 * s);
  ctx.fill();

  // Brass bolster & rivets
  ctx.fillStyle = "#d9b46e";
  ctx.fillRect(-11 * s, -6 * s, 4 * s, 12 * s);
  ctx.beginPath();
  ctx.arc(-28 * s, 0, 1.8 * s, 0, Math.PI * 2);
  ctx.arc(-18 * s, 0, 1.8 * s, 0, Math.PI * 2);
  ctx.fill();

  // Polished steel cleaver body
  const steelGrad = ctx.createLinearGradient(0, -14 * s, 0, 14 * s);
  steelGrad.addColorStop(0, "#6d7882");
  steelGrad.addColorStop(0.45, "#cfd9e0");
  steelGrad.addColorStop(0.8, "#f3f7fa");
  steelGrad.addColorStop(1, "#9aa6b0");
  ctx.fillStyle = steelGrad;
  ctx.beginPath();
  ctx.moveTo(-7 * s, -9.5 * s);
  ctx.lineTo(44 * s, -13.5 * s);
  ctx.quadraticCurveTo(48 * s, -1 * s, 44 * s, 12.5 * s);
  ctx.lineTo(-7 * s, 12 * s);
  ctx.closePath();
  ctx.fill();

  // Specular cutting edge
  ctx.strokeStyle = "rgba(255, 255, 255, 0.96)";
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(-4 * s, 10.5 * s);
  ctx.lineTo(42 * s, 11 * s);
  ctx.stroke();

  // Top spine glint
  ctx.strokeStyle = "rgba(255, 240, 210, 0.55)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(2 * s, -8.5 * s);
  ctx.lineTo(41 * s, -11.5 * s);
  ctx.stroke();
  ctx.restore();
}

function drawTofu(): void {
  const hop = jumpHeight();
  const wobble = Math.sin(elapsed * 8.5) * (0.002 + (1 - currentPercent() / 100) * 0.004);
  const scaleX = 1 - squash * 0.22;
  const scaleY = 1 + squash * 0.26;
  const rawC = centroid(tofu);

  const localScaled = tofu.map((p) => {
    const dx = (p.x - rawC.x) * scaleX;
    const dy = (p.y - rawC.y) * scaleY;
    return {
      x: rawC.x + dx + tilt * (p.y * 0.6),
      y: rawC.y + dy,
    };
  });

  const ground = localScaled.map((p) => project(p.x + pos.x + wobble, p.y + pos.y));
  const lift = hop * stage.clientHeight * 0.17;
  const top = ground.map((p) => ({ x: p.x, y: p.y - lift }));
  const depth = (14 + (1 - pos.y) * 18) * (1 - hop * 0.25);
  const side = top.map((p) => ({ x: p.x, y: p.y + depth }));

  // Soft ambient occlusion ground shadow
  const shadowCenter = centroid(ground);
  const shadowBox = bounds(ground);
  const shW = Math.max(20, (shadowBox.maxX - shadowBox.minX) * (0.58 - hop * 0.22));
  const shH = Math.max(8, (shadowBox.maxY - shadowBox.minY) * (0.68 - hop * 0.22));
  ctx.save();
  ctx.fillStyle = `rgba(22, 10, 4, ${Math.max(0.12, 0.42 - hop * 0.22)})`;
  ctx.beginPath();
  ctx.ellipse(shadowCenter.x + 2, shadowCenter.y + 8, shW, shH, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Directional shaded 3D sides
  for (let i = 0; i < top.length; i++) {
    const a = top[i];
    const b = top[(i + 1) % top.length];
    const a2 = side[i];
    const b2 = side[(i + 1) % side.length];
    const nx = b.y - a.y;
    const ny = -(b.x - a.x);
    const len = Math.hypot(nx, ny) || 1;
    const light = (nx * -0.5 + ny * -0.86) / len;
    const shade = light > 0.25 ? "#efe3cf" : light > -0.25 ? "#dfd0b7" : "#cbb696";
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.lineTo(a2.x, a2.y);
    ctx.closePath();
    ctx.fill();
  }

  // Top creamy surface
  const c = centroid(top);
  const topBox = bounds(top);
  const pct = currentPercent();
  const lowHp = pct < 26;
  const grad = ctx.createLinearGradient(c.x - 20, topBox.minY, c.x + 24, topBox.maxY);
  grad.addColorStop(0, "#fffefb");
  grad.addColorStop(0.5, "#faf2e4");
  grad.addColorStop(1, "#ebddc5");
  ctx.save();
  if (lowHp) {
    // Keep tiny low-HP tofu unmistakably visible against bright blade flashes and fire
    ctx.shadowColor = `rgba(255, 198, 92, ${0.65 + Math.sin(elapsed * 12) * 0.25})`;
    ctx.shadowBlur = 14;
  }
  ctx.fillStyle = grad;
  path(top);
  ctx.fill();
  ctx.strokeStyle = lowHp ? "rgba(255, 224, 138, 0.98)" : "rgba(255, 253, 248, 0.96)";
  ctx.lineWidth = lowHp ? 3 : 2;
  path(top);
  ctx.stroke();
  ctx.restore();

  // Glossy soy-milk highlight
  const widthPx = topBox.maxX - topBox.minX;
  const heightPx = topBox.maxY - topBox.minY;
  if (widthPx > 22 && heightPx > 8) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
    ctx.beginPath();
    ctx.ellipse(c.x - widthPx * 0.16, c.y - heightPx * 0.18, widthPx * 0.24, Math.max(3, heightPx * 0.18), -0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cute expressive eyes on the front face even when the tofu is slim
  const frontY = topBox.maxY + depth * 0.48;
  if (widthPx > 14 && pct >= 12) {
    const alarmed = slashes.some((s) => !s.resolved && s.telegraph - s.age < 0.45) || fire > 0.65 || lowHp;
    const eyeSpread = Math.min(12, Math.max(3.5, widthPx * 0.19));
    const eyeR = widthPx < 22 ? 1.8 : alarmed ? 2.6 : 2.1;
    ctx.fillStyle = "#3f2818";
    ctx.beginPath();
    ctx.arc(c.x - eyeSpread, frontY, eyeR, 0, Math.PI * 2);
    ctx.arc(c.x + eyeSpread, frontY, eyeR, 0, Math.PI * 2);
    ctx.fill();

    if (widthPx > 22) {
      // Rosy cheeks
      ctx.fillStyle = "rgba(235, 134, 112, 0.45)";
      ctx.beginPath();
      ctx.ellipse(c.x - eyeSpread - 5, frontY + 2.5, 3, 1.8, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + eyeSpread + 5, frontY + 2.5, 3, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sweat drop when scared
    if (alarmed) {
      ctx.fillStyle = "#bfe8ff";
      ctx.beginPath();
      ctx.ellipse(c.x + eyeSpread + 6, frontY - 4 + Math.sin(elapsed * 14) * 1.5, 2, 3.2, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawChip(chip: Chip): void {
  ctx.save();
  ctx.translate(chip.x, chip.y);
  ctx.rotate(chip.rot);
  ctx.globalAlpha = Math.max(0, chip.life / chip.maxLife);
  ctx.fillStyle = "#faf3e6";
  ctx.strokeStyle = "#dfd0b6";
  ctx.lineWidth = 1.2;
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
  ctx.stroke();
  ctx.restore();
}

function drawParticles(): void {
  ctx.save();
  for (const p of particles) {
    const t = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = t * p.alpha;
    ctx.fillStyle = p.color;
    if (p.glow) {
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.4 + 0.6 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRings(): void {
  ctx.save();
  for (const r of rings) {
    const t = Math.max(0, r.life / r.maxLife);
    ctx.globalAlpha = t * 0.85;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.lineWidth * t;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, r.r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFloats(): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const f of floats) {
    const t = Math.max(0, f.life / f.maxLife);
    const age = 1 - t;
    const pop = age < 0.16 ? 0.72 + (age / 0.16) * 0.36 : age < 0.3 ? 1.08 - ((age - 0.16) / 0.14) * 0.08 : 1;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(pop, pop);
    ctx.globalAlpha = Math.min(1, t * 1.45);
    ctx.font = `800 ${f.size}px "PingFang SC", "Noto Sans SC", sans-serif`;
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = "rgba(22, 9, 5, 0.88)";
    ctx.strokeText(f.text, 0, 0);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function drawSteam(): void {
  const c = project(pos.x, pos.y);
  const lift = jumpHeight() * stage.clientHeight * 0.17;
  for (let i = 0; i < 3; i++) {
    const t = (elapsed * 0.7 + i * 0.33) % 1;
    ctx.strokeStyle = `rgba(255, 244, 230, ${0.38 * (1 - t)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(c.x - 10 + i * 10, c.y - lift - 10 - t * 30);
    ctx.quadraticCurveTo(c.x + i * 5, c.y - lift - 26 - t * 30, c.x - 5 + i * 12, c.y - lift - 40 - t * 30);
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
    ctx.fillStyle = "rgba(255, 244, 230, 0.92)";
    ctx.font = "700 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("哎呀！", w / 2, h * 0.18);
  }
  if (finaleT > 3.3) {
    for (let i = 0; i < 5; i++) {
      const t = (finaleT - 3.3 + i * 0.18) % 1.1;
      ctx.fillStyle = `rgba(218, 52, 66, ${0.88 - t * 0.6})`;
      drawHeart(w * (0.42 + i * 0.04), h * (0.42 - t * 0.18), 10 + i);
    }
  }
  ctx.fillStyle = "rgba(246, 239, 228, 0.85)";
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
    if (Math.abs(line.ny) >= Math.abs(line.nx) && Math.abs(line.ny) > 1e-4) {
      const y = -line.c / line.ny;
      if (y < 0 || y > 1) return null;
      return [
        { x: -1, y },
        { x: 1, y },
      ];
    }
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
  if (Math.abs(line.ny) >= Math.abs(line.nx)) pts.sort((p, q) => p.x - q.x);
  else pts.sort((p, q) => p.y - q.y);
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
  const bg = won ? images.kiss : images.fail;
  const copy = challengeCopy(won, resultPercent, resultDistance, difficulty === "hard");
  g.drawImage(bg, 0, 0, 720, 1280);
  g.fillStyle = "rgba(16, 10, 8, 0.72)";
  g.fillRect(0, 760, 720, 520);
  g.fillStyle = "#f6efe4";
  g.textAlign = "left";
  g.font = "700 52px sans-serif";
  g.fillText("豆腐西施", 48, 840);
  g.font = "700 84px sans-serif";
  g.fillText(`${resultPercent.toFixed(1)}%`, 48, 940);
  g.font = "28px sans-serif";
  g.fillText(dishName(resultPercent, won), 48, 990);
  g.font = "24px sans-serif";
  g.fillText(
    `${difficulty === "hard" ? "难 · 双刀" : "简单 · 单刀"} · 最高连躲 ${bestDodge} 次`,
    48,
    1034,
  );
  g.font = "22px sans-serif";
  wrapText(g, copy, 48, 1080, 430, 30);
  g.font = "20px sans-serif";
  g.fillStyle = "#f0d7b0";
  g.fillText("扫码来躲菜刀", 48, 1208);
  g.fillText(PLAY_URL.replace("https://", ""), 48, 1238);

  try {
    const qrUrl = await QRCode.toDataURL(PLAY_URL, {
      margin: 1,
      width: 168,
      color: { dark: "#2a160f", light: "#f6efe4" },
    });
    const qr = await loadShareImage(qrUrl);
    g.fillStyle = "#f6efe4";
    g.fillRect(512, 1048, 168, 168);
    g.drawImage(qr, 512, 1048, 168, 168);
  } catch {
    // The poster still carries the address if the code cannot be drawn.
  }

  const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, "image/png"));
  if (!blob) return;
  const file = new File([blob], "doufu-xishi.png", { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "豆腐西施", text: `${copy} ${PLAY_URL}` });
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

function wrapText(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): void {
  let line = "";
  let cursor = y;
  for (const char of text) {
    const next = line + char;
    if (g.measureText(next).width > maxWidth && line) {
      g.fillText(line, x, cursor);
      line = char;
      cursor += lineHeight;
    } else {
      line = next;
    }
  }
  if (line) g.fillText(line, x, cursor);
}

function loadShareImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("qr"));
    img.src = src;
  });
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

function loadImage(src: string, fallback?: string, retries = 2): HTMLImageElement {
  const img = new Image();
  let left = retries;
  let usedFallback = false;
  img.addEventListener("error", () => {
    if (!usedFallback && fallback) {
      usedFallback = true;
      img.src = fallback;
      return;
    }
    if (left <= 0) return;
    left -= 1;
    window.setTimeout(() => {
      img.src = `${usedFallback && fallback ? fallback : src}?retry=${retries - left}`;
    }, 600);
  });
  img.src = src;
  return img;
}

function makeLoop(src: string): HTMLVideoElement {
  const video = document.createElement("video");
  video.className = "chop-loop";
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
    jumpCharge: Number(jumpCharge.toFixed(3)),
    mood,
    fire: Number(fire.toFixed(3)),
    missStreak,
    dodgeStreak,
    ultPending,
    dashLeft,
    firstSlashDone,
    pickup,
    rushOn,
    lines: slashes
      .filter((slash) => !slash.resolved)
      .flatMap((slash) => slash.lines.map((line) => ({ ...line, kind: slash.kind }))),
  });
}
