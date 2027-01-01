// douyin/src/art.ts
var BASE = "assets/";
var SCENES = {
  play: `${BASE}art/play.jpg`,
  title: `${BASE}art/title.jpg`,
  fail: `${BASE}art/fail.jpg`,
  smash: `${BASE}art/end-smash.jpg`,
  rub: `${BASE}art/end-rub.jpg`,
  hearts: `${BASE}art/end-hearts.jpg`,
  kiss: `${BASE}art/end-kiss.jpg`
};
var POSES = [
  "idle",
  "windup",
  "slam",
  "sweep",
  "rage",
  "laugh",
  "tired",
  "splat",
  "dual-idle",
  "dual-windup",
  "dual-slam",
  "dual-sweep"
];
var SPRITES = ["bean", "gold", "oil", "scallion", "bowl", "pin", "cleaver"];
function drawable(image) {
  return image.complete && image.naturalWidth > 0;
}
function loadArt(onProgress) {
  let done = 0;
  const needed = [];
  const total = 1 + POSES.length + SPRITES.length;
  const need = (src) => {
    const image = new Image();
    needed.push(
      fetchImage(image, src).then(() => {
        done += 1;
        onProgress(done, total);
      })
    );
    return image;
  };
  const later = (src) => {
    const image = new Image();
    void fetchImage(image, src).catch(() => void 0);
    return image;
  };
  const poses = Object.fromEntries(POSES.map((name) => [name, need(`${BASE}art/pose-${name}.png`)]));
  const sprites = Object.fromEntries(SPRITES.map((name) => [name, need(`${BASE}art/item-${name}.png`)]));
  const art = {
    play: need(SCENES.play),
    title: later(SCENES.title),
    fail: later(SCENES.fail),
    smash: later(SCENES.smash),
    rub: later(SCENES.rub),
    hearts: later(SCENES.hearts),
    kiss: later(SCENES.kiss),
    poses,
    sprites
  };
  return { art, ready: Promise.all(needed).then(() => void 0) };
}
function fetchImage(image, src, retries = 3) {
  return new Promise((resolve, reject) => {
    let left = retries;
    image.onload = () => {
      image.decode().then(resolve, () => resolve());
    };
    image.onerror = () => {
      if (left <= 0) {
        reject(new Error(src));
        return;
      }
      left -= 1;
      window.setTimeout(() => {
        image.src = `${src}?retry=${retries - left}`;
      }, 500);
    };
    image.src = src;
  });
}

// douyin/file-audio.js
var WorkshopFileAudio = class {
  constructor(play) {
    this.play = play;
    this.muted = false;
    this.hard = false;
    this.phase = 0;
    this.rush = false;
    this.tense = false;
    this.blades = 0;
    this.fire = 0;
    this.musicOn = false;
    this.startedAt = 0;
    this.lastSlideAt = 0;
    this.currentBgm = "";
  }
  async unlock() {
    this.play.unlock?.();
  }
  setMuted(muted) {
    this.muted = muted;
    this.play.setMuted?.(muted);
    if (muted) this.play.stopBgm?.();
    else if (this.musicOn) this.syncBgm(true);
  }
  startMusic() {
    this.musicOn = true;
    this.startedAt = this.now();
    this.syncBgm(true);
  }
  stopMusic() {
    this.musicOn = false;
    this.tense = false;
    this.rush = false;
    this.play.stopBgm?.();
    this.currentBgm = "";
  }
  setMood(hard, phase, fire = 0) {
    this.hard = hard;
    this.phase = phase;
    this.fire = Math.max(0, Math.min(1, fire));
    if (this.musicOn) this.syncBgm();
  }
  setRush(on) {
    this.rush = on;
    if (this.musicOn) this.syncBgm();
  }
  setBlades(count) {
    this.blades = count;
    if (this.musicOn) this.syncBgm();
  }
  sixteenth() {
    const bpm = (this.hard ? 126 : 112) + this.phase * 8 + (this.rush ? 14 : 0);
    return 60 / bpm / 4;
  }
  wait(lead) {
    if (!this.musicOn) return 0;
    const eighth = this.sixteenth() * 2;
    const elapsed = (this.now() - this.startedAt) / 1e3;
    const target = elapsed + lead;
    const base = Math.floor(elapsed / eighth) * eighth;
    return Math.max(0, base + Math.ceil((target - base) / eighth - 1e-6) * eighth - target);
  }
  blade(index, of, lands, pan, ult = false) {
    const delay = Math.max(0, lands) * 1e3;
    const fire = () => {
      if (ult) this.sfx("blade-ult");
      else if (of <= 1) this.sfx("blade-1");
      else if (of === 2) this.sfx(index === 0 ? "blade-2a" : "blade-2b");
      else this.sfx(index === 0 ? "blade-3a" : index === of - 1 ? "blade-3c" : "blade-3b");
    };
    if (delay < 16) fire();
    else setTimeout(fire, delay);
  }
  duck() {
  }
  setTense(on) {
    this.tense = on;
    if (this.musicOn) this.syncBgm(true);
  }
  slide(speed) {
    if (speed < 0.14) return;
    const now = this.now();
    if (now - this.lastSlideAt < 55) return;
    this.lastSlideAt = now;
    this.sfx("slide");
  }
  warn(heavy = false) {
    this.sfx(heavy ? "warn-heavy" : "warn");
  }
  whoosh(strong = false) {
    this.sfx(strong ? "whoosh-strong" : "whoosh");
  }
  chopBoard(heavy = false) {
    this.sfx(heavy ? "chop-heavy" : "chop");
  }
  cut() {
    this.sfx("cut");
  }
  graze(streak2 = 1) {
    this.sfx("graze-" + Math.min(7, Math.max(1, streak2)));
  }
  perfectJump() {
    this.sfx("perfect-jump");
  }
  jump() {
    this.sfx("jump");
  }
  land() {
    this.sfx("land");
  }
  phaseBell() {
    this.sfx("phase-bell");
  }
  laugh(big = false) {
    this.sfx(big ? "laugh-big" : "laugh");
  }
  blast() {
    this.sfx("blast");
  }
  rage() {
    this.sfx("rage");
  }
  bean(chain) {
    this.sfx("bean-" + Math.min(8, Math.max(1, chain)));
  }
  gold() {
    this.sfx("gold");
  }
  treat() {
    this.sfx("treat");
  }
  aromaFull() {
    this.sfx("aroma-full");
  }
  leap() {
    this.sfx("leap");
  }
  splat() {
    this.sfx("splat");
  }
  slap() {
    this.sfx("slap");
  }
  shieldBreak() {
    this.sfx("shield-break");
  }
  pinRoll() {
    this.sfx("pin-roll");
  }
  pinHit() {
    this.sfx("pin-hit");
  }
  lock() {
    this.sfx("lock");
  }
  taunt() {
    this.sfx("taunt");
  }
  star(index) {
    this.sfx("star-" + Math.min(2, Math.max(0, index)));
  }
  tap() {
    this.sfx("tap");
  }
  ember() {
    this.sfx("ember");
  }
  deflate() {
    this.sfx("deflate");
  }
  comboWarn() {
    this.sfx("combo-warn");
  }
  ultWarn() {
    this.setTense(true);
    this.sfx("ult-warn");
  }
  ultHit() {
    this.sfx("ult-hit");
    this.setTense(false);
  }
  smash() {
    this.sfx("smash");
  }
  kiss() {
    this.sfx("kiss");
  }
  fail() {
    this.stopMusic();
    this.sfx("fail");
  }
  win() {
    this.stopMusic();
    this.sfx("win");
  }
  bgmName() {
    if (this.tense) return "bgm-tense";
    const band = this.blades >= 8 ? 8 : this.blades >= 3 ? 3 : 0;
    return `bgm-${this.hard ? "hard" : "easy"}-p${Math.max(0, Math.min(2, this.phase))}${this.rush ? "-rush" : ""}-b${band}`;
  }
  syncBgm(force = false) {
    if (!this.musicOn || this.muted) return;
    const name = this.bgmName();
    if (!force && name === this.currentBgm) return;
    this.currentBgm = name;
    this.play.bgm(name);
  }
  sfx(name) {
    if (this.muted) return;
    this.play.sfx(name);
  }
  now() {
    return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  }
};

// douyin/src/audio.ts
function htmlPlayer() {
  let bgm = null;
  const pool = /* @__PURE__ */ new Map();
  const src = (name) => `assets/audio/${name}.mp3`;
  return {
    unlock() {
      if (!bgm) {
        bgm = new Audio();
        bgm.loop = true;
        bgm.preload = "auto";
      }
    },
    setMuted(muted) {
      if (bgm) bgm.muted = muted;
      for (const el of pool.values()) el.muted = muted;
    },
    bgm(name) {
      this.unlock?.();
      if (!bgm) return;
      const next = src(name);
      if (!bgm.src.endsWith(next)) bgm.src = next;
      void bgm.play().catch(() => void 0);
    },
    sfx(name) {
      let el = pool.get(name);
      if (!el) {
        el = new Audio(src(name));
        pool.set(name, el);
      }
      el.currentTime = 0;
      void el.play().catch(() => void 0);
    },
    stopBgm() {
      bgm?.pause();
    }
  };
}
var WorkshopAudio = class extends WorkshopFileAudio {
  constructor() {
    super(htmlPlayer());
  }
};

// douyin/src/blade.ts
var STEEL = "146, 206, 255";
var EMBER = "255, 92, 40";
var GOLD = "255, 206, 120";
var cache = /* @__PURE__ */ new Map();
function streak(color) {
  const cached = cache.get(color);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 48;
  const g = canvas.getContext("2d");
  if (g) {
    for (let x = 0; x < 256; x += 1) {
      const k = Math.sin(Math.PI * (x + 0.5) / 256) ** 0.7;
      const half = 24 * (0.12 + 0.88 * k);
      const fill = g.createLinearGradient(0, 24 - half, 0, 24 + half);
      fill.addColorStop(0, `rgba(${color}, 0)`);
      fill.addColorStop(0.32, `rgba(${color}, ${0.2 * k})`);
      fill.addColorStop(0.5, `rgba(${color}, ${k})`);
      fill.addColorStop(0.68, `rgba(${color}, ${0.2 * k})`);
      fill.addColorStop(1, `rgba(${color}, 0)`);
      g.fillStyle = fill;
      g.fillRect(x, 24 - half, 1, half * 2);
    }
  }
  cache.set(color, canvas);
  return canvas;
}
function beam(ctx, a, b, width, color, alpha) {
  if (alpha <= 0.01 || width <= 0.2) return;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  ctx.globalAlpha = Math.min(1, alpha);
  const halo = width * 7;
  ctx.drawImage(streak(color), 0, -halo / 2, length, halo);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(length * 0.5, -width, length, 0);
  ctx.quadraticCurveTo(length * 0.5, width, 0, 0);
  ctx.fill();
  ctx.restore();
}
function crescent(ctx, c, r, end, span, thick, color, alpha) {
  if (alpha <= 0.01) return;
  const steps = 14;
  const shape = (w) => {
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const a = end - span + span * i / steps;
      ctx.lineTo(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
    }
    for (let i = steps; i >= 0; i -= 1) {
      const a = end - span + span * i / steps;
      const inner = r - w * (i / steps) ** 1.4;
      ctx.lineTo(c.x + Math.cos(a) * inner, c.y + Math.sin(a) * inner);
    }
    ctx.closePath();
    ctx.fill();
  };
  ctx.globalAlpha = Math.min(1, alpha * 0.55);
  ctx.fillStyle = `rgb(${color})`;
  shape(thick);
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = "#ffffff";
  shape(thick * 0.34);
}
function scatter(seed, i) {
  const v = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

// douyin/src/geometry.ts
var EPS = 1e-5;
function polygonArea(poly) {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}
function centroid(poly) {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  const n = Math.max(1, poly.length);
  return { x: x / n, y: y / n };
}
function signedDistance(line, p) {
  return line.nx * p.x + line.ny * p.y + line.c;
}
function lineFromSegment(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  return { nx, ny, c: -(nx * a.x + ny * a.y) };
}
function clipHalfPlane(poly, line, keepPositive) {
  if (poly.length === 0) return [];
  const inside = (p) => {
    const d = signedDistance(line, p);
    return keepPositive ? d >= -EPS : d <= EPS;
  };
  const intersect = (a, b) => {
    const da = signedDistance(line, a);
    const db = signedDistance(line, b);
    const t = da / (da - db || EPS);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const current = poly[i];
    const previous = poly[(i + poly.length - 1) % poly.length];
    const currentIn = inside(current);
    const previousIn = inside(previous);
    if (currentIn) {
      if (!previousIn) out.push(intersect(previous, current));
      out.push(current);
    } else if (previousIn) {
      out.push(intersect(previous, current));
    }
  }
  return dedupe(out);
}
function splitByLine(poly, line) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of poly) {
    const d = signedDistance(line, p);
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  if (min > -4e-3 || max < 4e-3) return null;
  const positive = clipHalfPlane(poly, line, true);
  const negative = clipHalfPlane(poly, line, false);
  const areaPos = polygonArea(positive);
  const areaNeg = polygonArea(negative);
  if (areaPos < 2e-4 || areaNeg < 2e-4) return null;
  if (areaPos >= areaNeg) return { kept: positive, chip: negative };
  return { kept: negative, chip: positive };
}
function distanceToPolygon(poly, line) {
  let best = Infinity;
  for (const p of poly) best = Math.min(best, Math.abs(signedDistance(line, p)));
  return best;
}
function bounds(poly) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, maxX, minY, maxY };
}
function dedupe(poly) {
  const out = [];
  for (const p of poly) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 1e-4) out.push(p);
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 1e-4) out.pop();
  }
  return out;
}
function growPolygon(poly, targetArea) {
  const area = polygonArea(poly);
  if (poly.length < 3 || area <= 0 || targetArea <= area) return poly.map((p) => ({ ...p }));
  const scale = Math.sqrt(targetArea / area);
  const c = centroid(poly);
  return poly.map((p) => ({ x: c.x + (p.x - c.x) * scale, y: c.y + (p.y - c.y) * scale }));
}
function starterTofu() {
  const w = 0.22;
  const h = 0.056;
  const c = 0.034;
  return [
    { x: -w + c, y: -h },
    { x: w - c, y: -h },
    { x: w, y: -h + c },
    { x: w, y: h - c },
    { x: w - c, y: h },
    { x: -w + c, y: h },
    { x: -w, y: h - c },
    { x: -w, y: -h + c }
  ];
}

// douyin/src/fx.ts
var BRUSH = `"Ma Shan Zheng", "STKaiti", "KaiTi", "PingFang SC", "Noto Sans SC", sans-serif`;
var glowCache = /* @__PURE__ */ new Map();
function glowSprite(color) {
  const cached = glowCache.get(color);
  if (cached) return cached;
  const sprite = document.createElement("canvas");
  sprite.width = 64;
  sprite.height = 64;
  const g = sprite.getContext("2d");
  if (g) {
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, `rgba(${color}, 1)`);
    fill.addColorStop(0.25, `rgba(${color}, 0.62)`);
    fill.addColorStop(0.6, `rgba(${color}, 0.16)`);
    fill.addColorStop(1, `rgba(${color}, 0)`);
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
  }
  glowCache.set(color, sprite);
  return sprite;
}
var Fx = class {
  shake = 0;
  flash = 0;
  flashColor = "255, 244, 226";
  freeze = 0;
  zoom = 0;
  focus = { x: 0, y: 0 };
  scars = [];
  low = false;
  particles = [];
  rings = [];
  floats = [];
  chips = [];
  flyers = [];
  clear() {
    this.shake = 0;
    this.flash = 0;
    this.freeze = 0;
    this.zoom = 0;
    this.scars = [];
    this.particles = [];
    this.rings = [];
    this.floats = [];
    this.chips = [];
    this.flyers = [];
  }
  punch(shake, freeze = 0) {
    this.shake = Math.max(this.shake, shake);
    this.freeze = Math.max(this.freeze, freeze);
  }
  zoomTo(focus, amount) {
    this.focus = focus;
    this.zoom = Math.max(this.zoom, amount);
  }
  flashOut(strength, color = "255, 244, 226") {
    this.flash = strength;
    this.flashColor = color;
  }
  burst(shape, x, y, count, options = {}) {
    const n = this.low ? Math.ceil(count * 0.5) : count;
    const { speed = 200, up = 40, ...rest } = options;
    for (let i = 0; i < n; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const pace = (0.3 + Math.random() * 0.8) * speed;
      const life = (rest.maxLife ?? 0.55) * (0.65 + Math.random() * 0.6);
      this.particles.push({
        gravity: 0,
        drag: 1.6,
        size: 5,
        grow: -0.6,
        color: "255, 220, 150",
        alpha: 1,
        ...rest,
        shape,
        x,
        y,
        vx: Math.cos(angle) * pace,
        vy: Math.sin(angle) * pace - up,
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 9,
        life,
        maxLife: life
      });
    }
  }
  puff(shape, x, y, vx, vy, size, life, alpha) {
    this.particles.push({
      shape,
      x,
      y,
      vx,
      vy,
      gravity: 0,
      drag: 0.4,
      size,
      grow: shape === "steam" ? 1.4 : -0.55,
      rot: 0,
      spin: 0,
      color: "255, 150, 60",
      life,
      maxLife: life,
      alpha
    });
  }
  ring(x, y, r, color, width = 4, flat = 0.45) {
    this.rings.push({ x, y, r, color, width, life: 0.42, maxLife: 0.42, flat });
  }
  text(text, x, y, color, size, life = 0.95) {
    if (this.floats.some((f) => f.text === text && f.maxLife - f.life < 0.6)) return;
    for (const f of [...this.floats].sort((a, b) => b.y - a.y)) {
      const shown = f.y - (f.maxLife - f.life) * 46;
      const gap = (f.size + size) * 0.55;
      if (Math.abs(f.x - x) < (f.text.length * f.size + text.length * size) * 0.4 && Math.abs(shown - y) < gap) y = shown - gap;
    }
    this.floats.push({ text, x, y, color, size, life, maxLife: life, tilt: (Math.random() - 0.5) * 0.14 });
  }
  chip(points, depth, x, y, direction) {
    this.chips.push({
      points,
      depth,
      x,
      y,
      vx: direction * (110 + Math.random() * 90),
      vy: -260 - Math.random() * 90,
      rot: 0,
      spin: direction * (3 + Math.random() * 4),
      life: 1
    });
  }
  scar(line, heavy) {
    this.scars.push({ line, heavy, life: 7 });
    if (this.scars.length > 14) this.scars.shift();
  }
  fly(image, from, to, size) {
    if (this.flyers.length < 14) this.flyers.push({ image, from, to, size, t: 0, time: 0.42 });
  }
  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 5.5);
    this.flash = Math.max(0, this.flash - dt * 3.4);
    this.zoom = Math.max(0, this.zoom - dt * (this.zoom * 3 + 0.02));
    for (const p of this.particles) {
      p.life -= dt;
      p.vx *= Math.exp(-p.drag * dt);
      p.vy = p.vy * Math.exp(-p.drag * dt) + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
    for (const r of this.rings) r.life -= dt;
    for (const f of this.floats) f.life -= dt;
    for (const s of this.scars) s.life -= dt;
    for (const f of this.flyers) f.t += dt / f.time;
    for (const c of this.chips) {
      c.life -= dt;
      c.vy += 900 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    this.rings = this.rings.filter((r) => r.life > 0);
    this.floats = this.floats.filter((f) => f.life > 0);
    this.scars = this.scars.filter((s) => s.life > 0);
    this.chips = this.chips.filter((c) => c.life > 0);
    this.flyers = this.flyers.filter((f) => f.t < 1);
  }
  drawFlames(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.particles) {
      if (p.shape !== "flame") continue;
      const t = p.life / p.maxLife;
      const size = p.size * (0.4 + t * 0.9);
      ctx.globalAlpha = p.alpha * Math.min(1, t * 1.6);
      const color = t > 0.62 ? "255, 214, 120" : t > 0.3 ? "255, 122, 34" : "190, 40, 14";
      ctx.drawImage(glowSprite(color), p.x - size * 0.6, p.y - size * 1.3, size * 1.2, size * 2.2);
    }
    ctx.restore();
  }
  drawSteam(ctx) {
    ctx.save();
    for (const p of this.particles) {
      if (p.shape !== "steam") continue;
      const t = p.life / p.maxLife;
      const size = p.size * (1 + (1 - t) * p.grow);
      ctx.globalAlpha = p.alpha * Math.sin(Math.PI * t);
      ctx.drawImage(glowSprite("232, 222, 208"), p.x - size, p.y - size, size * 2, size * 2);
    }
    ctx.restore();
  }
  draw(ctx) {
    this.drawChips(ctx);
    this.drawRings(ctx);
    ctx.save();
    for (const p of this.particles) this.drawParticle(ctx, p);
    ctx.restore();
    for (const f of this.flyers) {
      const t = f.t * f.t * (3 - 2 * f.t);
      const x = f.from.x + (f.to.x - f.from.x) * t + Math.sin(t * Math.PI) * 40;
      const y = f.from.y + (f.to.y - f.from.y) * t;
      const size = f.size * (1 - t * 0.45);
      ctx.drawImage(f.image, x - size / 2, y - size / 2, size, size);
    }
  }
  drawTexts(ctx) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const f of this.floats) {
      const age = f.maxLife - f.life;
      const pop = age < 0.12 ? 0.5 + age / 0.12 * 0.75 : 1 + Math.max(0, 0.25 - (age - 0.12) * 2);
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life / f.maxLife * 2.6);
      ctx.translate(f.x, f.y - age * 46);
      ctx.rotate(f.tilt);
      ctx.scale(pop, pop);
      ctx.font = `400 ${f.size}px ${BRUSH}`;
      ctx.lineWidth = Math.max(4, f.size * 0.2);
      ctx.strokeStyle = "rgba(38, 12, 5, 0.88)";
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
  drawParticle(ctx, p) {
    if (p.shape === "flame" || p.shape === "steam") return;
    const t = p.life / p.maxLife;
    const size = Math.max(0.4, p.size * (1 + (1 - t) * p.grow));
    ctx.globalAlpha = Math.min(1, t * 1.8) * p.alpha;
    if (p.shape === "glow") {
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(glowSprite(p.color), p.x - size * 2, p.y - size * 2, size * 4, size * 4);
      ctx.globalCompositeOperation = "source-over";
      return;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = `rgb(${p.color})`;
    if (p.shape === "crumb") {
      ctx.beginPath();
      ctx.roundRect(-size, -size * 0.8, size * 2, size * 1.6, size * 0.5);
      ctx.fill();
      ctx.fillStyle = "rgba(120, 84, 48, 0.2)";
      ctx.fillRect(-size * 0.8, size * 0.25, size * 1.6, size * 0.45);
    } else if (p.shape === "star") {
      star(ctx, size * 1.5);
    } else if (p.shape === "heart") {
      ctx.rotate(-p.rot);
      heart(ctx, size * 1.4);
    } else {
      ctx.beginPath();
      ctx.moveTo(-size, -size * 0.5);
      ctx.lineTo(size * 1.1, -size * 0.2);
      ctx.lineTo(size * 0.1, size);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(48, 96, 190, 0.8)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }
  drawRings(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const r of this.rings) {
      const t = 1 - r.life / r.maxLife;
      const radius = r.r * (0.2 + 0.8 * (1 - (1 - t) ** 3));
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = `rgb(${r.color})`;
      ctx.lineWidth = r.width * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, radius, radius * r.flat, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  drawChips(ctx) {
    for (const chip of this.chips) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, chip.life * 2);
      ctx.translate(chip.x, chip.y);
      ctx.rotate(chip.rot);
      ctx.lineJoin = "round";
      ctx.fillStyle = "#d9c4a2";
      trace(ctx, chip.points.map((p) => ({ x: p.x, y: p.y + chip.depth })));
      ctx.fill();
      ctx.fillStyle = "#fff8ea";
      ctx.strokeStyle = "#fff8ea";
      ctx.lineWidth = 3;
      trace(ctx, chip.points);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
};
function trace(ctx, points) {
  ctx.beginPath();
  points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath();
}
function star(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = i / 10 * Math.PI * 2 - Math.PI / 2;
    const q = i % 2 === 0 ? r : r * 0.44;
    ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
}
function heart(ctx, s) {
  ctx.beginPath();
  ctx.moveTo(0, s * 0.9);
  ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.7, -s * 1.1, 0, -s * 0.35);
  ctx.bezierCurveTo(s * 0.7, -s * 1.1, s * 1.4, -s * 0.1, 0, s * 0.9);
  ctx.fill();
}

// douyin/src/rules.ts
var JUMP_CLEAR_HEIGHT = 0.3;
var JUMP_COOLDOWN = 2.6;
var SENSITIVITY = {
  slow: 1.35,
  normal: 2.1,
  fast: 2.75
};
var ACHIEVEMENTS = [
  { id: "perfect", name: "\u5B8C\u7F8E\u8C46\u8150", hint: "\u901A\u5173\u65F6\u8FD8\u5269 90% \u4EE5\u4E0A" },
  { id: "dodger", name: "\u8EAB\u6CD5\u9AD8\u624B", hint: "\u8FDE\u7EED\u8EB2\u5F00 10 \u6B21" },
  { id: "grazer", name: "\u5200\u5C16\u821E\u8005", hint: "\u8FDE\u7EED\u64E6\u5200 5 \u6B21" },
  { id: "clutch", name: "\u7EDD\u5730\u6C42\u751F", hint: "\u5269\u4F59\u4E0D\u8D85\u8FC7\u4E00\u6210\u4ECD\u901A\u5173" },
  { id: "ultbuster", name: "\u5927\u62DB\u514B\u661F", hint: "\u7D2F\u8BA1\u8DF3\u8FC7\u5927\u62DB 3 \u6B21" },
  { id: "slapper", name: "\u7CCA\u8138\u5927\u5E08", hint: "\u4E00\u5C40\u7CCA\u5979\u7684\u8138 4 \u6B21" },
  { id: "gourmet", name: "\u6EE1\u6C49\u8C46\u8150", hint: "\u96C6\u9F50\u5168\u90E8\u516B\u9053\u83DC" }
];
var DISHES = [
  { id: "whole", name: "\u6C34\u7075\u6574\u8C46\u8150", hint: "\u5269\u4E5D\u6210\u4EE5\u4E0A\u901A\u5173" },
  { id: "mapo", name: "\u9EBB\u5A46\u5C0F\u65B9\u5757", hint: "\u5269\u516D\u6210\u4EE5\u4E0A\u901A\u5173" },
  { id: "home", name: "\u5BB6\u5E38\u788E\u8C46\u8150", hint: "\u5269\u4E09\u6210\u4EE5\u4E0A\u901A\u5173" },
  { id: "scallion", name: "\u8471\u82B1\u8C46\u8150\u6E23", hint: "\u5269\u4E0D\u5230\u4E09\u6210\u901A\u5173" },
  { id: "soup", name: "\u8C46\u8150\u6C64", hint: "\u88AB\u5241\u6210\u6C64\u4E00\u6B21" },
  { id: "crab", name: "\u87F9\u9EC4\u8C46\u8150", hint: "\u96BE\u6A21\u5F0F\u901A\u5173" },
  { id: "threads", name: "\u6587\u601D\u8C46\u8150", hint: "\u6328 8 \u5200\u8FD8\u80FD\u901A\u5173" },
  { id: "stinky", name: "\u81ED\u8C46\u8150", hint: "\u4E00\u5C40\u7CCA\u8138 3 \u6B21\u5E76\u901A\u5173" }
];
function comboMultiplier(streak2) {
  if (streak2 >= 12) return 4;
  if (streak2 >= 7) return 3;
  if (streak2 >= 3) return 2;
  return 1;
}
function starsFor(won, percent) {
  if (!won) return 0;
  if (percent >= 80) return 3;
  if (percent >= 50) return 2;
  return 1;
}
function finalScore(base, won, percent, hard) {
  const bonus = won ? 1e3 + percent * 30 : 0;
  return Math.round((base + bonus) * (hard ? 1.5 : 1));
}
function mainDish(percent, won) {
  if (!won) return "soup";
  if (percent >= 90) return "whole";
  if (percent >= 60) return "mapo";
  if (percent >= 30) return "home";
  return "scallion";
}
function dishesFor(run) {
  const out = [mainDish(run.percent, run.won)];
  if (run.won && run.hard) out.push("crab");
  if (run.won && run.cuts >= 8) out.push("threads");
  if (run.won && run.counters >= 3) out.push("stinky");
  return out;
}
function jumpClearsSlash(kind, jumpHeight) {
  return kind !== "normal" && jumpHeight > JUMP_CLEAR_HEIGHT;
}
function grazeCharge(charge) {
  return Math.max(0, Math.min(1, charge + 0.5));
}
function dishName(percent, won) {
  const id = mainDish(percent, won);
  return DISHES.find((dish) => dish.id === id)?.name ?? "";
}
function swipeJumpReady(dx, dy) {
  return dy < -42 && Math.abs(dy) > Math.abs(dx) * 1.1;
}
function canJump(charge, airborne, landLocked) {
  return charge >= 1 && !airborne && !landLocked;
}
function advanceJumpCharge(charge, dt, airborne) {
  if (airborne) return Math.max(0, Math.min(1, charge));
  return Math.max(0, Math.min(1, charge + dt / JUMP_COOLDOWN));
}
function swipeStep(clientDelta, boardWidth, sensitivity) {
  const raw = clientDelta / Math.max(80, boardWidth) * sensitivity;
  const limit = 0.16 * (sensitivity / SENSITIVITY.normal);
  return Math.max(-limit, Math.min(limit, raw));
}
function hardBladePair(through, half, ult) {
  const aim = clamp(through, -0.84, 0.84);
  const blockSide = aim >= 0 ? -1 : 1;
  const gap = Math.max(half, 0.05) * 2 + (ult ? 0.34 : 0.3);
  let second = aim + blockSide * gap;
  if (second < -0.92 || second > 0.92) second = aim - blockSide * gap;
  second = clamp(second, -0.92, 0.92);
  const minSep = Math.max(half * 2 + 0.18, 0.32);
  if (Math.abs(second - aim) < minSep) {
    second = aim >= 0 ? aim - minSep : aim + minSep;
    second = clamp(second, -0.92, 0.92);
  }
  return [aim, second];
}
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// douyin/src/sim.ts
var EASY = [
  { name: "\u5979\u62AC\u5200\u4E86", until: 100, interval: 1.36, telegraph: 1, diagonal: 0 },
  { name: "\u5200\u5FEB\u4E00\u70B9", until: 200, interval: 1.08, telegraph: 0.82, diagonal: 0.28 },
  { name: "\u659C\u7740\u780D", until: 300, interval: 0.88, telegraph: 0.68, diagonal: 0.5 }
];
var HARD = [
  { name: "\u53CC\u5200", until: 100, interval: 1.12, telegraph: 0.8, diagonal: 0.16 },
  { name: "\u4EA4\u9519", until: 200, interval: 0.88, telegraph: 0.66, diagonal: 0.5 },
  { name: "\u8FDE\u780D", until: 300, interval: 0.74, telegraph: 0.54, diagonal: 0.7 }
];
var EDGE = 0.9;
var JUMP_TIME = 0.86;
var FLY_TIME = 0.36;
var STUN_TIME = 2.4;
var TRACK = 300;
var START_Y = 0.2;
var END_Y = 0.46;
var RUSH_AT = 50;
var LANES = [-0.8, -0.4, 0, 0.4, 0.8];
var MOVE_SPEED = 3.4;
var TAUNT_COOLDOWN = 5;
var STRIKE = 0.08;
var ULT_STRIKE = 0.12;
var Sim = class {
  hard;
  fast;
  events = [];
  tofu = starterTofu();
  startArea = polygonArea(this.tofu);
  pos = { x: 0, y: START_Y };
  targetX = 0;
  distance = 0;
  elapsed = 0;
  phaseIndex = 0;
  rush = false;
  dashLeft = 0;
  slashes = [];
  items = [];
  pins = [];
  jumpT = -1;
  jumpCharge = 1;
  aroma = 0;
  shield = false;
  invulnerable = 0;
  slow = 0;
  mood = "chop";
  moodT = 0;
  missStreak = 0;
  ultPending = false;
  fire = 0;
  counterT = -1;
  slaps = 0;
  streak = 0;
  score = 0;
  beans = 0;
  cuts = 0;
  counters = 0;
  bestDodge = 0;
  bestGraze = 0;
  ultDodges = 0;
  beanChain = 0;
  over = false;
  tutorial = null;
  tempo = {
    sixteenth: () => 0.125,
    wait: (lead) => {
      const at = this.elapsed + lead;
      return Math.ceil(at / 0.25 - 1e-6) * 0.25 - at;
    }
  };
  groups = /* @__PURE__ */ new Map();
  grazeStreak = 0;
  landLock = 0;
  nextId = 1;
  spawnAt = 1.3;
  beansAt = 0.4;
  treatAt = 9;
  beanChainAt = 0;
  slapLock = 0;
  tauntLock = 0;
  lastStyle = "";
  firstWarn = true;
  caught = 0;
  rng;
  constructor(options) {
    this.hard = options.hard;
    this.fast = options.fast ?? false;
    this.rng = mulberry32(options.seed || 1);
    if (options.tutorial) this.enterTutorial("move");
  }
  get percent() {
    return polygonArea(this.tofu) / this.startArea * 100;
  }
  get multiplier() {
    return comboMultiplier(this.streak);
  }
  get airborne() {
    return this.jumpT >= 0;
  }
  get height() {
    if (this.jumpT < 0) return 0;
    return Math.sin(Math.PI * clamp2(this.jumpT / JUMP_TIME, 0, 1));
  }
  get fireThreshold() {
    return this.hard ? 4 : 3;
  }
  /** Blades in the air right now. The light and the music both build on this. */
  get blades() {
    let most = 0;
    for (const slash of this.slashes) {
      if (slash.hold > 0.25) continue;
      most = Math.max(most, slash.kind === "ult" ? 12 : slash.of);
    }
    return most;
  }
  get counterReady() {
    return this.aroma >= 1 && this.counterT < 0 && !this.over;
  }
  get stunned() {
    return this.counterT >= FLY_TIME;
  }
  get phases() {
    return this.hard ? HARD : EASY;
  }
  drag(du) {
    const box = bounds(this.tofu);
    this.targetX = clamp2(this.targetX + du, -EDGE - box.minX, EDGE - box.maxX);
  }
  jump() {
    if (this.over || this.counterT >= 0) return;
    if (!canJump(this.jumpCharge, this.airborne, this.landLock > 0)) {
      if (this.jumpCharge < 1) this.events.push({ t: "jumpDenied" });
      return;
    }
    this.jumpCharge = 0;
    this.jumpT = 0;
    this.events.push({ t: "jump" });
  }
  counter() {
    if (!this.counterReady) return false;
    this.aroma = 0;
    this.counterT = 0;
    this.slaps = 0;
    this.jumpT = -1;
    this.slow = 0;
    this.clearThreats();
    this.events.push({ t: "counter" });
    return true;
  }
  slap() {
    if (!this.stunned || this.slapLock > 0) return;
    this.slapLock = 0.07;
    this.slaps += 1;
    const points = 20 * this.multiplier;
    this.score += points;
    this.events.push({ t: "slap", count: this.slaps, points });
  }
  taunt() {
    if (this.over || this.tutorial || this.tauntLock > 0 || this.mood !== "chop" || this.counterT >= 0) return false;
    this.tauntLock = TAUNT_COOLDOWN;
    const points = 50 * this.multiplier;
    this.score += points;
    this.events.push({ t: "taunt", points });
    this.addMiss();
    return true;
  }
  skipTutorial() {
    if (this.tutorial) this.enterTutorial(null);
  }
  step(realDt, keyDir = 0) {
    if (this.over) return;
    let dt = realDt;
    if (this.slow > 0) {
      this.slow = Math.max(0, this.slow - realDt);
      dt *= 0.32;
    }
    this.elapsed += dt;
    this.move(realDt, dt, keyDir);
    this.tickTimers(dt);
    this.tickCounter(realDt);
    this.advance(dt);
    if (this.tutorial) this.directTutorial();
    else this.direct();
    this.tickSlashes(dt);
    this.tickPins(dt);
    this.tickItems(dt);
    this.fire += (this.missStreak / this.fireThreshold - this.fire) * Math.min(1, dt * (this.mood === "deflate" ? 6 : 2.2));
    this.fire = clamp2(this.fire, 0, 1);
    if (this.percent < 10) this.end(false);
    else if (this.distance >= TRACK && this.counterT < 0) this.end(true);
  }
  end(won) {
    this.over = true;
    this.events.push({ t: "over", won });
  }
  move(realDt, dt, keyDir) {
    if (keyDir !== 0) this.drag(keyDir * 1.7 * dt);
    const gap = this.targetX - this.pos.x;
    const limit = MOVE_SPEED * realDt;
    this.pos.x += clamp2(gap * Math.min(1, realDt * 26), -limit, limit);
  }
  tickTimers(dt) {
    if (this.jumpT >= 0) {
      this.jumpT += dt;
      if (this.jumpT >= JUMP_TIME) {
        this.jumpT = -1;
        this.landLock = 0.1;
        this.events.push({ t: "land" });
      }
    } else if (this.landLock > 0) {
      this.landLock -= dt;
    }
    this.jumpCharge = advanceJumpCharge(this.jumpCharge, dt, this.airborne);
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.tauntLock = Math.max(0, this.tauntLock - dt);
    this.slapLock = Math.max(0, this.slapLock - dt);
    if (this.mood !== "chop") {
      this.moodT += dt;
      const limit = this.mood === "happy" ? 1.05 : this.mood === "deflate" ? 1.5 : Infinity;
      if (this.moodT > limit) this.setMood("chop");
    }
  }
  tickCounter(dt) {
    if (this.counterT < 0) return;
    const before = this.counterT;
    this.counterT += dt;
    if (before < FLY_TIME && this.counterT >= FLY_TIME) {
      this.counters += 1;
      this.streak += 1;
      this.missStreak = 0;
      this.ultPending = false;
      const points = 300 * this.multiplier;
      this.score += points;
      this.setMood("splat");
      this.events.push({ t: "splat", points });
    }
    if (this.counterT >= FLY_TIME + STUN_TIME) {
      this.counterT = -1;
      this.invulnerable = 0.5;
      this.spawnAt = this.elapsed + 0.7;
      this.setMood("chop");
      this.events.push({ t: "recover", slaps: this.slaps });
    }
  }
  advance(dt) {
    if (this.tutorial) return;
    let step = TRACK / (this.fast ? 16 : 60) * dt;
    if (this.dashLeft > 0) {
      const extra = Math.min(this.dashLeft, 24 * dt);
      this.dashLeft -= extra;
      step += extra;
    }
    this.distance = Math.min(TRACK, this.distance + step);
    this.pos.y = START_Y + this.distance / TRACK * (END_Y - START_Y);
    if (!this.rush && TRACK - this.distance <= RUSH_AT) {
      this.rush = true;
      this.events.push({ t: "rush" });
    }
    const next = this.phases.findIndex((phase) => this.distance < phase.until);
    if (next > this.phaseIndex) {
      this.phaseIndex = next;
      this.events.push({ t: "phase", name: this.phases[next].name });
    }
  }
  direct() {
    if (this.counterT >= 0 || this.distance > TRACK - 7) return;
    if (this.elapsed >= this.beansAt) this.spawnBeans();
    if (this.elapsed >= this.treatAt) this.spawnTreat();
    if (this.mood !== "chop" || this.slashes.some((slash) => !slash.resolved) || this.pins.some((pin) => !pin.judged)) return;
    if (this.elapsed < this.spawnAt || this.slow > 0) return;
    this.spawnAttack();
  }
  spawnAttack() {
    const phase = this.phases[this.phaseIndex];
    const pace = (this.rush ? 0.8 : 1) * (1 - this.fire * 0.22) * (this.fast ? 0.78 : 1);
    this.spawnAt = this.elapsed + phase.interval * pace;
    if (this.ultPending) {
      const telegraph = this.hard ? 0.95 : 1.15;
      if (!this.canJumpWithin(telegraph)) {
        this.spawnAt = this.elapsed + 0.15;
        return;
      }
      this.ultPending = false;
      this.spawnSweeps("ult", telegraph, 1);
      this.lastStyle = "sweep";
      return;
    }
    const options = [{ style: "chop", weight: 4 }];
    const jumpSoon = this.canJumpWithin(0.55);
    if (this.elapsed > 6 && this.missStreak >= 1 && jumpSoon) options.push({ style: "sweep", weight: 2.4 });
    if (this.distance > 45 && this.canJumpWithin(1)) options.push({ style: "pin", weight: 1.5 });
    if (this.distance > 32) options.push({ style: "cross", weight: this.phaseIndex === 0 ? 1.8 : 1.4 });
    if (this.phaseIndex >= 2) options.push({ style: "storm", weight: 2.2 });
    if (this.phaseIndex >= 1) {
      options.push({ style: "chase", weight: 2.4 });
      options.push({ style: "mince", weight: 1.9 });
    }
    const fresh = options.filter((option) => option.style === "chop" || option.style !== this.lastStyle);
    const style = this.pick(fresh);
    this.lastStyle = style;
    if (style === "pin") this.spawnPin();
    else if (style === "sweep") this.spawnSweeps("combo", this.hard ? 0.5 : 0.62, this.hard ? 4 : 3);
    else if (style === "mince") this.spawnMince(phase.telegraph * 1.3);
    else if (style === "storm") this.spawnStorm(phase.telegraph * 1.35);
    else if (style === "cross") this.spawnCross(phase.telegraph * 1.1);
    else if (style === "chase") this.spawnChase(phase.telegraph * 1.15);
    else this.spawnChop(phase);
  }
  canJumpWithin(seconds) {
    const landing = this.airborne ? JUMP_TIME - this.jumpT + 0.1 : 0;
    return landing + (1 - this.jumpCharge) * JUMP_COOLDOWN <= Math.max(0, seconds - 0.25);
  }
  pick(options) {
    let roll = this.rng() * options.reduce((sum, option) => sum + option.weight, 0);
    for (const option of options) {
      roll -= option.weight;
      if (roll <= 0) return option.style;
    }
    return "chop";
  }
  openGroup(kind, style, left, cancelOnHit = false) {
    const id = this.nextId++;
    this.groups.set(id, { id, kind, style, size: left, added: 0, left, hit: false, grazed: false, jumped: false, cancelOnHit });
    return id;
  }
  addSlash(group, kind, style, line, telegraph, extra = {}) {
    const owner = this.groups.get(group);
    this.slashes.push({
      id: this.nextId++,
      group,
      kind,
      style,
      line,
      telegraph,
      strike: kind === "ult" ? ULT_STRIKE : STRIKE,
      react: 0.34,
      lockAt: 0,
      locked: true,
      age: 0,
      hold: 0,
      warned: false,
      struck: false,
      resolved: false,
      peakJump: 0,
      index: owner ? owner.added++ : 0,
      of: owner?.size ?? 1,
      ...extra
    });
  }
  /** Waits just long enough for a blade with this telegraph to hit the board on the beat. */
  beat(telegraph, strike = STRIKE) {
    return this.tutorial ? 0 : Math.max(0, this.tempo.wait(telegraph + strike));
  }
  aim() {
    const half = this.halfWidth();
    return clamp2(this.pos.x + (this.rng() - 0.5) * half * 1.1, -0.86, 0.86);
  }
  halfWidth() {
    const box = bounds(this.tofu);
    return Math.max(0.05, (box.maxX - box.minX) / 2);
  }
  spawnChop(phase) {
    const first = this.firstWarn && !this.tutorial;
    const telegraph = phase.telegraph * (first ? 1.6 : 1);
    this.firstWarn = false;
    const through = this.aim();
    const diagonal = phase.diagonal > this.rng();
    const line = diagonal ? this.diagonal(through, (this.rng() > 0.5 ? 1 : -1) * (0.3 + this.rng() * 0.4)) : vertical(through);
    const group = this.openGroup("normal", "chop", this.hard ? 2 : 1, true);
    const hold = this.beat(telegraph);
    this.addSlash(group, "normal", "chop", line, telegraph, { hold });
    if (!this.hard) return;
    const [, second] = hardBladePair(through, this.halfWidth(), false);
    this.addSlash(group, "normal", "chop", vertical(second), telegraph, { hold: hold + this.tempo.sixteenth() * 2 });
  }
  /** Two diagonals through the tofu, one after the other. */
  spawnCross(telegraph) {
    const through = this.aim();
    const slope = (0.34 + this.rng() * 0.3) * (this.rng() > 0.5 ? 1 : -1);
    const group = this.openGroup("normal", "cross", 2, true);
    const hold = this.beat(telegraph);
    this.addSlash(group, "normal", "cross", this.diagonal(through, slope), telegraph, { hold });
    this.addSlash(group, "normal", "cross", this.diagonal(through, -slope), telegraph + this.tempo.sixteenth(), { hold });
  }
  spawnChase(telegraph) {
    const group = this.openGroup("normal", "chase", 1);
    const lockAt = Math.max(0.3, telegraph - (this.hard ? 0.4 : 0.5));
    const total = lockAt + (this.hard ? 0.4 : 0.5);
    const wait = this.beat(total);
    this.addSlash(group, "normal", "chase", vertical(this.pos.x), total + wait, { lockAt: lockAt + wait, locked: false });
  }
  spawnMince(telegraph) {
    const gaps = [-0.4, 0, 0.4].filter((lane) => Math.abs(lane - this.pos.x) > 0.2);
    const group = this.openGroup("normal", "mince", LANES.length - 1);
    this.addVolley(group, "mince", this.pickGap(gaps), telegraph, this.beat(telegraph));
  }
  /** Two volleys back to back. The gap moves one lane over between them. */
  spawnStorm(telegraph) {
    const group = this.openGroup("normal", "storm", (LANES.length - 1) * 2);
    const first = this.pickGap([-0.4, 0, 0.4].filter((lane) => Math.abs(lane - this.pos.x) < 0.7));
    const second = first === 0 ? this.rng() > 0.5 ? 0.4 : -0.4 : 0;
    const hold = this.beat(telegraph);
    const step = this.tempo.sixteenth();
    this.addVolley(group, "storm", first, telegraph, hold);
    const last = hold + telegraph + step * 3 + STRIKE;
    const next = Math.max(4, Math.ceil(0.66 / step)) * step;
    this.addVolley(group, "storm", second, next - 0.04, last - STRIKE + 0.04);
  }
  pickGap(gaps) {
    return gaps[Math.floor(this.rng() * gaps.length)] ?? 0;
  }
  addVolley(group, style, gap, telegraph, hold) {
    const cuts = LANES.filter((lane) => lane !== gap);
    if (this.rng() > 0.5) cuts.reverse();
    cuts.forEach((lane, i) => this.addSlash(group, "normal", style, vertical(lane), telegraph + i * this.tempo.sixteenth(), { hold }));
  }
  spawnSweeps(kind, telegraph, count) {
    const group = this.openGroup(kind, "sweep", count);
    const lead = telegraph + this.beat(telegraph, kind === "ult" ? ULT_STRIKE : STRIKE);
    const gap = this.tempo.sixteenth() * 1.5;
    for (let i = 0; i < count; i += 1) {
      this.addSlash(group, kind, "sweep", this.sweepLine(lead, i), lead + i * gap);
    }
  }
  sweepLine(lead, index) {
    const box = bounds(this.tofu);
    const speed = this.tutorial ? 0 : TRACK / (this.fast ? 16 : 60);
    const travel = speed * lead * ((END_Y - START_Y) / TRACK);
    const y = clamp2(this.pos.y + box.maxY * (0.86 - index * 0.16) + travel, 0.06, 0.97);
    return lineFromSegment({ x: -1, y }, { x: 1, y });
  }
  diagonal(u, slope) {
    return lineFromSegment({ x: u - slope * 0.2, y: this.pos.y - 0.2 }, { x: u + slope * 0.2, y: this.pos.y + 0.2 });
  }
  spawnPin() {
    this.pins.push({ id: this.nextId++, y: 1, spin: 0, judged: false, lowest: Infinity });
    this.events.push({ t: "pinWarn" });
  }
  rollSpeed(y) {
    return (0.28 + (1 - y) * 0.32) * (this.fast ? 1.3 : 1);
  }
  spawnBeans() {
    this.beansAt = this.elapsed + (this.rush ? 1.5 : 2.3 + this.rng() * 0.7);
    const n = 5 + Math.floor(this.rng() * 3);
    const base = clamp2(this.pos.x + (this.rng() - 0.5) * 1.2, -0.62, 0.62);
    const shape = Math.floor(this.rng() * 4);
    const dir = base > 0 ? -1 : 1;
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1);
      let x = base;
      if (shape === 1) x = base + dir * t * 0.6;
      if (shape === 2) x = base + Math.sin(t * Math.PI * 2) * 0.24;
      if (shape === 3) x = base + (i % 2 === 0 ? -0.09 : 0.09);
      this.addItem("bean", clamp2(x, -0.8, 0.8), 1 + i * 0.075);
    }
    if (this.rng() < (this.rush ? 0.7 : 0.38)) {
      const air = this.rng() < 0.55;
      this.addItem("gold", clamp2(base + dir * (shape === 1 ? 0.6 : 0), -0.8, 0.8), 1 + n * 0.075 + 0.05, air);
    }
  }
  spawnTreat() {
    this.treatAt = this.elapsed + 9 + this.rng() * 4;
    const roll = this.rng();
    const kind = this.percent < 55 && roll < 0.6 ? "oil" : roll < 0.4 && !this.shield ? "bowl" : roll < 0.7 ? "oil" : "scallion";
    this.addItem(kind, clamp2((this.rng() - 0.5) * 1.3, -0.66, 0.66), 1.02);
  }
  addItem(kind, x, y, air = false) {
    this.items.push({ id: this.nextId++, kind, x, y, air });
  }
  tickItems(dt) {
    const box = bounds(this.tofu);
    const airborne = this.height;
    this.items = this.items.filter((item) => {
      item.y -= this.rollSpeed(Math.min(1, item.y)) * dt;
      if (item.y < -0.04) return false;
      const nearX = item.x > this.pos.x + box.minX - 0.07 && item.x < this.pos.x + box.maxX + 0.07;
      const nearY = Math.abs(item.y - this.pos.y) < Math.max(0.05, box.maxY + 0.02);
      if (!nearX || !nearY || this.counterT >= 0) return true;
      if (item.air ? airborne < 0.4 : airborne > 0.6) return true;
      this.collect(item);
      return false;
    });
  }
  collect(item) {
    this.beanChain = this.elapsed - this.beanChainAt < 0.7 ? this.beanChain + 1 : 1;
    this.beanChainAt = this.elapsed;
    let points = 0;
    if (item.kind === "bean") {
      this.beans += 1;
      this.caught += 1;
      points = 10 * this.multiplier;
      this.addAroma(0.03);
    } else if (item.kind === "gold") {
      this.beans += 5;
      points = (item.air ? 100 : 60) * this.multiplier;
      this.addAroma(item.air ? 0.2 : 0.12);
    } else if (item.kind === "oil") {
      this.tofu = growPolygon(this.tofu, Math.min(this.startArea, polygonArea(this.tofu) + this.startArea * 0.1));
      this.drag(0);
    } else if (item.kind === "scallion") {
      this.jumpCharge = 1;
      this.addAroma(0.15);
    } else {
      this.shield = true;
    }
    this.score += points;
    this.events.push({ t: "collect", kind: item.kind, x: item.x, y: item.y, air: item.air, points, chain: this.beanChain });
  }
  addAroma(amount) {
    if (this.tutorial) return;
    const before = this.aroma;
    this.aroma = Math.min(1, this.aroma + amount);
    if (before < 1 && this.aroma >= 1) this.events.push({ t: "aromaFull" });
  }
  tickPins(dt) {
    const box = bounds(this.tofu);
    this.pins = this.pins.filter((pin) => {
      const speed = this.rollSpeed(pin.y) * 1.25;
      pin.y -= speed * dt;
      pin.spin += speed * dt * 24;
      const overlap = pin.y < this.pos.y + box.maxY + 0.018 && pin.y > this.pos.y + box.minY - 0.018;
      if (!pin.judged && overlap) {
        pin.lowest = Math.min(pin.lowest, this.height);
        if (this.height < 0.2) this.resolvePin(pin, true);
      }
      if (!pin.judged && pin.y <= this.pos.y + box.minY - 0.018) this.resolvePin(pin, false);
      return pin.y > -0.12;
    });
  }
  resolvePin(pin, hit) {
    pin.judged = true;
    this.spawnAt = Math.max(this.spawnAt, this.elapsed + 0.5);
    if (!hit) {
      const points = this.reward(60);
      this.addAroma(0.1);
      this.events.push({ t: "jumped", kind: "pin", points });
      return;
    }
    if (this.blockHit()) return;
    const before = polygonArea(this.tofu);
    const c = centroid(this.tofu);
    this.tofu = this.tofu.map((p) => ({ x: c.x + (p.x - c.x) * 0.94, y: c.y + (p.y - c.y) * 0.94 }));
    this.breakStreak();
    this.invulnerable = 0.5;
    this.events.push({ t: "pinHit", lost: (before - polygonArea(this.tofu)) / this.startArea * 100 });
  }
  tickSlashes(dt) {
    for (const slash of [...this.slashes]) {
      if (!this.slashes.includes(slash)) continue;
      if (slash.hold > 0) {
        slash.hold = Math.max(0, slash.hold - dt);
        continue;
      }
      slash.age += dt;
      slash.peakJump = Math.max(slash.peakJump, this.height);
      if (!slash.warned) {
        slash.warned = true;
        const first = !this.slashes.some((other) => other !== slash && other.group === slash.group && other.warned);
        this.events.push({ t: "warn", kind: slash.kind, style: slash.style, first });
      }
      if (!slash.locked) {
        const x = -slash.line.c / slash.line.nx;
        slash.line = vertical(clamp2(x + (this.pos.x - x) * Math.min(1, dt * 8), -0.86, 0.86));
        if (slash.age >= slash.lockAt) {
          slash.locked = true;
          this.events.push({ t: "lock" });
        }
      }
      if (!slash.struck && slash.age >= slash.telegraph) {
        slash.struck = true;
        this.events.push({ t: "strike", kind: slash.kind, style: slash.style, line: slash.line, index: slash.index, of: slash.of, lands: slash.strike });
      }
      if (!slash.resolved && slash.age >= slash.telegraph + slash.strike) this.resolve(slash);
    }
    this.slashes = this.slashes.filter((slash) => slash.hold > 0 || slash.age < slash.telegraph + slash.strike + slash.react);
  }
  resolve(slash) {
    slash.resolved = true;
    const group = this.groups.get(slash.group);
    if (!group) return;
    group.left -= 1;
    const jumped = jumpClearsSlash(slash.kind, slash.peakJump) || slash.kind === "combo" && group.jumped;
    if (jumped) group.jumped = true;
    else this.events.push({ t: "board", kind: slash.kind, line: slash.line, index: slash.index, of: slash.of });
    if (!jumped && this.invulnerable <= 0 && this.counterT < 0) {
      const world = this.tofu.map((p) => ({ x: p.x + this.pos.x, y: p.y + this.pos.y }));
      const split = splitByLine(world, slash.line);
      if (split && this.tutorial) {
        group.hit = true;
      } else if (split) {
        group.hit = true;
        if (!this.blockHit()) this.applyCut(split, slash.kind);
        if (group.cancelOnHit) {
          this.slashes = this.slashes.filter((other) => other === slash || other.group !== group.id || other.resolved);
          group.left = 0;
        }
      } else if (slash.kind === "normal" && distanceToPolygon(world, slash.line) < 0.085) {
        group.grazed = true;
      }
    }
    if (group.left <= 0) this.closeGroup(group);
  }
  applyCut(split, kind) {
    const before = polygonArea(this.tofu);
    this.tofu = split.kept.map((p) => ({ x: p.x - this.pos.x, y: p.y - this.pos.y }));
    const lost = (before - polygonArea(this.tofu)) / this.startArea * 100;
    const c = centroid(this.tofu);
    this.tofu = this.tofu.map((p) => ({ x: p.x - c.x, y: p.y - c.y }));
    this.pos.x += c.x;
    this.targetX += c.x;
    this.drag(0);
    this.cuts += 1;
    this.invulnerable = 0.42;
    this.breakStreak();
    this.events.push({ t: "cut", kind, chip: split.chip, lost });
  }
  blockHit() {
    if (!this.shield) return false;
    this.shield = false;
    this.invulnerable = 0.6;
    this.events.push({ t: "shieldBreak" });
    return true;
  }
  breakStreak() {
    this.streak = 0;
    this.grazeStreak = 0;
  }
  reward(points) {
    this.streak += 1;
    this.bestDodge = Math.max(this.bestDodge, this.streak);
    const earned = points * this.multiplier;
    this.score += earned;
    return earned;
  }
  closeGroup(group) {
    this.groups.delete(group.id);
    if (this.tutorial) {
      this.finishTutorialSlash(group);
      return;
    }
    if (group.hit) {
      this.missStreak = 0;
      this.ultPending = false;
      this.setMood("happy");
      this.events.push({ t: "happy", big: group.kind === "ult" });
      return;
    }
    if (group.jumped) {
      this.grazeStreak = 0;
      const ult = group.kind === "ult";
      const points = this.reward(ult ? 200 : 80);
      this.addAroma(ult ? 0.3 : 0.12);
      if (ult) {
        this.ultDodges += 1;
        this.dashLeft = 15;
        this.slow = 0.3;
      }
      this.events.push({ t: "jumped", kind: group.kind, points });
    } else if (group.grazed) {
      this.grazeStreak += 1;
      this.bestGraze = Math.max(this.bestGraze, this.grazeStreak);
      const points = this.reward(50);
      this.jumpCharge = grazeCharge(this.jumpCharge);
      this.addAroma(0.12);
      this.slow = 0.22;
      this.events.push({ t: "graze", streak: this.grazeStreak, points });
    } else {
      this.grazeStreak = 0;
      this.events.push({ t: "dodge", streak: this.streak + 1, points: this.reward(20) });
      this.addAroma(0.03);
    }
    if (group.kind === "ult") {
      this.missStreak = 0;
      this.setMood("deflate");
      this.events.push({ t: "deflate" });
    } else {
      this.addMiss();
    }
  }
  addMiss() {
    if (this.ultPending) return;
    this.missStreak += 1;
    this.events.push({ t: "fire", level: Math.min(1, this.missStreak / this.fireThreshold) });
    if (this.missStreak >= this.fireThreshold) {
      this.ultPending = true;
      this.spawnAt = Math.max(this.spawnAt, this.elapsed + 0.6);
      this.events.push({ t: "ultReady" });
    }
  }
  setMood(mood) {
    this.mood = mood;
    this.moodT = 0;
  }
  clearThreats() {
    this.slashes = [];
    this.pins = [];
    this.groups.clear();
  }
  enterTutorial(step) {
    this.tutorial = step;
    this.clearThreats();
    this.items = [];
    this.caught = 0;
    this.events.push({ t: "tutorial", step });
    this.spawnAt = this.elapsed + 0.9;
    this.beansAt = this.elapsed + 0.4;
    this.aroma = step === "counter" ? 1 : 0;
    if (step === "jump") this.jumpCharge = 1;
    if (step === null) {
      this.treatAt = this.elapsed + 8;
      this.score = 0;
      this.beans = 0;
      this.counters = 0;
      this.streak = 0;
    }
  }
  directTutorial() {
    if (this.tutorial === "move") {
      if (this.caught >= 4) this.enterTutorial("dodge");
      else if (this.items.length === 0 && this.elapsed >= this.beansAt) {
        const x = this.pos.x > 0 ? -0.5 : 0.5;
        for (let i = 0; i < 6; i += 1) this.addItem("bean", x, 0.95 + i * 0.08);
      }
    } else if (this.tutorial === "dodge" || this.tutorial === "jump") {
      if (this.slashes.length > 0 || this.elapsed < this.spawnAt) return;
      if (this.tutorial === "dodge") {
        const group = this.openGroup("normal", "chop", 1);
        this.addSlash(group, "normal", "chop", vertical(clamp2(this.pos.x, -0.6, 0.6)), 2.2);
      } else {
        this.jumpCharge = 1;
        this.spawnSweeps("combo", 2, 1);
      }
    } else if (this.tutorial === "counter" && this.counters > 0 && this.counterT < 0) {
      this.enterTutorial(null);
    }
  }
  finishTutorialSlash(group) {
    const passed = this.tutorial === "jump" ? group.jumped : !group.hit;
    if (!passed) {
      this.spawnAt = this.elapsed + 0.8;
      this.events.push({ t: "retry" });
      return;
    }
    if (this.tutorial === "jump") this.events.push({ t: "jumped", kind: "combo", points: 0 });
    else this.events.push({ t: "dodge", streak: 1, points: 0 });
    this.enterTutorial(this.tutorial === "dodge" ? "jump" : "counter");
  }
};
function vertical(u) {
  return lineFromSegment({ x: u, y: 0 }, { x: u, y: 1 });
}
function clamp2(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function mulberry32(seedValue) {
  let t = seedValue >>> 0;
  return () => {
    t += 1831565813;
    let r = Math.imul(t ^ t >>> 15, 1 | t);
    r ^= r + Math.imul(r ^ r >>> 7, 61 | r);
    return ((r ^ r >>> 14) >>> 0) / 4294967296;
  };
}

// douyin/src/render.ts
var POSES2 = {
  idle: { x: 345, base: 784, scale: 1.02, faceX: 352, faceY: 235 },
  windup: { x: 332, base: 862, scale: 1, faceX: 352, faceY: 372 },
  slam: { x: 291, base: 732, scale: 0.97, faceX: 352, faceY: 262 },
  sweep: { x: 348, base: 862, scale: 1.02, faceX: 385, faceY: 392 },
  rage: { x: 316, base: 862, scale: 1, faceX: 332, faceY: 478 },
  laugh: { x: 332, base: 862, scale: 1.04, faceX: 338, faceY: 352 },
  tired: { x: 275, base: 811, scale: 0.92, faceX: 332, faceY: 300 },
  splat: { x: 380, base: 862, scale: 0.9, faceX: 340, faceY: 292 },
  "dual-idle": { x: 345, base: 784, scale: 1.02, faceX: 352, faceY: 235 },
  "dual-windup": { x: 332, base: 862, scale: 1, faceX: 332, faceY: 392 },
  "dual-slam": { x: 316, base: 806, scale: 0.92, faceX: 325, faceY: 265 },
  "dual-sweep": { x: 323, base: 862, scale: 1.06, faceX: 340, faceY: 388 }
};
var POSE_H = 0.455;
var LANTERNS = [
  { x: 0.281, y: 0.315 },
  { x: 0.721, y: 0.315 }
];
var EDGE_Y = 0.514;
var LIGHT_LIFE = 0.4;
var STORM = 13;
function shadowsOf(slash, fire) {
  if (slash.kind === "ult") return 6;
  if (slash.of >= 4) return 4;
  if (slash.of > 1) return slash.of;
  return fire > 0.6 ? 1 : 0;
}
var Renderer = class {
  fx = new Fx();
  smile = 0;
  hurt = 0;
  ctx;
  art;
  view;
  vignette = null;
  motes = Array.from({ length: 26 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.4 + Math.random() * 2.6,
    rise: 0.012 + Math.random() * 0.02,
    phase: i * 1.7
  }));
  time = 0;
  pose = "idle";
  poseKick = 0;
  jolt = 0;
  joltDir = 1;
  squash = 0;
  squashVel = 0;
  tilt = 0;
  lastX = 0;
  flameDebt = 0;
  steamDebt = 0;
  blink = 2;
  idleBeat = 0;
  constructor(ctx, art, view) {
    this.ctx = ctx;
    this.art = art;
    this.view = view;
  }
  reset() {
    this.fx.clear();
    this.pose = "idle";
    this.poseKick = 0;
    this.squash = 0;
    this.squashVel = 0;
    this.tilt = 0;
    this.lastX = 0;
    this.smile = 0;
    this.hurt = 0;
    this.idleBeat = 0;
  }
  resized() {
    this.vignette = null;
  }
  press(amount) {
    this.squash = amount;
    this.squashVel = 0;
  }
  slapFace() {
    this.jolt = 1;
    this.joltDir *= -1;
  }
  /** Where the tofu is drawn right now, including jumps and the flight into her face. */
  tofuPoint(sim) {
    const ground = this.view.project(sim.pos.x, sim.pos.y);
    const lift = sim.height * 118 * this.view.px;
    if (sim.counterT >= 0 && sim.counterT < FLY_TIME) {
      const t = sim.counterT / FLY_TIME;
      const face = this.facePoint("windup");
      return {
        x: ground.x + (face.x - ground.x) * t,
        y: ground.y + (face.y - ground.y) * t * t - Math.sin(t * Math.PI) * 60 * this.view.px
      };
    }
    if (sim.stunned) {
      const t = clamp2((sim.counterT - FLY_TIME) / 0.4, 0, 1);
      const face = this.facePoint("splat");
      return {
        x: face.x + (ground.x - face.x) * t,
        y: face.y + (ground.y - face.y) * t * t - Math.sin(t * Math.PI) * 70 * this.view.px
      };
    }
    return { x: ground.x, y: ground.y - lift };
  }
  facePoint(name = this.pose) {
    const spec = POSES2[name];
    const k = this.poseScale(spec);
    const stand = this.view.scene(0.5, EDGE_Y);
    return { x: stand.x + (spec.faceX - spec.x) * k, y: stand.y + (spec.faceY - spec.base) * k };
  }
  hitsXishi(x, y) {
    const stand = this.view.scene(0.5, EDGE_Y);
    const face = this.facePoint();
    return y < stand.y && y > face.y - 90 * this.view.px && Math.abs(x - stand.x) < 115 * this.view.px;
  }
  update(dt, sim) {
    this.time += dt;
    this.fx.update(dt);
    this.poseKick = Math.max(0, this.poseKick - dt * 6);
    this.jolt = Math.max(0, this.jolt - dt * 7);
    this.smile = Math.max(0, this.smile - dt);
    this.hurt = Math.max(0, this.hurt - dt);
    this.squashVel += (-this.squash * 210 - this.squashVel * 9) * dt;
    this.squash += this.squashVel * dt;
    this.blink -= dt;
    if (this.blink < 0) this.blink = 1.8 + Math.random() * 2.6;
    for (const mote of this.motes) {
      mote.y -= mote.rise * dt;
      if (mote.y < 0) mote.y = 1;
    }
    if (!sim) return;
    const speed = (sim.pos.x - this.lastX) / Math.max(dt, 1e-3);
    this.lastX = sim.pos.x;
    this.tilt += (clamp2(speed * 0.09, -0.26, 0.26) - this.tilt) * Math.min(1, dt * 14);
    this.idleBeat += dt * (1.35 + sim.fire * 0.9);
    this.choosePose(sim);
    this.emitAir(dt, sim);
  }
  drawTitle() {
    this.begin();
    this.drawMotes(1);
    this.ctx.restore();
  }
  drawRun(sim) {
    const { ctx, view, fx } = this;
    this.begin();
    const shake = fx.shake * 7 * view.px;
    ctx.translate(Math.sin(this.time * 91) * shake, Math.cos(this.time * 77) * shake * 0.7);
    const zoom = 1.02 + fx.zoom;
    const fx0 = fx.zoom > 0.01 ? fx.focus : { x: view.w / 2, y: view.h * 0.7 };
    ctx.translate(fx0.x, fx0.y);
    ctx.scale(zoom, zoom);
    ctx.translate(-fx0.x - sim.pos.x * 5 * view.px, -fx0.y);
    this.drawScene();
    this.drawLanterns(sim.fire);
    fx.drawSteam(ctx);
    this.drawHeat(sim.fire);
    this.drawXishi(sim);
    this.drawTableLight(sim);
    fx.drawFlames(ctx);
    this.drawScars();
    this.drawHush(sim);
    for (const slash of sim.slashes) this.drawWarning(slash, sim);
    if (sim.rush) this.drawFinishLine(sim);
    const behind = sim.items.filter((item) => item.y >= sim.pos.y && item.y <= 1).sort((a, b) => b.y - a.y);
    const front = sim.items.filter((item) => item.y < sim.pos.y).sort((a, b) => b.y - a.y);
    for (const item of behind) this.drawItem(item);
    for (const pin of sim.pins) if (pin.y >= sim.pos.y) this.drawPin(pin);
    const flying = sim.counterT >= 0 && sim.counterT < FLY_TIME + 0.4;
    if (!flying) this.drawTofu(sim);
    for (const pin of sim.pins) if (pin.y < sim.pos.y) this.drawPin(pin);
    for (const item of front) this.drawItem(item);
    this.drawBlades(sim);
    if (flying) this.drawTofu(sim);
    this.drawMotes(0.7);
    fx.draw(ctx);
    if (sim.dashLeft > 0 || sim.rush) this.drawSpeedLines(sim.dashLeft > 0 ? 0.5 : 0.2);
    fx.drawTexts(ctx);
    ctx.restore();
    this.drawVignette(sim);
  }
  drawFinale(t, sim) {
    const { ctx, view, art } = this;
    const shots = [
      { until: 1.15, image: art.smash, zoom: 1.12 },
      { until: 2.6, image: art.rub, zoom: 1.03 },
      { until: 3.7, image: art.hearts, zoom: 1.03 },
      { until: 99, image: art.kiss, zoom: 1 }
    ];
    const index = Math.max(0, shots.findIndex((shot2) => t < shot2.until));
    const shot = shots[index];
    const start = index === 0 ? 0 : shots[index - 1].until;
    const local = t - start;
    this.begin();
    const punch = index === 0 ? Math.exp(-local * 7) * 0.22 : Math.exp(-local * 9) * 0.06;
    const shakeX = index === 1 ? Math.sin(t * 34) * 5 * view.px : index === 0 ? Math.sin(t * 80) * 12 * view.px * Math.exp(-local * 5) : 0;
    const zoom = shot.zoom + local * 0.022 + punch;
    ctx.translate(view.w / 2 + shakeX, view.h * 0.42);
    ctx.scale(zoom, zoom);
    ctx.translate(-view.w / 2, -view.h * 0.42);
    this.drawCover(shot.image);
    if (index === 3) this.drawSurvivor(sim);
    ctx.restore();
    this.begin();
    if (local < 0.16 && index < 2) {
      ctx.fillStyle = `rgba(255, 246, 230, ${0.8 * (1 - local / 0.16)})`;
      ctx.fillRect(0, 0, view.w, view.h);
    }
    const words = ["\u556A\uFF01", "\u6211\u7684\u8138\uFF01", "\u54A6\u2026\u2026", ""];
    if (words[index]) this.brushText(words[index], view.w * 0.5, view.h * 0.2, 62 * view.px, Math.min(1, local * 8));
    if (index >= 2) {
      for (let i = 0; i < 7; i += 1) {
        const k = (local * 0.55 + i * 0.15) % 1;
        ctx.save();
        ctx.globalAlpha = Math.sin(k * Math.PI) * 0.9;
        ctx.fillStyle = i % 2 ? "#ff7d8c" : "#e03a4c";
        ctx.translate(view.w * (0.3 + i * 0.37 % 0.44) + Math.sin(t * 2 + i) * 10, view.h * (0.5 - k * 0.32));
        heart(ctx, (9 + i % 3 * 4) * view.px);
        ctx.restore();
      }
    }
    ctx.restore();
    this.fx.draw(ctx);
  }
  /** The tofu as it was actually left after the run, set down large in front of her. */
  drawSurvivor(sim) {
    const { ctx, view } = this;
    const at = this.tofuPoint(sim);
    const stand = view.scene(0.5, 0.7);
    const size = 1.6 / view.unit(sim.pos.y) * view.px;
    ctx.save();
    ctx.translate(stand.x, stand.y);
    ctx.scale(size, size);
    ctx.translate(-at.x, -at.y);
    this.smile = 1;
    this.drawTofu(sim);
    ctx.restore();
  }
  begin() {
    this.ctx.save();
  }
  brushText(text, x, y, size, scale) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.06);
    ctx.scale(0.5 + scale * 0.5, 0.5 + scale * 0.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.font = `400 ${size}px ${BRUSH}`;
    ctx.lineWidth = size * 0.18;
    ctx.strokeStyle = "rgba(60, 14, 6, 0.9)";
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = "#ffe9b8";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  choosePose(sim) {
    const dual = sim.hard ? "dual-" : "";
    let next;
    const struck = sim.slashes.find((slash) => slash.struck && slash.age - slash.telegraph < 0.3);
    const coming = sim.slashes.find((slash) => !slash.struck);
    if (sim.mood === "splat") next = "splat";
    else if (sim.mood === "happy" && sim.moodT > 0.16) next = "laugh";
    else if (sim.mood === "deflate" && sim.moodT > 0.2) next = "tired";
    else if (struck) next = struck.style === "sweep" ? `${dual}sweep` : `${dual}slam`;
    else if (sim.pins.some((pin) => pin.y > 0.84)) next = `${dual}sweep`;
    else if (coming) next = coming.kind === "ult" ? "rage" : coming.age > 0.05 ? `${dual}windup` : this.pose;
    else if (sim.ultPending) next = "rage";
    else next = this.idleBeat % 1 < 0.58 ? `${dual}idle` : `${dual}slam`;
    if (next === this.pose) return;
    this.pose = next;
    this.poseKick = 1;
  }
  poseScale(spec) {
    return this.view.h * POSE_H / 864 * spec.scale;
  }
  drawXishi(sim) {
    const image = this.art.poses[this.pose];
    if (!drawable(image)) return;
    const { ctx, view } = this;
    const spec = POSES2[this.pose];
    const k = this.poseScale(spec);
    const stand = view.scene(0.5, EDGE_Y);
    const down = this.pose.endsWith("slam");
    const kick = this.poseKick * this.poseKick;
    const breathe = Math.sin(this.time * 2.6) * 6e-3;
    const sy = 1 + breathe + (down ? -0.07 : 0.06) * kick;
    const sx = 1 - breathe * 0.5 + (down ? 0.05 : -0.035) * kick;
    const lean = this.jolt * this.joltDir * 0.12 + (this.pose === "rage" ? Math.sin(this.time * 46) * 8e-3 : 0);
    const follow = clamp2(sim.pos.x, -1, 1) * 10 * view.px;
    ctx.save();
    if (this.pose === "rage") {
      const glow = 240 * view.px;
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.5 + Math.sin(this.time * 18) * 0.12;
      ctx.drawImage(glowSprite("255, 96, 24"), stand.x - glow, stand.y - glow * 1.75, glow * 2, glow * 2);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
    ctx.translate(stand.x + follow + this.jolt * this.joltDir * 12 * view.px, stand.y + 2);
    ctx.rotate(lean);
    ctx.scale(sx, sy);
    ctx.drawImage(image, -spec.x * k, -spec.base * k, 648 * k, 864 * k);
    ctx.restore();
  }
  drawScene() {
    const image = this.art.play;
    if (!drawable(image)) return;
    const { view } = this;
    this.ctx.drawImage(image, view.ox, view.oy, 720 * view.scale, 1280 * view.scale);
  }
  drawCover(image) {
    if (!drawable(image)) return;
    const { view } = this;
    this.ctx.drawImage(image, view.ox, view.oy, 720 * view.scale, 1280 * view.scale);
  }
  drawLanterns(fire) {
    const { ctx, view } = this;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    LANTERNS.forEach((lantern, i) => {
      const p = view.scene(lantern.x, lantern.y);
      const flicker = 0.34 + Math.sin(this.time * 3.1 + i * 2) * 0.05 + Math.sin(this.time * 11 + i) * 0.03;
      const r = (150 + fire * 40) * view.px;
      ctx.globalAlpha = flicker;
      ctx.drawImage(glowSprite("255, 176, 84"), p.x - r, p.y - r, r * 2, r * 2);
    });
    ctx.restore();
  }
  drawHeat(fire) {
    if (fire < 0.03) return;
    const { ctx, view } = this;
    const p = view.scene(0.5, EDGE_Y);
    const r = 260 * view.px;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = fire * (0.5 + Math.sin(this.time * 13) * 0.08);
    ctx.drawImage(glowSprite("255, 92, 26"), p.x - r, p.y - r * 0.9, r * 2, r * 1.8);
    ctx.restore();
  }
  drawTableLight(sim) {
    const { ctx, view } = this;
    const edge = view.scene(0.5, EDGE_Y);
    const r = view.boardWidth(1) * 0.36;
    ctx.save();
    if (!this.pose.endsWith("slam")) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, edge.y, view.w, r);
      ctx.clip();
      ctx.translate(edge.x, edge.y);
      ctx.scale(1, 0.26);
      const shade = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
      shade.addColorStop(0, "rgba(30, 12, 4, 0.6)");
      shade.addColorStop(1, "rgba(30, 12, 4, 0)");
      ctx.fillStyle = shade;
      ctx.fillRect(-r, 0, r * 2, r);
      ctx.restore();
    }
    if (sim.fire > 0.05) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = sim.fire * 0.42;
      const glow = 230 * view.px;
      ctx.drawImage(glowSprite("255, 110, 30"), edge.x - glow, edge.y - glow * 0.2, glow * 2, glow * 1.1);
    }
    ctx.restore();
  }
  emitAir(dt, sim) {
    const { view, fx } = this;
    this.steamDebt += dt * (fx.low ? 1.5 : 3.2);
    while (this.steamDebt > 1) {
      this.steamDebt -= 1;
      const p = view.scene(Math.random() < 0.5 ? 0.3 + Math.random() * 0.08 : 0.62 + Math.random() * 0.1, 0.49);
      fx.puff("steam", p.x, p.y, (Math.random() - 0.5) * 14, -34 * view.px, 34 * view.px, 2.8, 0.1);
    }
    const heat = sim.fire;
    if (heat < 0.08) return;
    this.flameDebt += dt * (fx.low ? 26 : 62) * heat;
    while (this.flameDebt > 1) {
      this.flameDebt -= 1;
      const side = Math.random();
      const v = side < 0.45 ? 1 : 0.35 + Math.random() * 0.65;
      const u = side < 0.45 ? Math.random() * 2 - 1 : Math.random() < 0.5 ? -1.04 : 1.04;
      const p = view.project(u, v);
      fx.puff("flame", p.x, p.y, (Math.random() - 0.5) * 22, -(60 + Math.random() * 90) * view.px, (16 + heat * 26) * view.unit(v), 0.34 + heat * 0.34, 0.5);
    }
  }
  drawScars() {
    const { ctx, view } = this;
    ctx.save();
    for (const scar of this.fx.scars) {
      const [a, b, c, d] = view.band(scar.line, scar.heavy ? 0.012 : 7e-3);
      ctx.globalAlpha = Math.min(1, scar.life / 2.5) * 0.7;
      ctx.fillStyle = "#3a1c0c";
      trace(ctx, [a, b, c, d]);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 214, 158, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(b.x + 1, b.y);
      ctx.lineTo(c.x + 1, c.y);
      ctx.stroke();
      const hot = scar.life - 6.3;
      if (hot > 0) {
        const { from, to } = view.ends(scar.line);
        ctx.globalCompositeOperation = "lighter";
        beam(ctx, from, to, 2.4 * view.px * hot, scar.heavy ? EMBER : GOLD, hot * 1.3);
        ctx.globalCompositeOperation = "source-over";
      }
    }
    ctx.restore();
  }
  drawWarning(slash, sim) {
    if (slash.resolved || slash.struck || slash.hold > 0 && slash.style === "storm") return;
    const { ctx, view } = this;
    const sweep = slash.style === "sweep";
    const waiting = slash.hold > 0;
    const t = waiting ? 0 : clamp2(slash.age / slash.telegraph, 0, 1);
    const appear = waiting ? 0.35 : clamp2(slash.age / 0.12, 0, 1);
    const color = sweep ? slash.kind === "ult" ? "255, 92, 30" : "255, 186, 60" : slash.locked ? "255, 58, 40" : "255, 240, 214";
    const half = sweep ? slash.kind === "ult" ? 0.075 : 0.05 : slash.locked ? 0.055 : 0.03;
    const band = view.band(slash.line, half);
    const pulse = 0.75 + Math.sin(this.time * (14 + t * 22)) * 0.25;
    ctx.save();
    ctx.globalAlpha = appear;
    ctx.fillStyle = `rgba(${color}, ${0.16 + t * 0.14})`;
    trace(ctx, band);
    ctx.fill();
    const [a, b, c, d] = band;
    const mix = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    const fill = sweep ? [a, mix(a, b, t), mix(d, c, t), d] : [a, b, mix(b, c, t), mix(a, d, t)];
    ctx.fillStyle = `rgba(${color}, ${(0.34 + t * 0.34) * pulse})`;
    trace(ctx, fill);
    ctx.fill();
    ctx.strokeStyle = `rgba(${color}, 0.95)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (sweep) {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(c.x, c.y);
    } else {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(d.x, d.y);
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
    }
    if (!sweep) {
      const { a: top, b: end } = this.reach(slash);
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(end.x, end.y);
    }
    if (!slash.locked) ctx.setLineDash([9, 7]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (sweep) {
      const y = (a.y + d.y) / 2;
      const size = 9 * view.unit(sim.pos.y);
      ctx.strokeStyle = "rgba(255, 248, 226, 0.95)";
      ctx.lineWidth = 3.4 * view.px;
      ctx.lineJoin = "round";
      for (let i = -2; i <= 2; i += 1) {
        const x = (a.x + b.x) / 2 + i * view.boardWidth(sim.pos.y) * 0.2;
        const rise = this.time * 2.4 % 1 * 7;
        ctx.beginPath();
        ctx.moveTo(x - size, y + size * 0.5 - rise);
        ctx.lineTo(x, y - size * 0.6 - rise);
        ctx.lineTo(x + size, y + size * 0.5 - rise);
        ctx.stroke();
      }
    } else if (!slash.locked) {
      const p = view.project(-(slash.line.ny * sim.pos.y + slash.line.c) / slash.line.nx, sim.pos.y);
      const r = 40 * view.unit(sim.pos.y) * (1.5 - t * 0.6);
      ctx.strokeStyle = "rgba(255, 246, 226, 0.95)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  /** Where a blade of light starts and ends. It runs well past the table on both sides. */
  reach(slash) {
    const { from, to, sweep } = this.view.ends(slash.line);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (sweep) {
      const lean = (slash.index % 2 ? -1 : 1) * (slash.kind === "ult" ? 0 : 0.075) * dx;
      const flip = slash.index % 2 ? -1 : 1;
      const a = { x: from.x - dx * 0.5, y: from.y - lean };
      const b = { x: to.x + dx * 0.5, y: to.y + lean };
      return flip > 0 ? { a, b } : { a: b, b: a };
    }
    return { a: { x: from.x - dx * 0.92, y: from.y - dy * 0.92 }, b: { x: to.x + dx * 0.7, y: to.y + dy * 0.7 } };
  }
  /** How bright a blade is `since` seconds after it was let go, from 0 to 1. */
  glow(since) {
    if (since < 0 || since > LIGHT_LIFE) return 0;
    if (since < 0.05) return since / 0.05;
    return since < 0.12 ? 1 : (1 - (since - 0.12) / (LIGHT_LIFE - 0.12)) ** 2;
  }
  /** The room goes dark for the instant a blade is out, so the light stands alone. */
  drawHush(sim) {
    let dark = 0;
    for (const slash of sim.slashes) {
      if (slash.struck) dark = Math.max(dark, this.glow(slash.age - slash.telegraph) * (slash.of > 1 || slash.kind === "ult" ? 0.62 : 0.46));
      else if (slash.kind === "ult") dark = Math.max(dark, clamp2(slash.age / slash.telegraph, 0, 1) * 0.5);
    }
    if (dark < 0.02) return;
    const { ctx, view } = this;
    ctx.fillStyle = `rgba(8, 6, 18, ${dark})`;
    ctx.fillRect(-view.w * 0.2, -view.h * 0.2, view.w * 1.4, view.h * 1.4);
  }
  drawBlades(sim) {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const slash of sim.slashes) {
      if (slash.kind === "ult") this.drawStorm(slash);
      if (!slash.struck) continue;
      this.drawSwing(slash, sim.fire);
      this.drawLight(slash, sim.fire);
    }
    ctx.restore();
  }
  drawLight(slash, fire) {
    const { ctx, view } = this;
    const since = slash.age - slash.telegraph;
    const { a, b } = this.reach(slash);
    const heavy = slash.kind === "ult";
    const color = heavy ? EMBER : fire > 0.6 ? GOLD : STEEL;
    const size = (heavy ? 13 : slash.of > 2 ? 5.5 : 7.5) * view.px;
    const out = clamp2(since / 0.05, 0, 1);
    const tip = { x: a.x + (b.x - a.x) * out, y: a.y + (b.y - a.y) * out };
    const light = this.glow(since);
    const nx = -(b.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y);
    const ny = (b.x - a.x) / Math.hypot(b.x - a.x, b.y - a.y);
    const shadows = this.fx.low ? Math.min(2, shadowsOf(slash, fire)) : shadowsOf(slash, fire);
    for (let i = 1; i <= shadows; i += 1) {
      const side = i % 2 ? 1 : -1;
      const off = side * Math.ceil(i / 2) * 9 * view.px * (0.5 + since * 2.4);
      const late = this.glow(since - i * 0.022);
      beam(ctx, { x: a.x + nx * off * 0.3, y: a.y + ny * off * 0.3 }, { x: tip.x + nx * off, y: tip.y + ny * off }, size * 0.22, color, late * (0.62 - i * 0.07));
    }
    beam(ctx, a, tip, size * (0.35 + light * 0.65), color, light);
  }
  /** The arc her hands draw, with one cleaver for a single chop and a fan of them for more. */
  drawSwing(slash, fire) {
    const { ctx, view } = this;
    const since = slash.age - slash.telegraph;
    const heavy = slash.kind === "ult";
    const sweep = slash.style === "sweep";
    const light = this.glow(since);
    if (light < 0.02) return;
    const { from, to } = view.ends(slash.line);
    const hand = view.scene(0.5, sweep ? 0.45 : 0.4);
    const dir = sweep ? slash.index % 2 ? -1 : 1 : from.x >= hand.x ? 1 : -1;
    const aim = sweep ? Math.PI * 0.5 - dir * 0.95 : Math.atan2(from.y - hand.y, (from.x - hand.x) * 0.9 + (to.x - from.x) * 0.1);
    const ease = 1 - (1 - clamp2(since / 0.09, 0, 1)) ** 3;
    const span = sweep ? 2.5 : 1.9;
    const end = aim - dir * span * (1 - ease);
    const r = (sweep ? 172 : 150) * view.px * (heavy ? 1.2 : 1);
    const color = heavy ? EMBER : fire > 0.6 ? GOLD : STEEL;
    const shadows = shadowsOf(slash, fire);
    for (let i = shadows; i >= 0; i -= 1) {
      crescent(ctx, hand, r * (1 - i * 0.075), end - dir * i * 0.13, dir * span * (0.62 - i * 0.05), (30 - i * 3.5) * view.px, color, light * (i === 0 ? 0.8 : 0.34));
    }
    const cleaver = this.art.sprites.cleaver;
    if (!drawable(cleaver)) return;
    const length = (heavy ? 150 : 116) * view.px;
    const height = length * cleaver.naturalHeight / cleaver.naturalWidth;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    for (let i = shadows; i >= 0; i -= 1) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, light * 1.5) * (i === 0 ? 1 : 0.5 - i * 0.055);
      ctx.translate(hand.x, hand.y);
      ctx.rotate(end - dir * i * 0.27);
      if (dir < 0) ctx.scale(1, -1);
      ctx.drawImage(cleaver, r - length * 0.86, -height * 0.5, length, height);
      ctx.restore();
    }
    ctx.restore();
  }
  /** Her ult fills the air with blades: thin red lines while she winds up, then light. */
  drawStorm(slash) {
    const { ctx, view } = this;
    const t = slash.age / slash.telegraph;
    const count = this.fx.low ? 7 : STORM;
    const middle = view.scene(0.5, 0.6);
    for (let i = 0; i < count; i += 1) {
      const angle = (i % 2 ? 1 : -1) * (0.35 + scatter(slash.id, i) * 0.95);
      const x = middle.x + (scatter(slash.id, i + 50) - 0.5) * view.w * 0.95;
      const y = middle.y + (scatter(slash.id, i + 90) - 0.5) * view.h * 0.2;
      const half = view.h * (0.55 + scatter(slash.id, i + 130) * 0.25);
      const a = { x: x - Math.cos(angle) * half, y: y - Math.sin(angle) * half };
      const b = { x: x + Math.cos(angle) * half, y: y + Math.sin(angle) * half };
      const shown = clamp2((t - 0.25 - i / count * 0.55) * 7, 0, 1);
      if (!slash.struck) {
        if (shown <= 0) continue;
        beam(ctx, a, { x: a.x + (b.x - a.x) * shown, y: a.y + (b.y - a.y) * shown }, 0.7 * view.px, "255, 40, 34", 0.75);
        continue;
      }
      const light = this.glow(slash.age - slash.telegraph - i * 0.012);
      beam(ctx, a, b, 5 * view.px * light, i % 3 === 0 ? EMBER : i % 3 === 1 ? STEEL : GOLD, light);
    }
  }
  drawItem(item) {
    if (item.y > 1 || item.y < -0.03) return;
    const { ctx, view } = this;
    const unit = view.unit(item.y);
    const p = view.project(item.x, item.y);
    const alpha = Math.min(1, (1 - item.y) * 9, (item.y + 0.03) * 14);
    const bean = item.kind === "bean";
    const size = (bean ? 25 : item.kind === "gold" ? 34 : 46) * unit;
    const bob = Math.sin(this.time * 5 + item.id) * 2.4 * unit;
    const lift = (item.air ? 74 : bean ? 7 : 14) * unit + bob;
    ctx.save();
    ctx.globalAlpha = alpha * 0.32;
    ctx.fillStyle = "#1d0c04";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 3 * unit, size * 0.42, size * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!bean) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha * (0.5 + Math.sin(this.time * 6 + item.id) * 0.12);
      const glow = item.kind === "scallion" ? "120, 220, 90" : item.kind === "bowl" ? "110, 170, 255" : "255, 196, 74";
      const r = size * 1.15;
      ctx.drawImage(glowSprite(glow), p.x - r, p.y - lift - r, r * 2, r * 2);
      ctx.globalCompositeOperation = "source-over";
    }
    if (item.air) {
      ctx.globalAlpha = alpha * 0.7;
      ctx.strokeStyle = "rgba(255, 230, 160, 0.9)";
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - lift + size * 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y - lift);
    if (bean) ctx.rotate(this.time * 3.4 + item.id);
    else ctx.rotate(Math.sin(this.time * 3 + item.id) * 0.12);
    this.sprite(item.kind, size);
    ctx.restore();
  }
  sprite(name, size) {
    const image = this.art.sprites[name];
    if (!drawable(image)) return;
    const k = size / Math.max(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * k;
    const h = image.naturalHeight * k;
    this.ctx.drawImage(image, -w / 2, -h / 2, w, h);
  }
  drawPin(pin) {
    const image = this.art.sprites.pin;
    if (!drawable(image) || pin.y < -0.08) return;
    const { ctx, view } = this;
    const unit = view.unit(pin.y);
    const p = view.project(0, pin.y);
    const width = view.boardWidth(pin.y) * 1.1;
    const height = 34 * unit;
    const alpha = Math.min(1, (pin.y + 0.08) * 9);
    ctx.save();
    ctx.globalAlpha = alpha * 0.4;
    ctx.fillStyle = "#1d0c04";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 5 * unit, width * 0.48, 9 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    const y = p.y - height * 0.55 + Math.sin(pin.spin * 2) * 1.6 * unit;
    ctx.drawImage(image, p.x - width / 2, y - height / 2, width, height);
    ctx.globalAlpha = alpha * 0.35;
    ctx.strokeStyle = "#fff0cc";
    ctx.lineWidth = 2 * unit;
    for (let i = 0; i < 3; i += 1) {
      const k = ((pin.spin * 0.35 + i / 3) % 1 + 1) % 1;
      const ly = y - height * 0.42 + k * height * 0.84;
      ctx.globalAlpha = alpha * 0.4 * Math.sin(k * Math.PI);
      ctx.beginPath();
      ctx.moveTo(p.x - width * 0.31, ly);
      ctx.lineTo(p.x + width * 0.31, ly);
      ctx.stroke();
    }
    ctx.restore();
  }
  drawFinishLine(sim) {
    const { ctx, view } = this;
    const pulse = 0.35 + Math.sin(this.time * 7) * 0.15;
    const [a, b, c, d] = [view.project(-0.98, 0.99), view.project(0.98, 0.99), view.project(0.98, 0.93), view.project(-0.98, 0.93)];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255, 208, 110, ${pulse * clamp2((sim.distance - 250) / 20, 0, 1)})`;
    trace(ctx, [a, b, c, d]);
    ctx.fill();
    ctx.restore();
  }
  drawTofu(sim) {
    const { ctx, view } = this;
    const hop = sim.height;
    const at = this.tofuPoint(sim);
    const airborne = sim.counterT >= 0 && sim.counterT < FLY_TIME + 0.4;
    const depth = view.unit(sim.pos.y);
    const face = airborne ? 1.15 : 1;
    const ground = view.project(sim.pos.x, sim.pos.y);
    const local = sim.tofu.map((p) => {
      const q = view.project(sim.pos.x + p.x, sim.pos.y + p.y);
      return { x: q.x - ground.x, y: q.y - ground.y };
    });
    const sx = 1 - this.squash * 0.55;
    const sy = 1 + this.squash * 0.55;
    const wobble = Math.sin(this.time * 9) * 0.35 * depth;
    const height = 33 * depth * sy * (1 + hop * 0.08);
    const top = local.map((p) => ({ x: p.x * sx * face + wobble, y: p.y * sx * face - height }));
    const box = bounds(top);
    const width = box.maxX - box.minX;
    if (!airborne) {
      ctx.save();
      const shadow = 1 - hop * 0.45;
      ctx.fillStyle = `rgba(28, 10, 2, ${0.46 * shadow})`;
      ctx.beginPath();
      ctx.ellipse(ground.x + 3, ground.y + 7 * depth, width * 0.58 * shadow, 13 * depth * shadow, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (sim.aroma >= 1 || sim.invulnerable > 0.1) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.55 + Math.sin(this.time * 9) * 0.15;
      const r = 66 * depth;
      ctx.drawImage(glowSprite(sim.aroma >= 1 ? "255, 206, 92" : "255, 255, 255"), at.x - r, at.y - height * 0.5 - r, r * 2, r * 2);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(at.x, at.y);
    if (airborne) ctx.rotate((sim.counterT < FLY_TIME ? 1 : -1) * sim.counterT * 13);
    else ctx.transform(1, 0, -this.tilt, 1, 0, 0);
    ctx.lineJoin = "round";
    const lower = top.map((p) => ({ x: p.x, y: p.y + height }));
    const side = ctx.createLinearGradient(0, box.minY, 0, box.maxY + height);
    side.addColorStop(0, "#f6e9d0");
    side.addColorStop(0.55, "#efdcba");
    side.addColorStop(1, "#c79f6c");
    ctx.fillStyle = side;
    ctx.strokeStyle = side;
    ctx.lineWidth = 5 * depth;
    for (let i = 0; i < top.length; i += 1) {
      const j = (i + 1) % top.length;
      trace(ctx, [top[i], top[j], lower[j], lower[i]]);
      ctx.fill();
      ctx.stroke();
    }
    const cap = ctx.createLinearGradient(box.minX, box.minY, box.maxX, box.maxY);
    cap.addColorStop(0, "#ffffff");
    cap.addColorStop(0.55, "#fffaf0");
    cap.addColorStop(1, "#f7e8cd");
    ctx.fillStyle = cap;
    ctx.strokeStyle = cap;
    trace(ctx, top);
    ctx.fill();
    ctx.stroke();
    if (width > 26 * depth) {
      const c = centroid(top);
      ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
      ctx.beginPath();
      ctx.ellipse(c.x - width * 0.2, c.y - (box.maxY - box.minY) * 0.12, width * 0.17, (box.maxY - box.minY) * 0.12, -0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(214, 178, 124, 0.35)";
    ctx.lineWidth = 1.2;
    trace(ctx, top);
    ctx.stroke();
    this.drawTofuFace(sim, box.minX, box.maxX, box.maxY, height, depth);
    if (sim.shield) {
      const bowl = this.art.sprites.bowl;
      if (drawable(bowl)) {
        const w = Math.max(34 * depth, width * 0.72);
        const h = w * bowl.naturalHeight / bowl.naturalWidth;
        ctx.drawImage(bowl, (box.minX + box.maxX) / 2 - w / 2, box.minY - h * 0.62, w, h);
      }
    }
    ctx.restore();
  }
  drawTofuFace(sim, minX, maxX, top, height, unit) {
    const { ctx } = this;
    const width = maxX - minX;
    const danger = sim.slashes.find((slash) => !slash.resolved && slash.hold <= 0);
    const scared = Boolean(danger && danger.telegraph - danger.age < 0.5) || sim.pins.some((pin) => !pin.judged && pin.y - sim.pos.y < 0.3);
    const cx = (minX + maxX) / 2 + this.tilt * 14 * unit;
    const cy = top + height * 0.44;
    const spread = Math.min(12.5 * unit, width * 0.2);
    const eye = Math.min(4.3 * unit, width * 0.09);
    const happy = this.smile > 0 || sim.stunned;
    ctx.save();
    ctx.lineCap = "round";
    ctx.fillStyle = "rgba(240, 120, 104, 0.5)";
    ctx.beginPath();
    ctx.ellipse(cx - spread * 1.62, cy + eye * 1.25, eye * 1.05, eye * 0.62, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + spread * 1.62, cy + eye * 1.25, eye * 1.05, eye * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#38200f";
    ctx.fillStyle = "#38200f";
    ctx.lineWidth = Math.max(1.4, eye * 0.48);
    for (const dir of [-1, 1]) {
      const x = cx + dir * spread;
      ctx.beginPath();
      if (this.hurt > 0) {
        ctx.moveTo(x - eye * dir * 0.8, cy - eye * 0.8);
        ctx.lineTo(x + eye * dir * 0.5, cy);
        ctx.lineTo(x - eye * dir * 0.8, cy + eye * 0.8);
        ctx.stroke();
      } else if (happy) {
        ctx.arc(x, cy + eye * 0.5, eye * 0.95, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      } else if (this.blink < 0.11) {
        ctx.moveTo(x - eye * 0.8, cy);
        ctx.lineTo(x + eye * 0.8, cy);
        ctx.stroke();
      } else {
        const r = scared ? eye * 1.18 : eye;
        ctx.ellipse(x, cy, r * 0.86, r, 0, 0, Math.PI * 2);
        ctx.fill();
        const look = danger && Math.abs(danger.line.nx) > 0.2 ? clamp2(-danger.line.c / danger.line.nx - sim.pos.x, -0.4, 0.4) * r : 0;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x + look - r * 0.22, cy - r * 0.34, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#38200f";
      }
    }
    ctx.beginPath();
    const my = cy + eye * 1.5;
    if (this.hurt > 0 || scared) {
      ctx.ellipse(cx, my + eye * 0.25, eye * 0.42, eye * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.arc(cx, my - eye * 0.5, eye * (happy ? 0.85 : 0.6), Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    if (scared) {
      ctx.fillStyle = "#8fd4ff";
      ctx.beginPath();
      ctx.ellipse(cx + spread * 1.9, cy - eye * 1.2 + Math.sin(this.time * 16) * 1.4, eye * 0.42, eye * 0.78, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  drawMotes(strength) {
    const { ctx, view } = this;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const sprite = glowSprite("255, 206, 120");
    for (const mote of this.motes) {
      const x = (mote.x + Math.sin(this.time * 0.5 + mote.phase) * 0.02) * view.w;
      const size = mote.r * 4 * view.px;
      ctx.globalAlpha = strength * (0.24 + Math.sin(this.time * 2 + mote.phase) * 0.16);
      ctx.drawImage(sprite, x - size, mote.y * view.h - size, size * 2, size * 2);
    }
    ctx.restore();
  }
  drawSpeedLines(strength) {
    const { ctx, view } = this;
    const c = view.scene(0.5, 0.5);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(255, 232, 186, ${strength})`;
    ctx.lineWidth = 2 * view.px;
    ctx.beginPath();
    for (let i = 0; i < 20; i += 1) {
      const angle = i / 20 * Math.PI * 2 + Math.sin(i * 7.3) * 0.12;
      const k = (this.time * 2.6 + i * 0.37) % 1;
      const r = (0.4 + k * 0.55) * view.h;
      const length = 46 * view.px * (0.4 + k);
      ctx.moveTo(c.x + Math.cos(angle) * r, c.y + Math.sin(angle) * r);
      ctx.lineTo(c.x + Math.cos(angle) * (r + length), c.y + Math.sin(angle) * (r + length));
    }
    ctx.stroke();
    ctx.restore();
  }
  drawVignette(sim) {
    const { ctx, view, fx } = this;
    if (!this.vignette) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(view.w / 4));
      canvas.height = Math.max(1, Math.ceil(view.h / 4));
      const g = canvas.getContext("2d");
      if (g) {
        const cx = canvas.width / 2;
        const cy = canvas.height * 0.56;
        const fill = g.createRadialGradient(cx, cy, canvas.height * 0.26, cx, cy, canvas.height * 0.72);
        fill.addColorStop(0, "rgba(14, 5, 2, 0)");
        fill.addColorStop(1, "rgba(14, 5, 2, 0.72)");
        g.fillStyle = fill;
        g.fillRect(0, 0, canvas.width, canvas.height);
      }
      this.vignette = canvas;
    }
    ctx.drawImage(this.vignette, 0, 0, view.w, view.h);
    const ult = sim.slashes.some((slash) => slash.kind === "ult" && !slash.resolved);
    if (ult || sim.slow > 0) {
      ctx.fillStyle = ult ? "rgba(90, 8, 0, 0.2)" : "rgba(255, 226, 150, 0.09)";
      ctx.fillRect(0, 0, view.w, view.h);
    }
    if (fx.flash > 0) {
      ctx.fillStyle = `rgba(${fx.flashColor}, ${Math.min(0.85, fx.flash)})`;
      ctx.fillRect(0, 0, view.w, view.h);
    }
  }
};

// douyin/src/store.ts
var PREFIX = "doufu-xishi-";
function read(key) {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
  }
}
function readList(key, known) {
  try {
    const raw = JSON.parse(read(key) ?? "[]");
    return Array.isArray(raw) ? known.filter((id) => raw.includes(id)) : [];
  } catch {
    return [];
  }
}
function readNumber(key) {
  const value = Number(read(key) ?? "0");
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}
var store = {
  sensitivity() {
    const value = read("sens");
    return value === "slow" || value === "fast" ? value : "normal";
  },
  setSensitivity: (value) => write("sens", value),
  muted: () => read("muted") === "1",
  setMuted: (value) => write("muted", value ? "1" : "0"),
  learned: () => read("learned") === "1",
  setLearned: (value) => write("learned", value ? "1" : "0"),
  bestPercent: (mode) => readNumber(`best-${mode}`),
  setBestPercent: (mode, value) => write(`best-${mode}`, value.toFixed(1)),
  bestScore: (mode) => readNumber(`score-${mode}`),
  setBestScore: (mode, value) => write(`score-${mode}`, String(value)),
  ultDodges: () => Math.floor(readNumber("ult-dodges")),
  setUltDodges: (value) => write("ult-dodges", String(value)),
  achievements: () => readList("achievements", ACHIEVEMENTS.map((item) => item.id)),
  addAchievements(ids) {
    write("achievements", JSON.stringify([...store.achievements(), ...ids]));
  },
  dishes: () => readList("dishes", DISHES.map((item) => item.id)),
  addDishes(ids) {
    const owned = store.dishes();
    const fresh = ids.filter((id) => !owned.includes(id));
    if (fresh.length > 0) write("dishes", JSON.stringify([...owned, ...fresh]));
    return fresh;
  }
};

// douyin/src/view.ts
var SCENE_W = 720;
var SCENE_H = 1280;
var NEAR = { left: 0.12, right: 0.88, y: 0.84 };
var FAR = { left: 0.315, right: 0.685, y: 0.518 };
var View = class {
  w = 1;
  h = 1;
  scale = 1;
  ox = 0;
  oy = 0;
  resize(w, h) {
    this.w = w;
    this.h = h;
    this.scale = Math.max(w / SCENE_W, h / SCENE_H);
    this.ox = (w - SCENE_W * this.scale) / 2;
    this.oy = (h - SCENE_H * this.scale) / 2;
  }
  scene(fx, fy) {
    return { x: this.ox + fx * SCENE_W * this.scale, y: this.oy + fy * SCENE_H * this.scale };
  }
  project(u, v) {
    const left = NEAR.left + (FAR.left - NEAR.left) * v;
    const right = NEAR.right + (FAR.right - NEAR.right) * v;
    return this.scene(left + (right - left) * ((u + 1) / 2), NEAR.y + (FAR.y - NEAR.y) * v);
  }
  /** Size of one design pixel (a 390x844 phone) at board depth v. */
  unit(v) {
    const near = NEAR.right - NEAR.left;
    const far = FAR.right - FAR.left;
    return (near + (far - near) * v) / near * 1.12 * (this.h / 844);
  }
  get px() {
    return this.h / 844;
  }
  boardWidth(v) {
    return this.project(1, v).x - this.project(-1, v).x;
  }
  /** The strip of table around a cut, as a projected quad from far to near (or left to right). */
  band(line, half) {
    if (Math.abs(line.nx) < 0.2) {
      const y = -line.c / line.ny;
      return [
        this.project(-1.02, y + half),
        this.project(1.02, y + half),
        this.project(1.02, y - half),
        this.project(-1.02, y - half)
      ];
    }
    const at = (v) => -(line.ny * v + line.c) / line.nx;
    const far = at(0.99);
    const near = at(0);
    return [
      this.project(far - half, 0.99),
      this.project(far + half, 0.99),
      this.project(near + half, 0),
      this.project(near - half, 0)
    ];
  }
  ends(line) {
    if (Math.abs(line.nx) < 0.2) {
      const y = -line.c / line.ny;
      return { from: this.project(-1.05, y), to: this.project(1.05, y), fromV: y, toV: y, sweep: true };
    }
    const at = (v) => -(line.ny * v + line.c) / line.nx;
    return { from: this.project(at(0.99), 0.99), to: this.project(at(0), 0), fromV: 0.99, toV: 0, sweep: false };
  }
};

// douyin/src/session.ts
var LESSONS = {
  move: "\u5DE6\u53F3\u62D6\u52A8\uFF0C\u63A5\u4F4F\u9EC4\u8C46",
  dodge: "\u7EA2\u8272\u662F\u843D\u5200\u7684\u5730\u65B9\uFF0C\u8EB2\u5F00\u5B83",
  jump: "\u9EC4\u8272\u6A2A\u5200\u8EB2\u4E0D\u6389\uFF0C\u4E0A\u6ED1\u8DF3\u8FC7\u53BB",
  counter: "\u8C46\u9999\u6EE1\u4E86\uFF0C\u70B9\u300C\u7CCA\u8138\u300D\uFF0C\u518D\u8FDE\u70B9\u5C4F\u5E55"
};
var FONT = '"Ma Shan Zheng", "STKaiti", "KaiTi", "PingFang SC", "Noto Sans SC", sans-serif';
function createSession() {
  const audio = new WorkshopAudio();
  audio.setMuted(store.muted());
  const view = new View();
  let art = null;
  let renderer = null;
  let canvas = null;
  let ctx = null;
  let screen = "load";
  let mode = "easy";
  let sim = null;
  let sensitivity = store.sensitivity();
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
  let hits = [];
  let lastRun = null;
  const pointer = { id: -1, startX: 0, startY: 0, lastX: 0, at: 0, moved: 0, swiped: false, hit: "" };
  const dishes = {};
  let feedMode = false;
  let onFeedEnter = null;
  function topSafe(safeTop = 0) {
    return Math.max(28, safeTop + 18);
  }
  function setScreen(next) {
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
  function begin(next) {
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
    showBanner("\u63A5\u7740\u6765");
    setScreen("play");
  }
  function showBanner(line) {
    banner = line;
    bannerTimer = 1.1;
  }
  function say(line) {
    speech = line;
    speechTimer = 1.3;
  }
  function toast(line) {
    toastLine = line;
    toastTimer = 2.2;
  }
  function pick(items) {
    return items[Math.floor(Math.random() * items.length)];
  }
  function tryCounter() {
    if (!sim || sim.counter() || sim.counterT >= 0) return;
    const p = renderer.tofuPoint(sim);
    renderer.fx.text("\u8C46\u9999\u8FD8\u4E0D\u591F", p.x, p.y - 50 * view.px, "#f0d7b0", 22 * view.px, 0.7);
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
      }
    );
  }
  function attach(nextCanvas, nextCtx) {
    canvas = nextCanvas;
    ctx = nextCtx;
    view.resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height);
    if (!art) startLoad();
    else if (!renderer) renderer = new Renderer(ctx, art, view);
  }
  function resize(w, h) {
    view.resize(w, h);
    renderer?.resized();
  }
  function pauseIfPlaying() {
    if (screen === "play") setScreen("pause");
    audio.stopMusic();
  }
  function roundRect(x, y, w, h, r) {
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
  function button(id, x, y, w, h, fill, label, sub = "") {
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
  function drawCover(image) {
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
  function drawHud(safeTop) {
    if (!ctx || !sim || screen !== "play" && screen !== "pause") return;
    const top = topSafe(safeTop);
    ctx.save();
    const percentLabel = sim.percent.toFixed(0) + "%";
    ctx.font = "24px " + FONT;
    const cardW = Math.max(124, 30 + ctx.measureText("\u8C46\u8150").width + 12 + ctx.measureText(percentLabel).width);
    roundRect(16, top, cardW, 58, 14);
    ctx.fillStyle = sim.percent < 30 ? "rgba(142, 28, 14, 0.86)" : "rgba(28, 12, 6, 0.72)";
    ctx.fill();
    ctx.fillStyle = "#f3d7b0";
    ctx.font = "13px " + FONT;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("\u8C46\u8150", 30, top + 20);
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
    ctx.fillText("\xD7" + sim.multiplier, view.w / 2, top + 50);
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
      ctx.fillText("\u8DF3\u8FC7\u6559\u5B66", view.w / 2, boxY + 52);
    }
    if (sim.stunned && sim.counterT < FLY_TIME + STUN_TIME - 0.25) {
      ctx.fillStyle = "#ffe07a";
      ctx.font = "34px " + FONT;
      ctx.fillText("\u8FDE\u70B9\uFF01", view.w / 2, view.h * 0.55);
    }
    const jump = { id: "jump", x: view.w - 108, y: view.h - 132, w: 88, h: 88 };
    const counter = { id: "counter", x: 20, y: view.h - 132, w: 88, h: 88 };
    hits.push(jump, counter);
    drawRoundButton(jump, "\u8DF3", sim.jumpCharge, "#c45a28");
    drawRoundButton(counter, "\u7CCA\u8138", sim.aroma, sim.counterReady ? "#d4a017" : "#8a3a22");
    ctx.restore();
  }
  function drawRoundButton(box, label, charge, color) {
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
  function drawMenus(safeTop) {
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
      ctx.fillText("\u8C46\u8150\u897F\u65BD", view.w / 2, view.h * 0.42);
      ctx.fillStyle = "#e6c79a";
      ctx.font = "18px " + FONT;
      ctx.fillText(loadFailed ? "\u6709\u51E0\u5F20\u56FE\u6CA1\u52A0\u8F7D\u4E0B\u6765" : "\u6B63\u5728\u78E8\u8C46\u5B50", view.w / 2, view.h * 0.52);
      if (loadFailed) button("retry-load", view.w / 2 - 70, view.h * 0.62, 140, 48, "#8a3a22", "\u518D\u8BD5\u4E00\u6B21");
      return;
    }
    if (screen === "title") {
      drawCover(art?.title || art?.play);
      ctx.fillStyle = "rgba(16,6,2,0.45)";
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.fillStyle = "#ffeec6";
      ctx.font = "64px " + FONT;
      ctx.textAlign = "center";
      ctx.fillText("\u8C46\u8150\u897F\u65BD", view.w / 2, Math.max(top + 48, view.h * 0.16));
      ctx.font = "18px " + FONT;
      ctx.fillStyle = "#ffe9c8";
      ctx.fillText("\u63A5\u9EC4\u8C46\uFF0C\u8EB2\u83DC\u5200\uFF0C\u6512\u6EE1\u8C46\u9999\u7CCA\u5979\u4E00\u8138", view.w / 2, Math.max(top + 96, view.h * 0.16) + 40);
      if (feedMode) {
        button("enter-detail", view.w / 2 - 130, view.h * 0.72, 260, 88, "#c44528", "\u4E0A\u6848\u677F\u8EB2\u5200", "\u70B9\u4E00\u4E0B\u8FDB\u5165\u5B8C\u6574\u4E00\u5C40");
        return;
      }
      const gap = 12;
      const bw = (Math.min(view.w - 40, 340) - gap) / 2;
      const left = (view.w - bw * 2 - gap) / 2;
      const by = view.h - 220;
      button("easy", left, by, bw, 86, "#c44528", "\u7B80\u5355", "\u4E00\u628A\u5200");
      button("hard", left + bw + gap, by, bw, 86, "#2a3558", "\u96BE", "\u4E24\u628A\u5200");
      button("book", left, by + 100, bw, 52, "rgba(40,18,10,0.78)", "\u83DC\u8C31");
      button("settings", left + bw + gap, by + 100, bw, 52, "rgba(40,18,10,0.78)", "\u8BBE\u7F6E");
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
      ctx.fillText("\u5148\u505C\u4E00\u4E0B", view.w / 2, py + 48);
      button("resume", px + 24, py + 78, pw - 48, 64, "#c44528", "\u7EE7\u7EED");
      button("restart", px + 24, py + 158, (pw - 60) / 2, 52, "rgba(20,8,4,0.7)", "\u91CD\u6765");
      button("quit", px + 36 + (pw - 60) / 2, py + 158, (pw - 60) / 2, 52, "rgba(20,8,4,0.7)", "\u56DE\u6807\u9898");
      const sens = sensitivity === "slow" ? "\u6162" : sensitivity === "fast" ? "\u5FEB" : "\u6807\u51C6";
      button("sens", px + 24, py + 230, (pw - 60) / 2, 40, "rgba(20,8,4,0.55)", "\u901F\u5EA6 " + sens);
      button("mute", px + 36 + (pw - 60) / 2, py + 230, (pw - 60) / 2, 40, "rgba(20,8,4,0.55)", audio.muted ? "\u58F0\u97F3 \u5173" : "\u58F0\u97F3 \u5F00");
      return;
    }
    if (screen === "settings") {
      drawCover(art?.title || art?.play);
      ctx.fillStyle = "rgba(10,4,2,0.55)";
      ctx.fillRect(0, 0, view.w, view.h);
      button("sens-slow", 40, view.h * 0.32, 90, 48, sensitivity === "slow" ? "#c44528" : "rgba(20,8,4,0.7)", "\u6162");
      button("sens-normal", 150, view.h * 0.32, 90, 48, sensitivity === "normal" ? "#c44528" : "rgba(20,8,4,0.7)", "\u6807\u51C6");
      button("sens-fast", 260, view.h * 0.32, 90, 48, sensitivity === "fast" ? "#c44528" : "rgba(20,8,4,0.7)", "\u5FEB");
      button("mute", 40, view.h * 0.42, view.w - 80, 48, "rgba(20,8,4,0.7)", audio.muted ? "\u58F0\u97F3 \u5DF2\u5173" : "\u58F0\u97F3 \u5DF2\u5F00");
      button("lesson", 40, view.h * 0.52, view.w - 80, 48, "rgba(20,8,4,0.7)", "\u518D\u5B66\u4E00\u904D");
      button("close", 40, view.h * 0.64, view.w - 80, 52, "#c44528", "\u8FD4\u56DE");
      return;
    }
    if (screen === "book") {
      drawCover(art?.title || art?.play);
      ctx.fillStyle = "rgba(10,4,2,0.62)";
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.fillStyle = "#ffeec6";
      ctx.font = "36px " + FONT;
      ctx.textAlign = "center";
      ctx.fillText("\u83DC\u8C31", view.w / 2, top + 28);
      const owned = store.dishes();
      DISHES.forEach((dish, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cw = (view.w - 48) / 2;
        const x = 16 + col * (cw + 16);
        const y = top + 56 + row * 92;
        roundRect(x, y, cw, 80, 14);
        ctx.fillStyle = "rgba(40,18,10,0.82)";
        ctx.fill();
        ctx.fillStyle = "#fff4dc";
        ctx.font = "18px " + FONT;
        ctx.textAlign = "left";
        ctx.fillText(owned.includes(dish.id) ? dish.name : "\uFF1F\uFF1F\uFF1F", x + 16, y + 36);
      });
      button("close", view.w / 2 - 70, view.h - 78, 140, 48, "#c44528", "\u8FD4\u56DE");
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
      ctx.fillText("\u2605".repeat(lastRun.stars) + "\u2606".repeat(3 - lastRun.stars), view.w / 2, top + 110);
      ctx.fillStyle = "#fff6e4";
      ctx.font = "42px " + FONT;
      ctx.fillText(Math.round(lastRun.score).toLocaleString("en-US"), view.w / 2, top + 168);
      ctx.font = "18px " + FONT;
      ctx.fillStyle = "#ffe9c8";
      ctx.fillText(lastRun.percent.toFixed(0) + "% \u5269\u4E0B", view.w / 2, top + 210);
      button("retry", view.w / 2 - 120, view.h - 168, 240, 64, "#c44528", "\u518D\u6765\u4E00\u5C40");
      button("home", view.w / 2 - 70, view.h - 88, 140, 48, "rgba(40,18,10,0.8)", "\u56DE\u6807\u9898");
    }
  }
  function handle(event, run) {
    if (!renderer) return;
    const px = view.px;
    const tofu = renderer.tofuPoint(run);
    const above = (text, color, size, dy = 46) => renderer.fx.text(text, tofu.x, tofu.y - dy * px, color, size * px);
    switch (event.t) {
      case "phase":
        audio.phaseBell();
        showBanner(event.name);
        break;
      case "rush":
        audio.setRush(true);
        audio.phaseBell();
        showBanner("\u51B2\u5230\u5979\u9762\u524D\uFF01");
        break;
      case "warn":
        if (event.kind === "ult") {
          audio.ultWarn();
          say("\u770B\u6211\u4E00\u5200\u4E24\u65AD\uFF01");
          showBanner("\u5927\u62DB\uFF01\u8DF3\uFF01");
        } else if (event.style === "sweep") {
          if (event.first) {
            audio.comboWarn();
            showBanner("\u6A2A\u626B\uFF0C\u8DF3\uFF01");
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
        above("\u64E6\u5200\uFF01", "#ffe58a", 27);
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
        showBanner("\u64C0\u9762\u6756\uFF0C\u8DF3\uFF01");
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
  function finish(won) {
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
      record
    };
    if (won) audio.win();
    else audio.fail();
    setScreen("result");
  }
  function hitAt(x, y) {
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h.id;
    }
    return "";
  }
  function activate(id) {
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
  function onPointer(type, x, y, id) {
    if (feedMode) {
      if (type === "pointerup") {
        const hit2 = hitAt(x, y);
        if (hit2) activate(hit2);
      }
      return;
    }
    if (type === "pointerdown") {
      const hit2 = hitAt(x, y);
      if (screen === "finale") {
        finaleT = Math.max(finaleT, 5.2);
        return;
      }
      if (hit2 && hit2 !== "jump" && hit2 !== "counter") {
        pointer.hit = hit2;
        pointer.id = id;
        return;
      }
      if (hit2 === "jump" || hit2 === "counter") {
        activate(hit2);
        pointer.hit = hit2;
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
  function step(dt) {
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
    setFeedMode(on, enter) {
      feedMode = on;
      onFeedEnter = enter || null;
      if (on) setScreen(art ? "title" : "load");
    },
    screen: () => screen,
    sim: () => sim,
    hits: () => hits,
    audio
  };
}
var sharedSession = createSession();
export {
  createSession,
  sharedSession
};
