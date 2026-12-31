import QRCode from "qrcode";
import { dishUrl } from "./art";
import { BRUSH } from "./fx";
import { PLAY_URL, challengeCopy, dishName, mainDish } from "./rules";
import type { ShareRun } from "./share-types";

export type { ShareRun };

export function bindPosterHost(_next: { show: (dataUrl: string, hint: string) => void; toast: (line: string) => void }): void {
  // The public site shares or downloads the poster directly.
}

export async function shareResult(run: ShareRun, background: HTMLImageElement): Promise<void> {
  const card = document.createElement("canvas");
  card.width = 720;
  card.height = 1280;
  const g = card.getContext("2d");
  if (!g) return;
  const copy = challengeCopy(run.won, run.percent, run.distance, run.hard);
  if (background.naturalWidth > 0) g.drawImage(background, 0, 0, 720, 1280);
  const shade = g.createLinearGradient(0, 520, 0, 1280);
  shade.addColorStop(0, "rgba(20, 9, 4, 0)");
  shade.addColorStop(0.3, "rgba(20, 9, 4, 0.82)");
  shade.addColorStop(1, "rgba(14, 6, 3, 0.96)");
  g.fillStyle = shade;
  g.fillRect(0, 520, 720, 760);

  g.textAlign = "center";
  g.fillStyle = "#ffe9b8";
  g.font = `92px ${BRUSH}`;
  g.shadowColor = "rgba(0, 0, 0, 0.7)";
  g.shadowBlur = 18;
  g.fillText("豆腐西施", 360, 120);
  g.shadowBlur = 0;

  const dish = await loadImage(dishUrl(mainDish(run.percent, run.won))).catch(() => null);
  if (dish) {
    const h = (270 * dish.naturalHeight) / dish.naturalWidth;
    g.drawImage(dish, 225, 860 - h, 270, h);
  }
  g.fillStyle = "#fff3da";
  g.font = `64px ${BRUSH}`;
  g.fillText(dishName(run.percent, run.won), 360, 930);
  g.fillStyle = "#ffcf6b";
  g.font = "800 76px sans-serif";
  g.fillText(run.score.toLocaleString("en-US"), 360, 1010);

  g.textAlign = "left";
  g.fillStyle = "#f3ddb8";
  g.font = "26px sans-serif";
  g.fillText(
    `${run.hard ? "难" : "简单"} · ${"★".repeat(run.stars)}${"☆".repeat(3 - run.stars)} · 糊脸 ${run.counters} 次 · 连躲 ${run.bestDodge}`,
    48,
    1068,
  );
  g.fillStyle = "#fff6e6";
  g.font = "24px sans-serif";
  wrap(g, copy, 48, 1112, 440, 34);
  g.fillStyle = "#d9b98a";
  g.font = "20px sans-serif";
  g.fillText(PLAY_URL.replace("https://", ""), 48, 1236);

  try {
    const code = await QRCode.toDataURL(PLAY_URL, { margin: 1, width: 168, color: { dark: "#2a160f", light: "#fff6e6" } });
    g.drawImage(await loadImage(code), 512, 1082, 160, 160);
  } catch {
    // The poster still carries the address if the code cannot be drawn.
  }

  const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, "image/png"));
  if (!blob) return;
  const file = new File([blob], "doufu-xishi.png", { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "豆腐西施", text: `${copy} ${PLAY_URL}` });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "豆腐西施.png";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, lineHeight: number): void {
  let line = "";
  let cursor = y;
  for (const char of text) {
    if (line && "，。？！".indexOf(char) < 0 && g.measureText(line + char).width > width) {
      g.fillText(line, x, cursor);
      line = char;
      cursor += lineHeight;
    } else {
      line += char;
    }
  }
  if (line) g.fillText(line, x, cursor);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(src));
    img.src = src;
  });
}
