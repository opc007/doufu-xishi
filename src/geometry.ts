export type Point = { x: number; y: number };

export type Line = { nx: number; ny: number; c: number };

const EPS = 1e-5;

export function polygonArea(poly: Point[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function centroid(poly: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  const n = Math.max(1, poly.length);
  return { x: x / n, y: y / n };
}

export function signedDistance(line: Line, p: Point): number {
  return line.nx * p.x + line.ny * p.y + line.c;
}

export function lineFromSegment(a: Point, b: Point): Line {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  return { nx, ny, c: -(nx * a.x + ny * a.y) };
}

export function clipHalfPlane(poly: Point[], line: Line, keepPositive: boolean): Point[] {
  if (poly.length === 0) return [];
  const inside = (p: Point) => {
    const d = signedDistance(line, p);
    return keepPositive ? d >= -EPS : d <= EPS;
  };
  const intersect = (a: Point, b: Point): Point => {
    const da = signedDistance(line, a);
    const db = signedDistance(line, b);
    const t = da / (da - db || EPS);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };

  const out: Point[] = [];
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

export function splitByLine(poly: Point[], line: Line): { kept: Point[]; chip: Point[] } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const p of poly) {
    const d = signedDistance(line, p);
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  if (min > -0.004 || max < 0.004) return null;

  const positive = clipHalfPlane(poly, line, true);
  const negative = clipHalfPlane(poly, line, false);
  const areaPos = polygonArea(positive);
  const areaNeg = polygonArea(negative);
  if (areaPos < 0.0002 || areaNeg < 0.0002) return null;
  if (areaPos >= areaNeg) return { kept: positive, chip: negative };
  return { kept: negative, chip: positive };
}

export function distanceToPolygon(poly: Point[], line: Line): number {
  let best = Infinity;
  for (const p of poly) best = Math.min(best, Math.abs(signedDistance(line, p)));
  return best;
}

export function bounds(poly: Point[]): { minX: number; maxX: number; minY: number; maxY: number } {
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

function dedupe(poly: Point[]): Point[] {
  const out: Point[] = [];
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

export function growPolygon(poly: Point[], targetArea: number): Point[] {
  const area = polygonArea(poly);
  if (poly.length < 3 || area <= 0 || targetArea <= area) return poly.map((p) => ({ ...p }));
  const scale = Math.sqrt(targetArea / area);
  const c = centroid(poly);
  return poly.map((p) => ({ x: c.x + (p.x - c.x) * scale, y: c.y + (p.y - c.y) * scale }));
}

export function starterTofu(): Point[] {
  const w = 0.22;
  const h = 0.042;
  const c = 0.034;
  return [
    { x: -w + c, y: -h },
    { x: w - c, y: -h },
    { x: w, y: -h + c },
    { x: w, y: h - c },
    { x: w - c, y: h },
    { x: -w + c, y: h },
    { x: -w, y: h - c },
    { x: -w, y: -h + c },
  ];
}
