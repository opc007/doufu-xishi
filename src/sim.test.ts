import { describe, expect, it } from "vitest";
import { bounds } from "./geometry";
import { Sim, type SimEvent } from "./sim";

type Skill = { react: number; collects: boolean; jumps: boolean; counters: boolean; moves: boolean };

const DT = 1 / 60;
const EXPERT: Skill = { react: 0.22, collects: true, jumps: true, counters: true, moves: true };

function play(hard: boolean, seed: number, skill: Skill): { sim: Sim; events: SimEvent[]; won: boolean; time: number } {
  const sim = new Sim({ hard, seed });
  const events: SimEvent[] = [];
  let time = 0;
  while (!sim.over && time < 160) {
    steer(sim, skill);
    sim.step(DT);
    events.push(...sim.events.splice(0));
    time += DT;
  }
  const last = events.at(-1);
  return { sim, events, won: last?.t === "over" && last.won, time };
}

function steer(sim: Sim, skill: Skill): void {
  if (skill.counters && sim.counterReady && !sim.airborne) sim.counter();
  if (sim.stunned) sim.slap();
  const box = bounds(sim.tofu);
  const half = (box.maxX - box.minX) / 2;
  const seen = sim.slashes.filter((slash) => !slash.resolved && (slash.hold > 0 ? slash.style !== "storm" : slash.age > skill.react));
  const sweep = seen.find((slash) => slash.kind !== "normal");
  if (skill.jumps && sweep && sweep.telegraph + sweep.strike - sweep.age < 0.4) sim.jump();
  if (skill.jumps && sim.pins.some((pin) => !pin.judged && pin.y - sim.pos.y < 0.18)) sim.jump();
  if (!skill.moves) return;

  const walls = seen.filter((slash) => slash.kind === "normal" && slash.locked);
  const at = (x: number) =>
    Math.min(
      1,
      ...walls.map((slash) => Math.abs((slash.line.nx * x + slash.line.ny * sim.pos.y + slash.line.c) / (slash.line.nx || 1)) - half),
    );
  const crosses = (x: number) =>
    walls.some((slash) => {
      const wall = -(slash.line.ny * sim.pos.y + slash.line.c) / (slash.line.nx || 1);
      const left = slash.hold + slash.telegraph + slash.strike - slash.age;
      const clear = Math.abs(x - sim.pos.x) / 3 + 0.16;
      return (wall - sim.pos.x) * (wall - x) < 0 && left < clear;
    });
  const bean = skill.collects ? sim.items.filter((item) => item.y > sim.pos.y - 0.03 && item.y < 1).sort((a, b) => a.y - b.y)[0] : undefined;
  const want = bean ? bean.x : sim.targetX;
  let best = sim.targetX;
  let bestCost = Infinity;
  for (let x = -0.68; x <= 0.68; x += 0.04) {
    const room = at(x);
    const cost = (room < 0.03 ? 10 - room * 10 : 0) + (crosses(x) ? 12 : 0) + Math.abs(x - want) + Math.abs(x - sim.pos.x) * 0.2;
    if (cost < bestCost) {
      bestCost = cost;
      best = x;
    }
  }
  sim.drag(best - sim.targetX);
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

const seeds = Array.from({ length: 40 }, (_, i) => i * 7919 + 11);

describe("run balance", () => {
  for (const hard of [false, true]) {
    const label = hard ? "hard" : "easy";

    it(`lets a skilled player finish ${label} nearly whole, so no attack is unavoidable`, () => {
      const runs = seeds.map((seed) => play(hard, seed, EXPERT));
      const report = {
        percent: average(runs.map((run) => run.sim.percent)),
        cuts: average(runs.map((run) => run.sim.cuts)),
        counters: average(runs.map((run) => run.sim.counters)),
        beans: average(runs.map((run) => run.sim.beans)),
        score: average(runs.map((run) => run.sim.score)),
        time: average(runs.map((run) => run.time)),
      };
      if (process.env.REPORT) console.log(label, report);
      expect(runs.every((run) => run.won)).toBe(true);
      expect(report.percent).toBeGreaterThan(88);
      expect(report.counters).toBeGreaterThanOrEqual(2.5);
      expect(report.counters).toBeLessThan(8);
    });

    it(`punishes standing still on ${label}`, () => {
      const runs = seeds.map((seed) => play(hard, seed, { react: 9, collects: false, jumps: false, counters: false, moves: false }));
      expect(runs.filter((run) => run.won).length).toBeLessThan(seeds.length * 0.1);
    });
  }

  it("uses every attack style in one easy run", () => {
    const styles = new Set<string>();
    for (const seed of seeds.slice(0, 6)) {
      for (const event of play(false, seed, EXPERT).events) {
        if (event.t === "warn") styles.add(event.style);
        if (event.t === "pinWarn") styles.add("pin");
      }
    }
    expect([...styles].sort()).toEqual(["chase", "chop", "cross", "mince", "pin", "storm", "sweep"]);
  });
});

describe("tempo", () => {
  it("lands the first blade of every attack on an eighth note", () => {
    const sim = new Sim({ hard: false, seed: 21 });
    let landed = 0;
    for (let t = 0; t < 50 && !sim.over; t += DT) {
      steer(sim, EXPERT);
      sim.step(DT);
      for (const event of sim.events.splice(0)) {
        if (event.t !== "board" || event.index !== 0) continue;
        const off = sim.elapsed % 0.25;
        expect(Math.min(off, 0.25 - off)).toBeLessThan(DT * 2.5);
        landed += 1;
      }
    }
    expect(landed).toBeGreaterThan(8);
  });
});

describe("face slap counter", () => {
  it("clears the knives, stuns her and only pays while she is stunned", () => {
    const sim = new Sim({ hard: false, seed: 5 });
    while (sim.slashes.length === 0) sim.step(DT);
    expect(sim.counter()).toBe(false);
    sim.slap();
    expect(sim.slaps).toBe(0);
    sim.aroma = 1;
    expect(sim.counter()).toBe(true);
    expect(sim.slashes).toHaveLength(0);
    for (let t = 0; t < 1; t += DT) {
      sim.step(DT);
      sim.slap();
    }
    expect(sim.mood).toBe("splat");
    expect(sim.slaps).toBeGreaterThan(3);
    for (let t = 0; t < 2; t += DT) sim.step(DT);
    expect(sim.mood).toBe("chop");
    expect(sim.percent).toBeCloseTo(100);
  });
});

describe("taunt", () => {
  it("adds one fire level and then waits for its cooldown", () => {
    const sim = new Sim({ hard: false, seed: 5 });
    sim.step(DT);
    expect(sim.taunt()).toBe(true);
    expect(sim.missStreak).toBe(1);
    expect(sim.taunt()).toBe(false);
  });
});

describe("shield bowl", () => {
  it("absorbs one cut", () => {
    const sim = new Sim({ hard: false, seed: 5 });
    sim.shield = true;
    const seen: string[] = [];
    for (let t = 0; t < 12 && !seen.includes("cut"); t += DT) {
      sim.step(DT);
      for (const event of sim.events.splice(0)) seen.push(event.t);
      if (seen.includes("shieldBreak") && !seen.includes("cut")) expect(sim.percent).toBeCloseTo(100);
    }
    expect(seen).toContain("shieldBreak");
  });
});

describe("tutorial", () => {
  it("walks through all four lessons without cutting the tofu or moving the finish line", () => {
    const sim = new Sim({ hard: false, seed: 3, tutorial: true });
    const steps: (string | null)[] = [];
    for (let t = 0; t < 40 && sim.tutorial; t += DT) {
      steer(sim, EXPERT);
      sim.step(DT);
      for (const event of sim.events.splice(0)) if (event.t === "tutorial") steps.push(event.step);
    }
    expect(steps).toEqual(["move", "dodge", "jump", "counter", null]);
    expect(sim.percent).toBeCloseTo(100);
    expect(sim.distance).toBe(0);
  });

  it("repeats a lesson that was failed", () => {
    const sim = new Sim({ hard: false, seed: 3, tutorial: true });
    for (let t = 0; t < 20 && sim.tutorial === "move"; t += DT) {
      steer(sim, EXPERT);
      sim.step(DT);
    }
    sim.events.length = 0;
    const seen: string[] = [];
    for (let t = 0; t < 6; t += DT) {
      sim.step(DT);
      for (const event of sim.events.splice(0)) seen.push(event.t);
    }
    expect(sim.tutorial).toBe("dodge");
    expect(seen).toContain("retry");
    expect(sim.percent).toBeCloseTo(100);
  });
});
