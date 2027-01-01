import type { Point } from "./geometry";

export const STEEL = "146, 206, 255";
export const EMBER = "255, 92, 40";
export const GOLD = "255, 206, 120";

const cache = new Map<string, HTMLCanvasElement>();

/** A soft streak: bright along the middle, needle thin at both ends. */
function streak(color: string): HTMLCanvasElement {
  const cached = cache.get(color);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 48;
  const g = canvas.getContext("2d");
  if (g) {
    for (let x = 0; x < 256; x += 1) {
      const k = Math.sin((Math.PI * (x + 0.5)) / 256) ** 0.7;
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

/** One blade of light from a to b. Call with the "lighter" blend already on. */
export function beam(ctx: CanvasRenderingContext2D, a: Point, b: Point, width: number, color: string, alpha: number): void {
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

/** Crescent of light left behind by a swing around `c`, ending at angle `end`. */
export function crescent(
  ctx: CanvasRenderingContext2D,
  c: Point,
  r: number,
  end: number,
  span: number,
  thick: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  const steps = 14;
  const shape = (w: number) => {
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const a = end - span + (span * i) / steps;
      ctx.lineTo(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
    }
    for (let i = steps; i >= 0; i -= 1) {
      const a = end - span + (span * i) / steps;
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

/** Repeatable random numbers, so a storm of blades keeps its shape from frame to frame. */
export function scatter(seed: number, i: number): number {
  const v = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
