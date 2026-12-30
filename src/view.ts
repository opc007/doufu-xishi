import type { Line, Point } from "./geometry";

const SCENE_W = 720;
const SCENE_H = 1280;

/** Playable trapezoid on the painted table, as fractions of play.jpg. */
const NEAR = { left: 0.12, right: 0.88, y: 0.84 };
const FAR = { left: 0.315, right: 0.685, y: 0.518 };

export class View {
  w = 1;
  h = 1;
  scale = 1;
  ox = 0;
  oy = 0;

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.scale = Math.max(w / SCENE_W, h / SCENE_H);
    this.ox = (w - SCENE_W * this.scale) / 2;
    this.oy = (h - SCENE_H * this.scale) / 2;
  }

  scene(fx: number, fy: number): Point {
    return { x: this.ox + fx * SCENE_W * this.scale, y: this.oy + fy * SCENE_H * this.scale };
  }

  project(u: number, v: number): Point {
    const left = NEAR.left + (FAR.left - NEAR.left) * v;
    const right = NEAR.right + (FAR.right - NEAR.right) * v;
    return this.scene(left + (right - left) * ((u + 1) / 2), NEAR.y + (FAR.y - NEAR.y) * v);
  }

  /** Size of one design pixel (a 390x844 phone) at board depth v. */
  unit(v: number): number {
    const near = NEAR.right - NEAR.left;
    const far = FAR.right - FAR.left;
    return ((near + (far - near) * v) / near) * 1.12 * (this.h / 844);
  }

  get px(): number {
    return this.h / 844;
  }

  boardWidth(v: number): number {
    return this.project(1, v).x - this.project(-1, v).x;
  }

  /** The strip of table around a cut, as a projected quad from far to near (or left to right). */
  band(line: Line, half: number): [Point, Point, Point, Point] {
    if (Math.abs(line.nx) < 0.2) {
      const y = -line.c / line.ny;
      return [
        this.project(-1.02, y + half),
        this.project(1.02, y + half),
        this.project(1.02, y - half),
        this.project(-1.02, y - half),
      ];
    }
    const at = (v: number) => -(line.ny * v + line.c) / line.nx;
    const far = at(0.99);
    const near = at(0.0);
    return [
      this.project(far - half, 0.99),
      this.project(far + half, 0.99),
      this.project(near + half, 0.0),
      this.project(near - half, 0.0),
    ];
  }

  ends(line: Line): { from: Point; to: Point; fromV: number; toV: number; sweep: boolean } {
    if (Math.abs(line.nx) < 0.2) {
      const y = -line.c / line.ny;
      return { from: this.project(-1.05, y), to: this.project(1.05, y), fromV: y, toV: y, sweep: true };
    }
    const at = (v: number) => -(line.ny * v + line.c) / line.nx;
    return { from: this.project(at(0.99), 0.99), to: this.project(at(0.0), 0.0), fromV: 0.99, toV: 0, sweep: false };
  }
}
