import { ACHIEVEMENTS, DISHES, type AchievementId, type DishId, type Sensitivity } from "./rules";
import type { Difficulty } from "./sim";
import { STORAGE_MIN_CLIENT_VERSION, XHS, getMiniToolForClient } from "./platform";

const PREFIX = "doufu-xishi-";
const SAVE_KEY = "progress";

type SaveBlob = Record<string, string>;

const memory: SaveBlob = {};
let persistNotice: ((message: string) => void) | null = null;
let ready: Promise<void> | null = null;
let writeChain: Promise<void> = Promise.resolve();
let xhsWritable = false;

export function onPersistNotice(handler: ((message: string) => void) | null): void {
  persistNotice = handler;
}

function notice(message: string): void {
  if (persistNotice) persistNotice(message);
}

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Private windows can refuse storage. The run still works without a saved record.
  }
}

function snapshot(): SaveBlob {
  const out: SaveBlob = {};
  const keys = Object.keys(memory);
  for (let i = 0; i < keys.length; i += 1) out[keys[i]] = memory[keys[i]];
  return out;
}

function applyBlob(blob: SaveBlob): void {
  const keys = Object.keys(blob);
  for (let i = 0; i < keys.length; i += 1) {
    const value = blob[keys[i]];
    if (typeof value === "string") memory[keys[i]] = value;
  }
}

function parseStored(data: string | null | undefined): SaveBlob | null {
  if (data === null || data === undefined || data === "") return {};
  try {
    const raw: unknown = JSON.parse(data);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const blob: SaveBlob = {};
    const record = raw as Record<string, unknown>;
    const keys = Object.keys(record);
    for (let i = 0; i < keys.length; i += 1) {
      const value = record[keys[i]];
      if (typeof value === "string") blob[keys[i]] = value;
    }
    return blob;
  } catch {
    return null;
  }
}

async function persistXhs(): Promise<void> {
  if (!xhsWritable) return;
  const tool = await getMiniToolForClient(STORAGE_MIN_CLIENT_VERSION, ["setStorage"]);
  if (!tool || typeof tool.setStorage !== "function") {
    notice("进度没能保存");
    return;
  }
  try {
    const result = await tool.setStorage({ key: SAVE_KEY, data: JSON.stringify(snapshot()) });
    if (!result || result.errMsg !== "setStorage:ok") notice("进度没能保存");
  } catch {
    notice("进度没能保存");
  }
}

function queuePersist(): void {
  writeChain = writeChain.then(persistXhs, persistXhs);
}

async function loadXhs(): Promise<void> {
  const tool = await getMiniToolForClient(STORAGE_MIN_CLIENT_VERSION, ["getStorage", "setStorage"]);
  if (!tool || typeof tool.getStorage !== "function") {
    xhsWritable = false;
    return;
  }
  try {
    const result = await tool.getStorage({ key: SAVE_KEY });
    const parsed = parseStored(result ? result.data : "");
    if (parsed === null) {
      xhsWritable = false;
      notice("存档读取失败，本局进度只留在这一次打开里");
      return;
    }
    applyBlob(parsed);
    xhsWritable = true;
  } catch {
    xhsWritable = false;
    notice("存档读取失败，本局进度只留在这一次打开里");
  }
}

function read(key: string): string | null {
  if (XHS) return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
  return readLocal(key);
}

function write(key: string, value: string): void {
  if (XHS) {
    memory[key] = value;
    queuePersist();
    return;
  }
  writeLocal(key, value);
}

function readList<T extends string>(key: string, known: readonly T[]): T[] {
  try {
    const raw: unknown = JSON.parse(read(key) || "[]");
    if (!Array.isArray(raw)) return [];
    const out: T[] = [];
    for (let i = 0; i < known.length; i += 1) {
      if (raw.indexOf(known[i]) >= 0) out.push(known[i]);
    }
    return out;
  } catch {
    return [];
  }
}

function readNumber(key: string): number {
  const value = Number(read(key) || "0");
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export const store = {
  init(): Promise<void> {
    if (!ready) ready = XHS ? loadXhs() : Promise.resolve();
    return ready;
  },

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
    write("achievements", JSON.stringify(store.achievements().concat(ids)));
  },
  dishes: (): DishId[] => readList("dishes", DISHES.map((item) => item.id)),
  addDishes(ids: DishId[]): DishId[] {
    const owned = store.dishes();
    const fresh = ids.filter((id) => owned.indexOf(id) < 0);
    if (fresh.length > 0) write("dishes", JSON.stringify(owned.concat(fresh)));
    return fresh;
  },
};
