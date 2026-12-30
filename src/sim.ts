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
  JUMP_COOLDOWN,
  advanceJumpCharge,
  canJump,
  comboMultiplier,
  grazeCharge,
  hardBladePair,
  jumpClearsSlash,
  type SlashKind,
} from "./rules";

export type Difficulty = "easy" | "hard";
export type Mood = "chop" | "happy" | "deflate" | "splat";
export type SlashStyle = "chop" | "cross" | "chase" | "mince" | "storm" | "sweep";
export type ItemKind = "bean" | "gold" | "oil" | "scallion" | "bowl";
export type TutorialStep = "move" | "dodge" | "jump" | "counter";

export type Slash = {
  id: number;
  group: number;
  kind: SlashKind;
  style: SlashStyle;
  line: Line;
  telegraph: number;
  strike: number;
  react: number;
  lockAt: number;
  locked: boolean;
  age: number;
  hold: number;
  warned: boolean;
  struck: boolean;
  resolved: boolean;
  peakJump: number;
  index: number;
  of: number;
};

/** The music's clock. Every blade is launched so that it lands on this beat. */
export type Tempo = {
  sixteenth: () => number;
  /** Seconds to add to `lead` so that it ends on an eighth note. */
  wait: (lead: number) => number;
};

type Group = {
  id: number;
  kind: SlashKind;
  style: SlashStyle;
  size: number;
  added: number;
  left: number;
  hit: boolean;
  grazed: boolean;
  jumped: boolean;
  cancelOnHit: boolean;
};

export type Item = {
  id: number;
  kind: ItemKind;
  x: number;
  y: number;
  air: boolean;
};

export type Pin = {
  id: number;
  y: number;
  spin: number;
  judged: boolean;
  lowest: number;
};

export type SimEvent =
  | { t: "phase"; name: string }
  | { t: "warn"; kind: SlashKind; style: SlashStyle; first: boolean }
  | { t: "lock" }
  | { t: "strike"; kind: SlashKind; style: SlashStyle; line: Line; index: number; of: number; lands: number }
  | { t: "board"; kind: SlashKind; line: Line; index: number; of: number }
  | { t: "cut"; kind: SlashKind; chip: Point[]; lost: number }
  | { t: "graze"; streak: number; points: number }
  | { t: "dodge"; streak: number; points: number }
  | { t: "jumped"; kind: SlashKind | "pin"; points: number }
  | { t: "collect"; kind: ItemKind; x: number; y: number; air: boolean; points: number; chain: number }
  | { t: "shieldBreak" }
  | { t: "pinWarn" }
  | { t: "pinHit"; lost: number }
  | { t: "jump" }
  | { t: "jumpDenied" }
  | { t: "land" }
  | { t: "happy"; big: boolean }
  | { t: "deflate" }
  | { t: "fire"; level: number }
  | { t: "ultReady" }
  | { t: "aromaFull" }
  | { t: "counter" }
  | { t: "splat"; points: number }
  | { t: "slap"; count: number; points: number }
  | { t: "recover"; slaps: number }
  | { t: "taunt"; points: number }
  | { t: "rush" }
  | { t: "tutorial"; step: TutorialStep | null }
  | { t: "retry" }
  | { t: "over"; won: boolean };

type Phase = {
  name: string;
  until: number;
  interval: number;
  telegraph: number;
  diagonal: number;
};

const EASY: Phase[] = [
  { name: "她抬刀了", until: 100, interval: 1.36, telegraph: 1.0, diagonal: 0 },
  { name: "刀快一点", until: 200, interval: 1.08, telegraph: 0.82, diagonal: 0.28 },
  { name: "斜着砍", until: 300, interval: 0.88, telegraph: 0.68, diagonal: 0.5 },
];

const HARD: Phase[] = [
  { name: "双刀", until: 100, interval: 1.12, telegraph: 0.8, diagonal: 0.16 },
  { name: "交错", until: 200, interval: 0.88, telegraph: 0.66, diagonal: 0.5 },
  { name: "连砍", until: 300, interval: 0.74, telegraph: 0.54, diagonal: 0.7 },
];

export const EDGE = 0.9;
export const JUMP_TIME = 0.86;
export const FLY_TIME = 0.36;
export const STUN_TIME = 2.4;
export const TRACK = 300;
const START_Y = 0.2;
const END_Y = 0.46;
const RUSH_AT = 50;
const LANES = [-0.8, -0.4, 0, 0.4, 0.8];
const MOVE_SPEED = 3.4;
const TAUNT_COOLDOWN = 5;
const STRIKE = 0.08;
const ULT_STRIKE = 0.12;

export class Sim {
  readonly hard: boolean;
  readonly fast: boolean;
  readonly events: SimEvent[] = [];

  tofu = starterTofu();
  readonly startArea = polygonArea(this.tofu);
  pos: Point = { x: 0, y: START_Y };
  targetX = 0;
  distance = 0;
  elapsed = 0;
  phaseIndex = 0;
  rush = false;
  dashLeft = 0;

  slashes: Slash[] = [];
  items: Item[] = [];
  pins: Pin[] = [];

  jumpT = -1;
  jumpCharge = 1;
  aroma = 0;
  shield = false;
  invulnerable = 0;
  slow = 0;

  mood: Mood = "chop";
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

  tutorial: TutorialStep | null = null;
  tempo: Tempo = {
    sixteenth: () => 0.125,
    wait: (lead) => {
      const at = this.elapsed + lead;
      return Math.ceil(at / 0.25 - 1e-6) * 0.25 - at;
    },
  };

  private groups = new Map<number, Group>();
  private grazeStreak = 0;
  private landLock = 0;
  private nextId = 1;
  private spawnAt = 1.3;
  private beansAt = 0.4;
  private treatAt = 9;
  private beanChainAt = 0;
  private slapLock = 0;
  private tauntLock = 0;
  private lastStyle: SlashStyle | "pin" | "" = "";
  private firstWarn = true;
  private caught = 0;
  private readonly rng: () => number;

  constructor(options: { hard: boolean; fast?: boolean; seed: number; tutorial?: boolean }) {
    this.hard = options.hard;
    this.fast = options.fast ?? false;
    this.rng = mulberry32(options.seed || 1);
    if (options.tutorial) this.enterTutorial("move");
  }

  get percent(): number {
    return (polygonArea(this.tofu) / this.startArea) * 100;
  }

  get multiplier(): number {
    return comboMultiplier(this.streak);
  }

  get airborne(): boolean {
    return this.jumpT >= 0;
  }

  get height(): number {
    if (this.jumpT < 0) return 0;
    return Math.sin(Math.PI * clamp(this.jumpT / JUMP_TIME, 0, 1));
  }

  get fireThreshold(): number {
    return this.hard ? 4 : 3;
  }

  /** Blades in the air right now. The light and the music both build on this. */
  get blades(): number {
    let most = 0;
    for (const slash of this.slashes) {
      if (slash.hold > 0.25) continue;
      most = Math.max(most, slash.kind === "ult" ? 12 : slash.of);
    }
    return most;
  }

  get counterReady(): boolean {
    return this.aroma >= 1 && this.counterT < 0 && !this.over;
  }

  get stunned(): boolean {
    return this.counterT >= FLY_TIME;
  }

  get phases(): Phase[] {
    return this.hard ? HARD : EASY;
  }

  drag(du: number): void {
    const box = bounds(this.tofu);
    this.targetX = clamp(this.targetX + du, -EDGE - box.minX, EDGE - box.maxX);
  }

  jump(): void {
    if (this.over || this.counterT >= 0) return;
    if (!canJump(this.jumpCharge, this.airborne, this.landLock > 0)) {
      if (this.jumpCharge < 1) this.events.push({ t: "jumpDenied" });
      return;
    }
    this.jumpCharge = 0;
    this.jumpT = 0;
    this.events.push({ t: "jump" });
  }

  counter(): boolean {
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

  slap(): void {
    if (!this.stunned || this.slapLock > 0) return;
    this.slapLock = 0.07;
    this.slaps += 1;
    const points = 20 * this.multiplier;
    this.score += points;
    this.events.push({ t: "slap", count: this.slaps, points });
  }

  taunt(): boolean {
    if (this.over || this.tutorial || this.tauntLock > 0 || this.mood !== "chop" || this.counterT >= 0) return false;
    this.tauntLock = TAUNT_COOLDOWN;
    const points = 50 * this.multiplier;
    this.score += points;
    this.events.push({ t: "taunt", points });
    this.addMiss();
    return true;
  }

  skipTutorial(): void {
    if (this.tutorial) this.enterTutorial(null);
  }

  step(realDt: number, keyDir = 0): void {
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
    this.fire = clamp(this.fire, 0, 1);
    if (this.percent < 10) this.end(false);
    else if (this.distance >= TRACK && this.counterT < 0) this.end(true);
  }

  private end(won: boolean): void {
    this.over = true;
    this.events.push({ t: "over", won });
  }

  private move(realDt: number, dt: number, keyDir: number): void {
    if (keyDir !== 0) this.drag(keyDir * 1.7 * dt);
    const gap = this.targetX - this.pos.x;
    const limit = MOVE_SPEED * realDt;
    this.pos.x += clamp(gap * Math.min(1, realDt * 26), -limit, limit);
  }

  private tickTimers(dt: number): void {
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

  private tickCounter(dt: number): void {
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

  private advance(dt: number): void {
    if (this.tutorial) return;
    let step = (TRACK / (this.fast ? 16 : 60)) * dt;
    if (this.dashLeft > 0) {
      const extra = Math.min(this.dashLeft, 24 * dt);
      this.dashLeft -= extra;
      step += extra;
    }
    this.distance = Math.min(TRACK, this.distance + step);
    this.pos.y = START_Y + (this.distance / TRACK) * (END_Y - START_Y);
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

  private direct(): void {
    if (this.counterT >= 0 || this.distance > TRACK - 7) return;
    if (this.elapsed >= this.beansAt) this.spawnBeans();
    if (this.elapsed >= this.treatAt) this.spawnTreat();
    if (this.mood !== "chop" || this.slashes.some((slash) => !slash.resolved) || this.pins.some((pin) => !pin.judged)) return;
    if (this.elapsed < this.spawnAt || this.slow > 0) return;
    this.spawnAttack();
  }

  private spawnAttack(): void {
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

    const options: { style: SlashStyle | "pin"; weight: number }[] = [{ style: "chop", weight: 4 }];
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

  private canJumpWithin(seconds: number): boolean {
    const landing = this.airborne ? JUMP_TIME - this.jumpT + 0.1 : 0;
    return landing + (1 - this.jumpCharge) * JUMP_COOLDOWN <= Math.max(0, seconds - 0.25);
  }

  private pick(options: { style: SlashStyle | "pin"; weight: number }[]): SlashStyle | "pin" {
    let roll = this.rng() * options.reduce((sum, option) => sum + option.weight, 0);
    for (const option of options) {
      roll -= option.weight;
      if (roll <= 0) return option.style;
    }
    return "chop";
  }

  private openGroup(kind: SlashKind, style: SlashStyle, left: number, cancelOnHit = false): number {
    const id = this.nextId++;
    this.groups.set(id, { id, kind, style, size: left, added: 0, left, hit: false, grazed: false, jumped: false, cancelOnHit });
    return id;
  }

  private addSlash(group: number, kind: SlashKind, style: SlashStyle, line: Line, telegraph: number, extra: Partial<Slash> = {}): void {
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
      ...extra,
    });
  }

  /** Waits just long enough for a blade with this telegraph to hit the board on the beat. */
  private beat(telegraph: number, strike = STRIKE): number {
    return this.tutorial ? 0 : Math.max(0, this.tempo.wait(telegraph + strike));
  }

  private aim(): number {
    const half = this.halfWidth();
    return clamp(this.pos.x + (this.rng() - 0.5) * half * 1.1, -0.86, 0.86);
  }

  private halfWidth(): number {
    const box = bounds(this.tofu);
    return Math.max(0.05, (box.maxX - box.minX) / 2);
  }

  private spawnChop(phase: Phase): void {
    const first = this.firstWarn && !this.tutorial;
    const telegraph = phase.telegraph * (first ? 1.6 : 1);
    this.firstWarn = false;
    const through = this.aim();
    const diagonal = phase.diagonal > this.rng();
    const line = diagonal
      ? this.diagonal(through, (this.rng() > 0.5 ? 1 : -1) * (0.3 + this.rng() * 0.4))
      : vertical(through);
    const group = this.openGroup("normal", "chop", this.hard ? 2 : 1, true);
    const hold = this.beat(telegraph);
    this.addSlash(group, "normal", "chop", line, telegraph, { hold });
    if (!this.hard) return;
    const [, second] = hardBladePair(through, this.halfWidth(), false);
    this.addSlash(group, "normal", "chop", vertical(second), telegraph, { hold: hold + this.tempo.sixteenth() * 2 });
  }

  /** Two diagonals through the tofu, one after the other. */
  private spawnCross(telegraph: number): void {
    const through = this.aim();
    const slope = (0.34 + this.rng() * 0.3) * (this.rng() > 0.5 ? 1 : -1);
    const group = this.openGroup("normal", "cross", 2, true);
    const hold = this.beat(telegraph);
    this.addSlash(group, "normal", "cross", this.diagonal(through, slope), telegraph, { hold });
    this.addSlash(group, "normal", "cross", this.diagonal(through, -slope), telegraph + this.tempo.sixteenth(), { hold });
  }

  private spawnChase(telegraph: number): void {
    const group = this.openGroup("normal", "chase", 1);
    const lockAt = Math.max(0.3, telegraph - (this.hard ? 0.4 : 0.5));
    const total = lockAt + (this.hard ? 0.4 : 0.5);
    const wait = this.beat(total);
    this.addSlash(group, "normal", "chase", vertical(this.pos.x), total + wait, { lockAt: lockAt + wait, locked: false });
  }

  private spawnMince(telegraph: number): void {
    const gaps = [-0.4, 0, 0.4].filter((lane) => Math.abs(lane - this.pos.x) > 0.2);
    const group = this.openGroup("normal", "mince", LANES.length - 1);
    this.addVolley(group, "mince", this.pickGap(gaps), telegraph, this.beat(telegraph));
  }

  /** Two volleys back to back. The gap moves one lane over between them. */
  private spawnStorm(telegraph: number): void {
    const group = this.openGroup("normal", "storm", (LANES.length - 1) * 2);
    const first = this.pickGap([-0.4, 0, 0.4].filter((lane) => Math.abs(lane - this.pos.x) < 0.7));
    const second = first === 0 ? (this.rng() > 0.5 ? 0.4 : -0.4) : 0;
    const hold = this.beat(telegraph);
    const step = this.tempo.sixteenth();
    this.addVolley(group, "storm", first, telegraph, hold);
    const last = hold + telegraph + step * 3 + STRIKE;
    const next = Math.max(4, Math.ceil(0.66 / step)) * step;
    this.addVolley(group, "storm", second, next - 0.04, last - STRIKE + 0.04);
  }

  private pickGap(gaps: number[]): number {
    return gaps[Math.floor(this.rng() * gaps.length)] ?? 0;
  }

  private addVolley(group: number, style: SlashStyle, gap: number, telegraph: number, hold: number): void {
    const cuts = LANES.filter((lane) => lane !== gap);
    if (this.rng() > 0.5) cuts.reverse();
    cuts.forEach((lane, i) => this.addSlash(group, "normal", style, vertical(lane), telegraph + i * this.tempo.sixteenth(), { hold }));
  }

  private spawnSweeps(kind: "combo" | "ult", telegraph: number, count: number): void {
    const group = this.openGroup(kind, "sweep", count);
    const lead = telegraph + this.beat(telegraph, kind === "ult" ? ULT_STRIKE : STRIKE);
    const gap = this.tempo.sixteenth() * 1.5;
    for (let i = 0; i < count; i += 1) {
      this.addSlash(group, kind, "sweep", this.sweepLine(lead, i), lead + i * gap);
    }
  }

  private sweepLine(lead: number, index: number): Line {
    const box = bounds(this.tofu);
    const speed = this.tutorial ? 0 : TRACK / (this.fast ? 16 : 60);
    const travel = speed * lead * ((END_Y - START_Y) / TRACK);
    const y = clamp(this.pos.y + box.maxY * (0.86 - index * 0.16) + travel, 0.06, 0.97);
    return lineFromSegment({ x: -1, y }, { x: 1, y });
  }

  private diagonal(u: number, slope: number): Line {
    return lineFromSegment({ x: u - slope * 0.2, y: this.pos.y - 0.2 }, { x: u + slope * 0.2, y: this.pos.y + 0.2 });
  }

  private spawnPin(): void {
    this.pins.push({ id: this.nextId++, y: 1, spin: 0, judged: false, lowest: Infinity });
    this.events.push({ t: "pinWarn" });
  }

  private rollSpeed(y: number): number {
    return (0.28 + (1 - y) * 0.32) * (this.fast ? 1.3 : 1);
  }

  private spawnBeans(): void {
    this.beansAt = this.elapsed + (this.rush ? 1.5 : 2.3 + this.rng() * 0.7);
    const n = 5 + Math.floor(this.rng() * 3);
    const base = clamp(this.pos.x + (this.rng() - 0.5) * 1.2, -0.62, 0.62);
    const shape = Math.floor(this.rng() * 4);
    const dir = base > 0 ? -1 : 1;
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1);
      let x = base;
      if (shape === 1) x = base + dir * t * 0.6;
      if (shape === 2) x = base + Math.sin(t * Math.PI * 2) * 0.24;
      if (shape === 3) x = base + (i % 2 === 0 ? -0.09 : 0.09);
      this.addItem("bean", clamp(x, -0.8, 0.8), 1 + i * 0.075);
    }
    if (this.rng() < (this.rush ? 0.7 : 0.38)) {
      const air = this.rng() < 0.55;
      this.addItem("gold", clamp(base + dir * (shape === 1 ? 0.6 : 0), -0.8, 0.8), 1 + n * 0.075 + 0.05, air);
    }
  }

  private spawnTreat(): void {
    this.treatAt = this.elapsed + 9 + this.rng() * 4;
    const roll = this.rng();
    const kind: ItemKind =
      this.percent < 55 && roll < 0.6 ? "oil" : roll < 0.4 && !this.shield ? "bowl" : roll < 0.7 ? "oil" : "scallion";
    this.addItem(kind, clamp((this.rng() - 0.5) * 1.3, -0.66, 0.66), 1.02);
  }

  private addItem(kind: ItemKind, x: number, y: number, air = false): void {
    this.items.push({ id: this.nextId++, kind, x, y, air });
  }

  private tickItems(dt: number): void {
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

  private collect(item: Item): void {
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

  private addAroma(amount: number): void {
    if (this.tutorial) return;
    const before = this.aroma;
    this.aroma = Math.min(1, this.aroma + amount);
    if (before < 1 && this.aroma >= 1) this.events.push({ t: "aromaFull" });
  }

  private tickPins(dt: number): void {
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

  private resolvePin(pin: Pin, hit: boolean): void {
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
    this.events.push({ t: "pinHit", lost: ((before - polygonArea(this.tofu)) / this.startArea) * 100 });
  }

  private tickSlashes(dt: number): void {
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
        slash.line = vertical(clamp(x + (this.pos.x - x) * Math.min(1, dt * 8), -0.86, 0.86));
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

  private resolve(slash: Slash): void {
    slash.resolved = true;
    const group = this.groups.get(slash.group);
    if (!group) return;
    group.left -= 1;
    const jumped = jumpClearsSlash(slash.kind, slash.peakJump) || (slash.kind === "combo" && group.jumped);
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

  private applyCut(split: { kept: Point[]; chip: Point[] }, kind: SlashKind): void {
    const before = polygonArea(this.tofu);
    this.tofu = split.kept.map((p) => ({ x: p.x - this.pos.x, y: p.y - this.pos.y }));
    const lost = ((before - polygonArea(this.tofu)) / this.startArea) * 100;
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

  private blockHit(): boolean {
    if (!this.shield) return false;
    this.shield = false;
    this.invulnerable = 0.6;
    this.events.push({ t: "shieldBreak" });
    return true;
  }

  private breakStreak(): void {
    this.streak = 0;
    this.grazeStreak = 0;
  }

  private reward(points: number): number {
    this.streak += 1;
    this.bestDodge = Math.max(this.bestDodge, this.streak);
    const earned = points * this.multiplier;
    this.score += earned;
    return earned;
  }

  private closeGroup(group: Group): void {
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

  private addMiss(): void {
    if (this.ultPending) return;
    this.missStreak += 1;
    this.events.push({ t: "fire", level: Math.min(1, this.missStreak / this.fireThreshold) });
    if (this.missStreak >= this.fireThreshold) {
      this.ultPending = true;
      this.spawnAt = Math.max(this.spawnAt, this.elapsed + 0.6);
      this.events.push({ t: "ultReady" });
    }
  }

  private setMood(mood: Mood): void {
    this.mood = mood;
    this.moodT = 0;
  }

  private clearThreats(): void {
    this.slashes = [];
    this.pins = [];
    this.groups.clear();
  }

  private enterTutorial(step: TutorialStep | null): void {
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

  private directTutorial(): void {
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
        this.addSlash(group, "normal", "chop", vertical(clamp(this.pos.x, -0.6, 0.6)), 2.2);
      } else {
        this.jumpCharge = 1;
        this.spawnSweeps("combo", 2, 1);
      }
    } else if (this.tutorial === "counter" && this.counters > 0 && this.counterT < 0) {
      this.enterTutorial(null);
    }
  }

  private finishTutorialSlash(group: Group): void {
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
}

function vertical(u: number): Line {
  return lineFromSegment({ x: u, y: 0 }, { x: u, y: 1 });
}

export function clamp(value: number, min: number, max: number): number {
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
