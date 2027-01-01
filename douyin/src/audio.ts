import { WorkshopFileAudio } from "../file-audio.js";

type Player = {
  unlock?: () => void;
  setMuted?: (muted: boolean) => void;
  bgm: (name: string) => void;
  sfx: (name: string) => void;
  stopBgm?: () => void;
};

function htmlPlayer(): Player {
  let bgm: HTMLAudioElement | null = null;
  const pool = new Map<string, HTMLAudioElement>();
  const src = (name: string) => `assets/audio/${name}.mp3`;
  return {
    unlock() {
      if (!bgm) {
        bgm = new Audio();
        bgm.loop = true;
        bgm.preload = "auto";
      }
    },
    setMuted(muted: boolean) {
      if (bgm) bgm.muted = muted;
      for (const el of pool.values()) el.muted = muted;
    },
    bgm(name: string) {
      this.unlock?.();
      if (!bgm) return;
      const next = src(name);
      if (!bgm.src.endsWith(next)) bgm.src = next;
      void bgm.play().catch(() => undefined);
    },
    sfx(name: string) {
      let el = pool.get(name);
      if (!el) {
        el = new Audio(src(name));
        pool.set(name, el);
      }
      el.currentTime = 0;
      void el.play().catch(() => undefined);
    },
    stopBgm() {
      bgm?.pause();
    },
  };
}

export class WorkshopAudio extends WorkshopFileAudio {
  constructor() {
    super(htmlPlayer());
  }
}
