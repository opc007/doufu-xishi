import { ACHIEVEMENTS, DISHES, type AchievementId, type DishId, type Sensitivity } from "./rules";
import type { Difficulty } from "./sim";

const PREFIX = "doufu-xishi-";

function read(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Private windows can refuse storage. The run still works without a saved record.
  }
}

function readList<T extends string>(key: string, known: readonly T[]): T[] {
  try {
    const raw: unknown = JSON.parse(read(key) ?? "[]");
    return Array.isArray(raw) ? known.filter((id) => raw.includes(id)) : [];
  } catch {
    return [];
  }
}

function readNumber(key: string): number {
  const value = Number(read(key) ?? "0");
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export const store = {
  sensitivity(): Sensitivity {
    const value = read("sens");
    return value === "slow" || value === "fast" ? value : "normal";
  },
  setSensitivity: (value: Sensitivity) => write("sens", value),

  muted: () => read("muted") === "1",
  setMuted: (value: boolean) => write("muted", value ? "1" : "0"),

  learned: () => read("learned") === "1",
  setLearned: (value: boolean) => write("learned", value ? "1" : "0"),

  bestPercent: (mode: Difficulty) => readNumber(`best-${mode}`),
  setBestPercent: (mode: Difficulty, value: number) => write(`best-${mode}`, value.toFixed(1)),
  bestScore: (mode: Difficulty) => readNumber(`score-${mode}`),
  setBestScore: (mode: Difficulty, value: number) => write(`score-${mode}`, String(value)),

  ultDodges: () => Math.floor(readNumber("ult-dodges")),
  setUltDodges: (value: number) => write("ult-dodges", String(value)),

  achievements: (): AchievementId[] => readList("achievements", ACHIEVEMENTS.map((item) => item.id)),
  addAchievements(ids: AchievementId[]): void {
    write("achievements", JSON.stringify([...store.achievements(), ...ids]));
  },
  dishes: (): DishId[] => readList("dishes", DISHES.map((item) => item.id)),
  addDishes(ids: DishId[]): DishId[] {
    const owned = store.dishes();
    const fresh = ids.filter((id) => !owned.includes(id));
    if (fresh.length > 0) write("dishes", JSON.stringify([...owned, ...fresh]));
    return fresh;
  },
};
