export type SlashKind = "normal" | "combo" | "ult";
export type Sensitivity = "slow" | "normal" | "fast";

export const PLAY_URL = "https://doufu-xishi.apps.grok.bot";
export const JUMP_CLEAR_HEIGHT = 0.3;
export const JUMP_COOLDOWN = 2.6;

export const SENSITIVITY: Record<Sensitivity, number> = {
  slow: 1.35,
  normal: 2.1,
  fast: 2.75,
};

export type AchievementId = "perfect" | "dodger" | "grazer" | "clutch" | "ultbuster";

export type Achievement = {
  id: AchievementId;
  name: string;
  hint: string;
};

export const ACHIEVEMENTS: Achievement[] = [
  { id: "perfect", name: "完美豆腐", hint: "通关时还剩 90% 以上" },
  { id: "dodger", name: "身法高手", hint: "连续躲开 10 次" },
  { id: "grazer", name: "刀尖舞者", hint: "连续擦刀 5 次" },
  { id: "clutch", name: "绝地求生", hint: "剩余不超过一成仍通关" },
  { id: "ultbuster", name: "大招克星", hint: "累计跳过大招 3 次" },
];

export function jumpClearsSlash(kind: SlashKind, jumpHeight: number): boolean {
  return kind !== "normal" && jumpHeight > JUMP_CLEAR_HEIGHT;
}

export function grazeCharge(charge: number): number {
  return Math.max(0, Math.min(1, charge + 0.5));
}

export function dishName(percent: number, won: boolean): string {
  if (!won) return "豆腐汤";
  if (percent >= 90) return "水灵整豆腐";
  if (percent >= 60) return "麻婆小方块";
  if (percent >= 30) return "家常碎豆腐";
  return "葱花豆腐渣";
}

export function swipeJumpReady(dx: number, dy: number): boolean {
  return dy < -42 && Math.abs(dy) > Math.abs(dx) * 1.1;
}

export function canJump(charge: number, airborne: boolean, landLocked: boolean): boolean {
  return charge >= 1 && !airborne && !landLocked;
}

export function advanceJumpCharge(charge: number, dt: number, airborne: boolean): number {
  if (airborne) return Math.max(0, Math.min(1, charge));
  return Math.max(0, Math.min(1, charge + dt / JUMP_COOLDOWN));
}

export function swipeStep(clientDelta: number, boardWidth: number, sensitivity: number): number {
  const raw = (clientDelta / Math.max(80, boardWidth)) * sensitivity;
  const limit = 0.05 * (sensitivity / SENSITIVITY.normal);
  return Math.max(-limit, Math.min(limit, raw));
}

export function hardBladePair(through: number, half: number, ult: boolean): [number, number] {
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

export function bladeGap(first: number, second: number, half: number): number {
  return Math.abs(second - first) - half * 2;
}

export type RunStats = {
  won: boolean;
  percent: number;
  bestDodge: number;
  bestGraze: number;
  ultDodges: number;
};

export function newlyEarned(stats: RunStats, owned: readonly AchievementId[]): AchievementId[] {
  const have = new Set(owned);
  const earned: AchievementId[] = [];
  const add = (id: AchievementId, ok: boolean) => {
    if (ok && !have.has(id)) earned.push(id);
  };
  add("perfect", stats.won && stats.percent >= 90);
  add("dodger", stats.bestDodge >= 10);
  add("grazer", stats.bestGraze >= 5);
  add("clutch", stats.won && stats.percent <= 12);
  add("ultbuster", stats.ultDodges >= 3);
  return earned;
}

export function challengeCopy(won: boolean, percent: number, distance: number, hard: boolean): string {
  const mode = hard ? "难" : "简单";
  if (!won) return `我在${mode}模式走了 ${Math.floor(distance)} 厘米就成了豆腐汤，你能走得更远吗？`;
  if (percent <= 40) {
    return `我只剩下${percent.toFixed(1)}%的豆腐，居然还是通关了，你能超过我吗？`;
  }
  return `我在${mode}模式还剩${percent.toFixed(1)}%的豆腐就通关了，你能超过我吗？`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
