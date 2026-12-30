import { drawable, type Art, type PoseName, type SpriteName } from "./art";
import { EMBER, GOLD, STEEL, beam, crescent, scatter } from "./blade";
import { bounds, centroid, type Point } from "./geometry";
import { Fx, glowSprite, heart, trace, BRUSH } from "./fx";
import { FLY_TIME, clamp, type Item, type Pin, type Sim, type Slash } from "./sim";
import type { View } from "./view";

type PoseSpec = { x: number; base: number; scale: number; faceX: number; faceY: number };

/** Waist x, body cut line and face centre of each cut-out, in its own 648x864 pixels. */
const POSES: Record<PoseName, PoseSpec> = {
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
  "dual-sweep": { x: 323, base: 862, scale: 1.06, faceX: 340, faceY: 388 },
};

const POSE_H = 0.455;
const LANTERNS = [
  { x: 0.281, y: 0.315 },
  { x: 0.721, y: 0.315 },
];
const EDGE_Y = 0.514;
const LIGHT_LIFE = 0.4;
const STORM = 13;

/** Blade shadows that swing along with one real blade. A lone chop has none. */
function shadowsOf(slash: Slash, fire: number): number {
  if (slash.kind === "ult") return 6;
  if (slash.of >= 4) return 4;
  if (slash.of > 1) return slash.of;
  return fire > 0.6 ? 1 : 0;
}

type Mote = { x: number; y: number; r: number; rise: number; phase: number };

export class Renderer {
  readonly fx = new Fx();
  smile = 0;
  hurt = 0;

  private readonly ctx: CanvasRenderingContext2D;
  private readonly art: Art;
  private readonly view: View;
  private vignette: HTMLCanvasElement | null = null;
  private motes: Mote[] = Array.from({ length: 26 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.4 + Math.random() * 2.6,
    rise: 0.012 + Math.random() * 0.02,
    phase: i * 1.7,
  }));
  private time = 0;
  private pose: PoseName = "idle";
  private poseKick = 0;
  private jolt = 0;
  private joltDir = 1;
  private squash = 0;
  private squashVel = 0;
  private tilt = 0;
  private lastX = 0;
  private flameDebt = 0;
  private steamDebt = 0;
  private blink = 2;
  private idleBeat = 0;

  constructor(ctx: CanvasRenderingContext2D, art: Art, view: View) {
    this.ctx = ctx;
    this.art = art;
    this.view = view;
  }

  reset(): void {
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

  resized(): void {
    this.vignette = null;
  }

  press(amount: number): void {
    this.squash = amount;
    this.squashVel = 0;
  }

  slapFace(): void {
    this.jolt = 1;
    this.joltDir *= -1;
  }

  /** Where the tofu is drawn right now, including jumps and the flight into her face. */
  tofuPoint(sim: Sim): Point {
    const ground = this.view.project(sim.pos.x, sim.pos.y);
    const lift = sim.height * 118 * this.view.px;
    if (sim.counterT >= 0 && sim.counterT < FLY_TIME) {
      const t = sim.counterT / FLY_TIME;
      const face = this.facePoint("windup");
      return {
        x: ground.x + (face.x - ground.x) * t,
        y: ground.y + (face.y - ground.y) * t * t - Math.sin(t * Math.PI) * 60 * this.view.px,
      };
    }
    if (sim.stunned) {
      const t = clamp((sim.counterT - FLY_TIME) / 0.4, 0, 1);
      const face = this.facePoint("splat");
      return {
        x: face.x + (ground.x - face.x) * t,
        y: face.y + (ground.y - face.y) * t * t - Math.sin(t * Math.PI) * 70 * this.view.px,
      };
    }
    return { x: ground.x, y: ground.y - lift };
  }

  facePoint(name: PoseName = this.pose): Point {
    const spec = POSES[name];
    const k = this.poseScale(spec);
    const stand = this.view.scene(0.5, EDGE_Y);
    return { x: stand.x + (spec.faceX - spec.x) * k, y: stand.y + (spec.faceY - spec.base) * k };
  }

  hitsXishi(x: number, y: number): boolean {
    const stand = this.view.scene(0.5, EDGE_Y);
    const face = this.facePoint();
    return y < stand.y && y > face.y - 90 * this.view.px && Math.abs(x - stand.x) < 115 * this.view.px;
  }

  update(dt: number, sim: Sim | null): void {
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

    const speed = (sim.pos.x - this.lastX) / Math.max(dt, 0.001);
    this.lastX = sim.pos.x;
    this.tilt += (clamp(speed * 0.09, -0.26, 0.26) - this.tilt) * Math.min(1, dt * 14);
    this.idleBeat += dt * (1.35 + sim.fire * 0.9);
    this.choosePose(sim);
    this.emitAir(dt, sim);
  }

  drawTitle(): void {
    this.begin();
    this.drawMotes(1);
    this.ctx.restore();
  }

  drawRun(sim: Sim): void {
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

  drawFinale(t: number, sim: Sim): void {
    const { ctx, view, art } = this;
    const shots = [
      { until: 1.15, image: art.smash, zoom: 1.12 },
      { until: 2.6, image: art.rub, zoom: 1.03 },
      { until: 3.7, image: art.hearts, zoom: 1.03 },
      { until: 99, image: art.kiss, zoom: 1 },
    ];
    const index = Math.max(0, shots.findIndex((shot) => t < shot.until));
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
    const words = ["啪！", "我的脸！", "咦……", ""];
    if (words[index]) this.brushText(words[index], view.w * 0.5, view.h * 0.2, 62 * view.px, Math.min(1, local * 8));
    if (index >= 2) {
      for (let i = 0; i < 7; i += 1) {
        const k = (local * 0.55 + i * 0.15) % 1;
        ctx.save();
        ctx.globalAlpha = Math.sin(k * Math.PI) * 0.9;
        ctx.fillStyle = i % 2 ? "#ff7d8c" : "#e03a4c";
        ctx.translate(view.w * (0.3 + ((i * 0.37) % 0.44)) + Math.sin(t * 2 + i) * 10, view.h * (0.5 - k * 0.32));
        heart(ctx, (9 + (i % 3) * 4) * view.px);
        ctx.restore();
      }
    }
    ctx.restore();
    this.fx.draw(ctx);
  }

  /** The tofu as it was actually left after the run, set down large in front of her. */
  private drawSurvivor(sim: Sim): void {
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

  private begin(): void {
    this.ctx.save();
  }

  private brushText(text: string, x: number, y: number, size: number, scale: number): void {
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

  private choosePose(sim: Sim): void {
    const dual = sim.hard ? "dual-" : "";
    let next: PoseName;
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

  private poseScale(spec: PoseSpec): number {
    return ((this.view.h * POSE_H) / 864) * spec.scale;
  }

  private drawXishi(sim: Sim): void {
    const image = this.art.poses[this.pose];
    if (!drawable(image)) return;
    const { ctx, view } = this;
    const spec = POSES[this.pose];
    const k = this.poseScale(spec);
    const stand = view.scene(0.5, EDGE_Y);
    const down = this.pose.endsWith("slam");
    const kick = this.poseKick * this.poseKick;
    const breathe = Math.sin(this.time * 2.6) * 0.006;
    const sy = 1 + breathe + (down ? -0.07 : 0.06) * kick;
    const sx = 1 - breathe * 0.5 + (down ? 0.05 : -0.035) * kick;
    const lean = this.jolt * this.joltDir * 0.12 + (this.pose === "rage" ? Math.sin(this.time * 46) * 0.008 : 0);
    const follow = clamp(sim.pos.x, -1, 1) * 10 * view.px;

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

  private drawScene(): void {
    const image = this.art.play;
    if (!drawable(image)) return;
    const { view } = this;
    this.ctx.drawImage(image, view.ox, view.oy, 720 * view.scale, 1280 * view.scale);
  }

  private drawCover(image: HTMLImageElement): void {
    if (!drawable(image)) return;
    const { view } = this;
    this.ctx.drawImage(image, view.ox, view.oy, 720 * view.scale, 1280 * view.scale);
  }

  private drawLanterns(fire: number): void {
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

  private drawHeat(fire: number): void {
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

  private drawTableLight(sim: Sim): void {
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

  private emitAir(dt: number, sim: Sim): void {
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

  private drawScars(): void {
    const { ctx, view } = this;
    ctx.save();
    for (const scar of this.fx.scars) {
      const [a, b, c, d] = view.band(scar.line, scar.heavy ? 0.012 : 0.007);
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

  private drawWarning(slash: Slash, sim: Sim): void {
    if (slash.resolved || slash.struck || (slash.hold > 0 && slash.style === "storm")) return;
    const { ctx, view } = this;
    const sweep = slash.style === "sweep";
    const waiting = slash.hold > 0;
    const t = waiting ? 0 : clamp(slash.age / slash.telegraph, 0, 1);
    const appear = waiting ? 0.35 : clamp(slash.age / 0.12, 0, 1);
    const color = sweep ? (slash.kind === "ult" ? "255, 92, 30" : "255, 186, 60") : slash.locked ? "255, 58, 40" : "255, 240, 214";
    const half = sweep ? (slash.kind === "ult" ? 0.075 : 0.05) : slash.locked ? 0.055 : 0.03;
    const band = view.band(slash.line, half);
    const pulse = 0.75 + Math.sin(this.time * (14 + t * 22)) * 0.25;

    ctx.save();
    ctx.globalAlpha = appear;
    ctx.fillStyle = `rgba(${color}, ${0.16 + t * 0.14})`;
    trace(ctx, band);
    ctx.fill();
    const [a, b, c, d] = band;
    const mix = (p: Point, q: Point, k: number): Point => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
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
        const rise = ((this.time * 2.4) % 1) * 7;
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
  private reach(slash: Slash): { a: Point; b: Point } {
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
  private glow(since: number): number {
    if (since < 0 || since > LIGHT_LIFE) return 0;
    if (since < 0.05) return since / 0.05;
    return since < 0.12 ? 1 : (1 - (since - 0.12) / (LIGHT_LIFE - 0.12)) ** 2;
  }

  /** The room goes dark for the instant a blade is out, so the light stands alone. */
  private drawHush(sim: Sim): void {
    let dark = 0;
    for (const slash of sim.slashes) {
      if (slash.struck) dark = Math.max(dark, this.glow(slash.age - slash.telegraph) * (slash.of > 1 || slash.kind === "ult" ? 0.62 : 0.46));
      else if (slash.kind === "ult") dark = Math.max(dark, clamp(slash.age / slash.telegraph, 0, 1) * 0.5);
    }
    if (dark < 0.02) return;
    const { ctx, view } = this;
    ctx.fillStyle = `rgba(8, 6, 18, ${dark})`;
    ctx.fillRect(-view.w * 0.2, -view.h * 0.2, view.w * 1.4, view.h * 1.4);
  }

  private drawBlades(sim: Sim): void {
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

  private drawLight(slash: Slash, fire: number): void {
    const { ctx, view } = this;
    const since = slash.age - slash.telegraph;
    const { a, b } = this.reach(slash);
    const heavy = slash.kind === "ult";
    const color = heavy ? EMBER : fire > 0.6 ? GOLD : STEEL;
    const size = (heavy ? 13 : slash.of > 2 ? 5.5 : 7.5) * view.px;
    const out = clamp(since / 0.05, 0, 1);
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
  private drawSwing(slash: Slash, fire: number): void {
    const { ctx, view } = this;
    const since = slash.age - slash.telegraph;
    const heavy = slash.kind === "ult";
    const sweep = slash.style === "sweep";
    const light = this.glow(since);
    if (light < 0.02) return;
    const { from, to } = view.ends(slash.line);
    const hand = view.scene(0.5, sweep ? 0.45 : 0.4);
    const dir = sweep ? (slash.index % 2 ? -1 : 1) : from.x >= hand.x ? 1 : -1;
    const aim = sweep ? Math.PI * 0.5 - dir * 0.95 : Math.atan2(from.y - hand.y, (from.x - hand.x) * 0.9 + (to.x - from.x) * 0.1);
    const ease = 1 - (1 - clamp(since / 0.09, 0, 1)) ** 3;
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
    const height = (length * cleaver.naturalHeight) / cleaver.naturalWidth;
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
  private drawStorm(slash: Slash): void {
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
      const shown = clamp((t - 0.25 - (i / count) * 0.55) * 7, 0, 1);
      if (!slash.struck) {
        if (shown <= 0) continue;
        beam(ctx, a, { x: a.x + (b.x - a.x) * shown, y: a.y + (b.y - a.y) * shown }, 0.7 * view.px, "255, 40, 34", 0.75);
        continue;
      }
      const light = this.glow(slash.age - slash.telegraph - i * 0.012);
      beam(ctx, a, b, 5 * view.px * light, i % 3 === 0 ? EMBER : i % 3 === 1 ? STEEL : GOLD, light);
    }
  }

  private drawItem(item: Item): void {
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

  private sprite(name: SpriteName, size: number): void {
    const image = this.art.sprites[name];
    if (!drawable(image)) return;
    const k = size / Math.max(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * k;
    const h = image.naturalHeight * k;
    this.ctx.drawImage(image, -w / 2, -h / 2, w, h);
  }

  private drawPin(pin: Pin): void {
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
      const k = (((pin.spin * 0.35 + i / 3) % 1) + 1) % 1;
      const ly = y - height * 0.42 + k * height * 0.84;
      ctx.globalAlpha = alpha * 0.4 * Math.sin(k * Math.PI);
      ctx.beginPath();
      ctx.moveTo(p.x - width * 0.31, ly);
      ctx.lineTo(p.x + width * 0.31, ly);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFinishLine(sim: Sim): void {
    const { ctx, view } = this;
    const pulse = 0.35 + Math.sin(this.time * 7) * 0.15;
    const [a, b, c, d] = [view.project(-0.98, 0.99), view.project(0.98, 0.99), view.project(0.98, 0.93), view.project(-0.98, 0.93)];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255, 208, 110, ${pulse * clamp((sim.distance - 250) / 20, 0, 1)})`;
    trace(ctx, [a, b, c, d]);
    ctx.fill();
    ctx.restore();
  }

  private drawTofu(sim: Sim): void {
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
        const h = (w * bowl.naturalHeight) / bowl.naturalWidth;
        ctx.drawImage(bowl, (box.minX + box.maxX) / 2 - w / 2, box.minY - h * 0.62, w, h);
      }
    }
    ctx.restore();
  }

  private drawTofuFace(sim: Sim, minX: number, maxX: number, top: number, height: number, unit: number): void {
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
        const look = danger && Math.abs(danger.line.nx) > 0.2 ? clamp(-danger.line.c / danger.line.nx - sim.pos.x, -0.4, 0.4) * r : 0;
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

  private drawMotes(strength: number): void {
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

  private drawSpeedLines(strength: number): void {
    const { ctx, view } = this;
    const c = view.scene(0.5, 0.5);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(255, 232, 186, ${strength})`;
    ctx.lineWidth = 2 * view.px;
    ctx.beginPath();
    for (let i = 0; i < 20; i += 1) {
      const angle = (i / 20) * Math.PI * 2 + Math.sin(i * 7.3) * 0.12;
      const k = (this.time * 2.6 + i * 0.37) % 1;
      const r = (0.4 + k * 0.55) * view.h;
      const length = 46 * view.px * (0.4 + k);
      ctx.moveTo(c.x + Math.cos(angle) * r, c.y + Math.sin(angle) * r);
      ctx.lineTo(c.x + Math.cos(angle) * (r + length), c.y + Math.sin(angle) * (r + length));
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawVignette(sim: Sim): void {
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
}
