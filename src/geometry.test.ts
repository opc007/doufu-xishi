import { describe, expect, it } from "vitest";
import {
  bounds,
  lineFromSegment,
  growPolygon,
  polygonArea,
  splitByLine,
  starterTofu,
  type Line,
  type Point,
} from "./geometry";

function vertical(x: number): Line {
  return lineFromSegment({ x, y: -1 }, { x, y: 1 });
}

function legal(poly: Point[]): boolean {
  if (poly.length < 3) return false;
  const area = polygonArea(poly);
  if (!(area > 0) || !Number.isFinite(area)) return false;
  const box = bounds(poly);
  return box.maxX > box.minX && box.maxY > box.minY;
}

describe("polygonArea", () => {
  it("keeps the starter tofu positive and finite", () => {
    const area = polygonArea(starterTofu());
    expect(area).toBeGreaterThan(0.02);
    expect(Number.isFinite(area)).toBe(true);
  });

  it("returns zero for degenerate shapes and never goes negative", () => {
    expect(polygonArea([])).toBe(0);
    expect(polygonArea([{ x: 0, y: 0 }, { x: 1, y: 0 }])).toBe(0);
    const reversed = [...starterTofu()].reverse();
    expect(polygonArea(reversed)).toBeCloseTo(polygonArea(starterTofu()), 8);
    expect(polygonArea(reversed)).toBeGreaterThanOrEqual(0);
  });
});

describe("splitByLine", () => {
  it("keeps a legal polygon and splits area without creating a negative remainder", () => {
    const tofu = starterTofu();
    const before = polygonArea(tofu);
    const split = splitByLine(tofu, vertical(0.04));
    expect(split).not.toBeNull();
    if (!split) return;
    expect(legal(split.kept)).toBe(true);
    expect(legal(split.chip)).toBe(true);
    const kept = polygonArea(split.kept);
    const chip = polygonArea(split.chip);
    expect(kept).toBeGreaterThan(0);
    expect(chip).toBeGreaterThan(0);
    expect(kept).toBeLessThan(before);
    expect(kept + chip).toBeCloseTo(before, 3);
  });

  it("ignores a cut that misses the tofu", () => {
    expect(splitByLine(starterTofu(), vertical(0.8))).toBeNull();
  });

  it("keeps a legal remainder after a horizontal sweep", () => {
    const tofu = starterTofu();
    const before = polygonArea(tofu);
    const split = splitByLine(tofu, lineFromSegment({ x: -1, y: 0.034 }, { x: 1, y: 0.034 }));
    expect(split).not.toBeNull();
    if (!split) return;
    expect(legal(split.kept)).toBe(true);
    expect(polygonArea(split.kept)).toBeGreaterThan(before * 0.85);
    expect(polygonArea(split.kept)).toBeLessThan(before);
  });

  it("grows a cut tofu without passing the starting area", () => {
    const cut = splitByLine(starterTofu(), vertical(0.08));
    expect(cut).not.toBeNull();
    if (!cut) return;
    const start = polygonArea(starterTofu());
    const grown = growPolygon(cut.kept, Math.min(start, polygonArea(cut.kept) + start * 0.05));
    expect(legal(grown)).toBe(true);
    expect(polygonArea(grown)).toBeGreaterThan(polygonArea(cut.kept));
    expect(polygonArea(grown)).toBeLessThanOrEqual(start + 1e-6);
  });

  it("survives repeated cuts with a shrinking but legal remainder", () => {
    let tofu = starterTofu();
    const start = polygonArea(tofu);
    let previous = start;
    for (const x of [0.12, -0.08, 0.05, -0.03, 0.02]) {
      const split = splitByLine(tofu, vertical(x));
      if (!split) continue;
      tofu = split.kept;
      const area = polygonArea(tofu);
      expect(legal(tofu)).toBe(true);
      expect(area).toBeGreaterThan(0);
      expect(area).toBeLessThanOrEqual(previous + 1e-6);
      previous = area;
    }
    expect(previous).toBeLessThan(start);
    expect(previous / start).toBeGreaterThan(0);
  });
});
