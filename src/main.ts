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

type Screen = "title" | "play" | "pause" | "fail" | "win";

type Slash = {
  lines: Line[];
  telegraph: number;
  age: number;
  invisible: boolean;
  warned: boolean;
  resolved: boolean;
  flash: number;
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
  cuts: number;
  invisible: number;
  diagonal: number;
};

const PHASES: Phase[] = [
  { name: "先看刀线", until: 50, interval: 1.45, telegraph: 0.95, cuts: 1, invisible: 0, diagonal: 0 },
  { name: "刀加快了", until: 100, interval: 1.12, telegraph: 0.66, cuts: 1, invisible: 0, diagonal: 0.25 },
  { name: "双刀交错", until: 150, interval: 1.2, telegraph: 0.74, cuts: 2, invisible: 0, diagonal: 0.7 },
  { name: "闷刀", until: 200, interval: 1.02, telegraph: 0.58, cuts: 1, invisible: 0.5, diagonal: 0.35 },
  { name: "连刀", until: 250, interval: 0.78, telegraph: 0.46, cuts: 1, invisible: 0.18, diagonal: 0.45 },
  { name: "满案快刀", until: 300, interval: 0.7, telegraph: 0.42, cuts: 3, invisible: 0.12, diagonal: 0.8 },
];

const BOARD = {
  nearLeft: { x: 0.245, y: 0.918 },
  nearRight: { x: 0.84, y: 0.918 },
  farLeft: { x: 0.432, y: 0.568 },
  farRight: { x: 0.572, y: 0.568 },
};

const EDGE = 0.9;

const BEST_KEY = "doufu-xishi-best";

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
        <div class="hint" id="hint">左右滑动，躲开刀线</div>
      </div>
      <button class="icon-btn mute-float" id="mute-title" type="button">声音</button>
      <section class="screen title-screen show" id="title">
        <div class="brand">
          <h1>豆腐西施</h1>
          <p>豆腐自己往前走。<br>左右滑动，躲开帮工的菜刀。<br>走到柜台时，看还能剩几成。</p>
        </div>
        <div class="actions">
          <p class="best" id="best-title">本机最好成绩：还没有</p>
          <button class="primary" id="start" type="button">开始</button>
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
const hintEl = must("#hint");
const muteBtn = must<HTMLButtonElement>("#mute");
const muteTitleBtn = must<HTMLButtonElement>("#mute-title");

const audio = new WorkshopAudio();
const images = {
  title: loadImage("/art/title.jpg"),
  play: loadImage("/art/play.jpg"),
  fail: loadImage("/art/fail.jpg"),
  win: loadImage("/art/win.jpg"),
};

const params = new URLSearchParams(location.search);
const fast = params.get("fast") === "1";
const runSeconds = fast ? 14 : 60;
const speed = 300 / runSeconds;

let screen: Screen = "title";
let tofu = starterTofu();
let startArea = polygonArea(tofu);
let pos = { x: 0, y: 0.16 };
let distance = 0;
let slashes: Slash[] = [];
let chips: Chip[] = [];
let spawnAt = 1.1;
let elapsed = 0;
let phaseIndex = 0;
let bannerTimer = 0;
let shake = 0;
let freeze = 0;
let hitFlash = 0;
let dodgeBias = 0;
let lastMoveDir = 0;
let seed = 1;
let rng = mulberry32(1);
let pointerId: number | null = null;
let lastPointerX = 0;
let keys = { left: false, right: false };
let lowFx = false;
let fpsWindow = 0;
let fpsFrames = 0;
let lastTs = 0;
let resultPercent = 100;
let resultDistance = 0;

stage.style.backgroundImage = "url(/art/title.jpg)";
hud.classList.add("hidden");
refreshBest();
resize();
window.addEventListener("resize", resize);
requestAnimationFrame(frame);

must("#start").addEventListener("click", () => {
  void begin();
});
must("#resume").addEventListener("click", () => setScreen("play"));
must("#retry-fail").addEventListener("click", () => {
  void begin();
});
must("#retry-win").addEventListener("click", () => {
  void begin();
});
must("#share-fail").addEventListener("click", () => {
  void shareResult(false);
});
must("#share-win").addEventListener("click", () => {
  void shareResult(true);
});
muteBtn.addEventListener("click", toggleMute);
muteTitleBtn.addEventListener("click", toggleMute);

stage.addEventListener("pointerdown", (event) => {
  if (screen !== "play") return;
  pointerId = event.pointerId;
  lastPointerX = event.clientX;
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener("pointermove", (event) => {
  if (screen !== "play" || pointerId !== event.pointerId) return;
  const boardWidth = boardPixelWidth();
  const du = ((event.clientX - lastPointerX) / Math.max(80, boardWidth)) * 2;
  lastPointerX = event.clientX;
  nudge(du);
});
stage.addEventListener("pointerup", endPointer);
stage.addEventListener("pointercancel", endPointer);

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") keys.left = true;
  if (event.key === "ArrowRight") keys.right = true;
});
window.addEventListener("keyup", (event) => {
  if (event.key === "ArrowLeft") keys.left = false;
  if (event.key === "ArrowRight") keys.right = false;
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && screen === "play") setScreen("pause");
});

async function begin(): Promise<void> {
  await audio.unlock();
  resetRun();
  setScreen("play");
  audio.startMusic();
  showBanner(PHASES[0].name);
}

function resetRun(): void {
  tofu = starterTofu();
  startArea = polygonArea(tofu);
  pos = { x: 0, y: 0.16 };
  distance = 0;
  slashes = [];
  chips = [];
  spawnAt = 1.05;
  elapsed = 0;
  phaseIndex = 0;
  shake = 0;
  freeze = 0;
  hitFlash = 0;
  dodgeBias = 0;
  lastMoveDir = 0;
  seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  rng = mulberry32(seed || 1);
  audio.setPhase(0);
  hintEl.classList.remove("hidden");
}

function setScreen(next: Screen): void {
  screen = next;
  stage.dataset.screen = next;
  titleEl.classList.toggle("show", next === "title");
  pauseEl.classList.toggle("show", next === "pause");
  failEl.classList.toggle("show", next === "fail");
  winEl.classList.toggle("show", next === "win");
  hud.classList.toggle("hidden", next !== "play" && next !== "pause");
  muteTitleBtn.classList.toggle("hidden", next === "play" || next === "pause");
  const bg =
    next === "fail" ? "/art/fail.jpg" : next === "win" ? "/art/win.jpg" : next === "title" ? "/art/title.jpg" : "/art/play.jpg";
  stage.style.backgroundImage = `url(${bg})`;
  if (next !== "play") audio.stopMusic();
  if (next === "play") audio.startMusic();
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
  draw();
  requestAnimationFrame(frame);
}

function update(dt: number): void {
  if (freeze > 0) {
    freeze -= dt;
    return;
  }
  elapsed += dt;
  distance = Math.min(300, elapsed * speed);
  pos.y = 0.16 + (distance / 300) * 0.7;

  const nextPhase = Math.min(5, Math.floor(distance / 50));
  if (nextPhase !== phaseIndex && distance < 300) {
    phaseIndex = nextPhase;
    audio.setPhase(phaseIndex);
    audio.phaseBell();
    showBanner(PHASES[phaseIndex].name);
  }

  let keyDir = 0;
  if (keys.left) keyDir -= 1;
  if (keys.right) keyDir += 1;
  if (keyDir !== 0) nudge(keyDir * 1.35 * dt);

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) bannerEl.classList.remove("show");
  }
  if (elapsed > 2.4) hintEl.classList.add("hidden");
  if (shake > 0) shake = Math.max(0, shake - dt * 8);
  if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt * 3);

  if (elapsed >= spawnAt && distance < 292) {
    spawnSlash();
    spawnAt = elapsed + PHASES[phaseIndex].interval * (fast ? 0.72 : 1);
  }

  for (const slash of slashes) {
    slash.age += dt;
    if (!slash.warned && slash.age > 0.02) {
      slash.warned = true;
      audio.warn();
    }
    if (!slash.resolved && slash.age >= slash.telegraph) resolveSlash(slash);
    if (slash.resolved) slash.flash = Math.max(0, slash.flash - dt * 4);
  }
  slashes = slashes.filter((slash) => !slash.resolved || slash.flash > 0);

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

  if (percent < 10) {
    finish(false);
    return;
  }
  if (distance >= 300) finish(true);
}

function spawnSlash(): void {
  const phase = PHASES[phaseIndex];
  const invisible = rng() < phase.invisible;
  const lines: Line[] = [];
  const half = Math.max(0.05, extentX());
  const through = clamp(pos.x + dodgeBias * 0.04, -0.72, 0.72);
  if (phase.cuts === 1) {
    lines.push(phase.diagonal > rng() ? diagonalLine(through, (rng() > 0.5 ? 1 : -1) * (0.22 + rng() * 0.28)) : verticalLine(through));
  } else if (phase.cuts === 2) {
    const side = through > 0 ? -1 : 1;
    lines.push(verticalLine(through));
    lines.push(diagonalLine(clamp(through + side * (half * 2 + 0.28), -0.82, 0.82), side * 0.32));
  } else {
    const blockSide = through >= 0 ? 1 : -1;
    lines.push(verticalLine(through));
    lines.push(verticalLine(clamp(through + blockSide * (half * 2 + 0.26), -0.92, 0.92)));
    lines.push(diagonalLine(clamp(through + blockSide * (half * 2 + 0.48), -0.94, 0.94), blockSide * 0.25));
  }
  slashes.push({
    lines,
    telegraph: phase.telegraph * (fast ? 0.85 : 1),
    age: 0,
    invisible,
    warned: false,
    resolved: false,
    flash: 0,
  });
}

function verticalLine(u: number): Line {
  return lineFromSegment({ x: u, y: 0 }, { x: u, y: 1 });
}

function diagonalLine(u: number, slope: number): Line {
  return lineFromSegment({ x: u - slope * 0.2, y: pos.y - 0.2 }, { x: u + slope * 0.2, y: pos.y + 0.2 });
}

function resolveSlash(slash: Slash): void {
  slash.resolved = true;
  slash.flash = 1;
  audio.whoosh(true);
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
      freeze = 0.07;
      hitFlash = 1;
      recenterTofu();
    } else if (distanceToPolygon(worldPoly, line) < 0.05 || distanceToPolygon(tofu, local) < 0.05) {
      grazed = true;
    }
  }
  if (!hit && grazed) {
    audio.graze();
    buzz(12);
  } else if (hit) {
    buzz(28);
  }
  if (!hit && Math.abs(lastMoveDir) > 0) {
    dodgeBias = dodgeBias * 0.65 + lastMoveDir * 0.35;
  }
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
  const before = pos.x;
  pos.x += du;
  clampTofu();
  const dir = Math.sign(pos.x - before);
  if (dir !== 0) lastMoveDir = dir;
  audio.slide(Math.abs(du) / 0.016);
}

function recenterTofu(): void {
  const c = centroid(tofu);
  tofu = tofu.map((p) => ({ x: p.x - c.x, y: p.y - c.y }));
  pos.x += c.x;
  clampTofu();
}

function clampTofu(): void {
  const box = bounds(tofu);
  const minCenter = -EDGE - box.minX;
  const maxCenter = EDGE - box.maxX;
  pos.x = clamp(pos.x, minCenter, maxCenter);
}

function extentX(): number {
  const box = bounds(tofu);
  return Math.max(Math.abs(box.minX), Math.abs(box.maxX));
}

function currentPercent(): number {
  return (polygonArea(tofu) / startArea) * 100;
}

function finish(won: boolean): void {
  resultPercent = currentPercent();
  resultDistance = distance;
  if (won) {
    const best = Number(localStorage.getItem(BEST_KEY) || "0");
    if (resultPercent > best) localStorage.setItem(BEST_KEY, resultPercent.toFixed(1));
    refreshBest();
    must("#win-percent").textContent = `${resultPercent.toFixed(1)}%`;
    must("#grade").textContent = gradeFor(resultPercent);
    must("#win-copy").textContent = `豆腐撞上了柜台。本机最好 ${bestText()}`;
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

function refreshBest(): void {
  must("#best-title").textContent = `本机最好成绩：${bestText()}`;
}

function bestText(): string {
  const best = localStorage.getItem(BEST_KEY);
  return best ? `${best}%` : "还没有";
}

function showBanner(text: string): void {
  bannerEl.textContent = text;
  bannerEl.classList.add("show");
  bannerTimer = 1.3;
}

function draw(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) resize();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (screen !== "play" && screen !== "pause") return;

  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * 8 * shake, (Math.random() - 0.5) * 6 * shake);

  ctx.save();
  path([project(-1, 0), project(1, 0), project(1, 1), project(-1, 1)]);
  ctx.clip();
  for (const slash of slashes) drawSlash(slash);
  ctx.restore();
  for (const chip of chips) drawChip(chip);
  drawTofu();
  if (currentPercent() < 28) drawSteam();
  if (hitFlash > 0) {
    ctx.fillStyle = `rgba(255, 236, 220, ${0.16 * hitFlash})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawSlash(slash: Slash): void {
  const urgency = Math.min(1, slash.age / Math.max(0.001, slash.telegraph));
  for (const line of slash.lines) {
    const ends = lineEnds(line);
    if (!ends) continue;
    const a = project(ends[0].x, ends[0].y);
    const b = project(ends[1].x, ends[1].y);
    if (!slash.resolved) {
      if (slash.invisible) {
        const cue = project(0.42, 0.34);
        ctx.fillStyle = `rgba(255, 214, 170, ${0.25 + urgency * 0.55})`;
        ctx.beginPath();
        ctx.arc(cue.x + stage.clientWidth * 0.18, cue.y, 10 + urgency * 8, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.strokeStyle = `rgba(214, 62, 46, ${0.55 + urgency * 0.45})`;
      ctx.lineWidth = 5 + urgency * 4;
      ctx.shadowColor = "rgba(255, 92, 64, 0.9)";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else if (slash.flash > 0) {
      ctx.strokeStyle = `rgba(255, 248, 240, ${slash.flash})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
}

function drawTofu(): void {
  const wobble = Math.sin(elapsed * 9) * (0.003 + (1 - currentPercent() / 100) * 0.005);
  const top = tofu.map((p) => project(p.x + pos.x + wobble, p.y + pos.y));
  const depth = 10 + (1 - pos.y) * 16;
  const side = top.map((p) => ({ x: p.x, y: p.y + depth }));
  const shadow = side.map((p) => ({ x: p.x + 4, y: p.y + 6 }));

  ctx.fillStyle = "rgba(28, 14, 8, 0.32)";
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
  for (let i = 0; i < 3; i++) {
    const t = (elapsed * 0.7 + i * 0.3) % 1;
    ctx.strokeStyle = `rgba(255, 244, 230, ${0.35 * (1 - t)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x - 8 + i * 8, c.y - 10 - t * 28);
    ctx.quadraticCurveTo(c.x + i * 4, c.y - 24 - t * 28, c.x - 4 + i * 10, c.y - 36 - t * 28);
    ctx.stroke();
  }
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
  const bg = await (won ? images.win : images.fail);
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
  g.fillText("左右滑动，看你能剩几成", 360, 1170);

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
  img.src = src;
  return img;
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
void Promise.all(Object.values(images).map((img) => img.decode().catch(() => undefined)));

if (params.get("debug") === "1") {
  (window as Window & { __doufu?: () => unknown }).__doufu = () => ({
    screen,
    x: pos.x,
    y: pos.y,
    percent: currentPercent(),
    distance,
    lines: slashes
      .filter((slash) => !slash.resolved)
      .flatMap((slash) => slash.lines.map((line) => ({ ...line, invisible: slash.invisible }))),
  });
}
