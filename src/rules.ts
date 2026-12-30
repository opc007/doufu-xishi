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

export type AchievementId =
  | "perfect"
  | "dodger"
  | "grazer"
  | "clutch"
  | "ultbuster"
  | "slapper"
  | "gourmet";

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
  { id: "slapper", name: "糊脸大师", hint: "一局糊她的脸 4 次" },
  { id: "gourmet", name: "满汉豆腐", hint: "集齐全部八道菜" },
];

export type DishId = "whole" | "mapo" | "home" | "scallion" | "soup" | "crab" | "threads" | "stinky";

export type Dish = {
  id: DishId;
  name: string;
  hint: string;
};

export const DISHES: Dish[] = [
  { id: "whole", name: "水灵整豆腐", hint: "剩九成以上通关" },
  { id: "mapo", name: "麻婆小方块", hint: "剩六成以上通关" },
  { id: "home", name: "家常碎豆腐", hint: "剩三成以上通关" },
  { id: "scallion", name: "葱花豆腐渣", hint: "剩不到三成通关" },
  { id: "soup", name: "豆腐汤", hint: "被剁成汤一次" },
  { id: "crab", name: "蟹黄豆腐", hint: "难模式通关" },
  { id: "threads", name: "文思豆腐", hint: "挨 8 刀还能通关" },
  { id: "stinky", name: "臭豆腐", hint: "一局糊脸 3 次并通关" },
];

export function comboMultiplier(streak: number): number {
  if (streak >= 12) return 4;
  if (streak >= 7) return 3;
  if (streak >= 3) return 2;
  return 1;
}

export function starsFor(won: boolean, percent: number): number {
  if (!won) return 0;
  if (percent >= 80) return 3;
  if (percent >= 50) return 2;
  return 1;
}

export function finalScore(base: number, won: boolean, percent: number, hard: boolean): number {
  const bonus = won ? 1000 + percent * 30 : 0;
  return Math.round((base + bonus) * (hard ? 1.5 : 1));
}

export function mainDish(percent: number, won: boolean): DishId {
  if (!won) return "soup";
  if (percent >= 90) return "whole";
  if (percent >= 60) return "mapo";
  if (percent >= 30) return "home";
  return "scallion";
}

export function dishesFor(run: { won: boolean; percent: number; hard: boolean; cuts: number; counters: number }): DishId[] {
  const out: DishId[] = [mainDish(run.percent, run.won)];
  if (run.won && run.hard) out.push("crab");
  if (run.won && run.cuts >= 8) out.push("threads");
  if (run.won && run.counters >= 3) out.push("stinky");
  return out;
}

export function jumpClearsSlash(kind: SlashKind, jumpHeight: number): boolean {
  return kind !== "normal" && jumpHeight > JUMP_CLEAR_HEIGHT;
}

export function grazeCharge(charge: number): number {
  return Math.max(0, Math.min(1, charge + 0.5));
}

export function dishName(percent: number, won: boolean): string {
  const id = mainDish(percent, won);
  return DISHES.find((dish) => dish.id === id)?.name ?? "";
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
  const limit = 0.16 * (sensitivity / SENSITIVITY.normal);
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
  counters: number;
  dishCount: number;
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
  add("slapper", stats.counters >= 4);
  add("gourmet", stats.dishCount >= DISHES.length);
  return earned;
}

export function challengeCopy(won: boolean, percent: number, distance: number, hard: boolean): string {
  const mode = hard ? "难" : "简单";
  if (!won) return `我在${mode}模式走了 ${Math.floor(distance)} 厘米就成了豆腐汤，你能走得更远吗？`;
  if (percent <= 40) {
    return `我只剩下${percent.toFixed(0)}%的豆腐，居然还是通关了，你能超过我吗？`;
  }
  return `我在${mode}模式还剩${percent.toFixed(0)}%的豆腐就通关了，你能超过我吗？`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
