import type { DishId } from "./rules";

export type PoseName =
  | "idle"
  | "windup"
  | "slam"
  | "sweep"
  | "rage"
  | "laugh"
  | "tired"
  | "splat"
  | "dual-idle"
  | "dual-windup"
  | "dual-slam"
  | "dual-sweep";

export type SpriteName = "bean" | "gold" | "oil" | "scallion" | "bowl" | "pin" | "cleaver";

export type Art = {
  play: HTMLImageElement;
  title: HTMLImageElement;
  fail: HTMLImageElement;
  smash: HTMLImageElement;
  rub: HTMLImageElement;
  hearts: HTMLImageElement;
  kiss: HTMLImageElement;
  poses: Record<PoseName, HTMLImageElement>;
  sprites: Record<SpriteName, HTMLImageElement>;
};

const BASE = import.meta.env.BASE_URL;

const SCENES = {
  play: `${BASE}art/play.jpg`,
  title: `${BASE}art/title.jpg`,
  fail: `${BASE}art/fail.jpg`,
  smash: `${BASE}art/end-smash.jpg`,
  rub: `${BASE}art/end-rub.jpg`,
  hearts: `${BASE}art/end-hearts.jpg`,
  kiss: `${BASE}art/end-kiss.jpg`,
} as const;

const POSES: PoseName[] = [
  "idle",
  "windup",
  "slam",
  "sweep",
  "rage",
  "laugh",
  "tired",
  "splat",
  "dual-idle",
  "dual-windup",
  "dual-slam",
  "dual-sweep",
];

const SPRITES: SpriteName[] = ["bean", "gold", "oil", "scallion", "bowl", "pin", "cleaver"];

export function dishUrl(id: DishId): string {
  return `${BASE}art/dish-${id}.webp`;
}

export function drawable(image: HTMLImageElement): boolean {
  return image.complete && image.naturalWidth > 0;
}

/** Everything the first run needs. The end scenes keep loading in the background. */
export function loadArt(onProgress: (done: number, total: number) => void): { art: Art; ready: Promise<void> } {
  let done = 0;
  const needed: Promise<void>[] = [];
  const total = 1 + POSES.length + SPRITES.length;
  const need = (src: string): HTMLImageElement => {
    const image = new Image();
    needed.push(
      fetchImage(image, src).then(() => {
        done += 1;
        onProgress(done, total);
      }),
    );
    return image;
  };
  const later = (src: string): HTMLImageElement => {
    const image = new Image();
    void fetchImage(image, src).catch(() => undefined);
    return image;
  };

  const poses = Object.fromEntries(POSES.map((name) => [name, need(`${BASE}art/pose-${name}.webp`)])) as Art["poses"];
  const sprites = Object.fromEntries(SPRITES.map((name) => [name, need(`${BASE}art/item-${name}.webp`)])) as Art["sprites"];
  const art: Art = {
    play: need(SCENES.play),
    title: later(SCENES.title),
    fail: later(SCENES.fail),
    smash: later(SCENES.smash),
    rub: later(SCENES.rub),
    hearts: later(SCENES.hearts),
    kiss: later(SCENES.kiss),
    poses,
    sprites,
  };
  return { art, ready: Promise.all(needed).then(() => undefined) };
}

function fetchImage(image: HTMLImageElement, src: string, retries = 3): Promise<void> {
  return new Promise((resolve, reject) => {
    let left = retries;
    image.onload = () => {
      image.decode().then(resolve, () => resolve());
    };
    image.onerror = () => {
      if (left <= 0) {
        reject(new Error(src));
        return;
      }
      left -= 1;
      window.setTimeout(() => {
        image.src = `${src}?retry=${retries - left}`;
      }, 500);
    };
    image.src = src;
  });
}
