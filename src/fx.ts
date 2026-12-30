import type { Line, Point } from "./geometry";

type ParticleShape = "glow" | "crumb" | "star" | "heart" | "shard" | "flame" | "steam";

type Particle = {
  shape: ParticleShape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  grow: number;
  rot: number;
  spin: number;
  color: string;
  life: number;
  maxLife: number;
  alpha: number;
};

type Ring = { x: number; y: number; r: number; color: string; width: number; life: number; maxLife: number; flat: number };
type FloatText = { text: string; x: number; y: number; color: string; size: number; life: number; maxLife: number; tilt: number };
type Chip = { points: Point[]; depth: number; x: number; y: number; vx: number; vy: number; rot: number; spin: number; life: number };
type Scar = { line: Line; life: number; heavy: boolean };
type Flyer = { image: HTMLImageElement; from: Point; to: Point; size: number; t: number; time: number };

export const BRUSH = `"Ma Shan Zheng", "STKaiti", "KaiTi", "PingFang SC", "Noto Sans SC", sans-serif`;

const glowCache = new Map<string, HTMLCanvasElement>();

export function glowSprite(color: string): HTMLCanvasElement {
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

export class Fx {
  shake = 0;
  flash = 0;
  flashColor = "255, 244, 226";
  freeze = 0;
  zoom = 0;
  focus: Point = { x: 0, y: 0 };
  scars: Scar[] = [];
  low = false;

  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private floats: FloatText[] = [];
  private chips: Chip[] = [];
  private flyers: Flyer[] = [];

  clear(): void {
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

  punch(shake: number, freeze = 0): void {
    this.shake = Math.max(this.shake, shake);
    this.freeze = Math.max(this.freeze, freeze);
  }

  zoomTo(focus: Point, amount: number): void {
    this.focus = focus;
    this.zoom = Math.max(this.zoom, amount);
  }

  flashOut(strength: number, color = "255, 244, 226"): void {
    this.flash = strength;
    this.flashColor = color;
  }

  burst(shape: ParticleShape, x: number, y: number, count: number, options: Partial<Particle> & { speed?: number; up?: number } = {}): void {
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
        maxLife: life,
      });
    }
  }

  puff(shape: "flame" | "steam", x: number, y: number, vx: number, vy: number, size: number, life: number, alpha: number): void {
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
      alpha,
    });
  }

  ring(x: number, y: number, r: number, color: string, width = 4, flat = 0.45): void {
    this.rings.push({ x, y, r, color, width, life: 0.42, maxLife: 0.42, flat });
  }

  text(text: string, x: number, y: number, color: string, size: number, life = 0.95): void {
    if (this.floats.some((f) => f.text === text && f.maxLife - f.life < 0.6)) return;
    for (const f of [...this.floats].sort((a, b) => b.y - a.y)) {
      const shown = f.y - (f.maxLife - f.life) * 46;
      const gap = (f.size + size) * 0.55;
      if (Math.abs(f.x - x) < (f.text.length * f.size + text.length * size) * 0.4 && Math.abs(shown - y) < gap) y = shown - gap;
    }
    this.floats.push({ text, x, y, color, size, life, maxLife: life, tilt: (Math.random() - 0.5) * 0.14 });
  }

  chip(points: Point[], depth: number, x: number, y: number, direction: number): void {
    this.chips.push({
      points,
      depth,
      x,
      y,
      vx: direction * (110 + Math.random() * 90),
      vy: -260 - Math.random() * 90,
      rot: 0,
      spin: direction * (3 + Math.random() * 4),
      life: 1,
    });
  }

  scar(line: Line, heavy: boolean): void {
    this.scars.push({ line, heavy, life: 7 });
    if (this.scars.length > 14) this.scars.shift();
  }

  fly(image: HTMLImageElement, from: Point, to: Point, size: number): void {
    if (this.flyers.length < 14) this.flyers.push({ image, from, to, size, t: 0, time: 0.42 });
  }

  update(dt: number): void {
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

  drawFlames(ctx: CanvasRenderingContext2D): void {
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

  drawSteam(ctx: CanvasRenderingContext2D): void {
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

  draw(ctx: CanvasRenderingContext2D): void {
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

  drawTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const f of this.floats) {
      const age = f.maxLife - f.life;
      const pop = age < 0.12 ? 0.5 + (age / 0.12) * 0.75 : 1 + Math.max(0, 0.25 - (age - 0.12) * 2);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 2.6);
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

  private drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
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

  private drawRings(ctx: CanvasRenderingContext2D): void {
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

  private drawChips(ctx: CanvasRenderingContext2D): void {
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
}

export function trace(ctx: CanvasRenderingContext2D, points: Point[]): void {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

function star(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const q = i % 2 === 0 ? r : r * 0.44;
    ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
}

export function heart(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.beginPath();
  ctx.moveTo(0, s * 0.9);
  ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.7, -s * 1.1, 0, -s * 0.35);
  ctx.bezierCurveTo(s * 0.7, -s * 1.1, s * 1.4, -s * 0.1, 0, s * 0.9);
  ctx.fill();
}
