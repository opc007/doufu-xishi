import { dishUrl } from "./art";
import { BRUSH } from "./fx";
import { challengeCopy, dishName, mainDish } from "./rules";
import {
  SAVE_IMAGE_MIN_CLIENT_VERSION,
  SHARE_MIN_CLIENT_VERSION,
  getMiniToolForClient,
} from "./platform";
import type { ShareRun } from "./share-types";

export type { ShareRun };

type PosterHost = {
  show: (dataUrl: string, hint: string) => void;
  toast: (line: string) => void;
};

let host: PosterHost | null = null;

export function bindPosterHost(next: PosterHost): void {
  host = next;
}

export async function shareResult(run: ShareRun, background: HTMLImageElement): Promise<void> {
  const dataUrl = await renderPoster(run, background);
  if (!dataUrl) {
    toast("成绩图没画出来");
    return;
  }

  const shareTool = await getMiniToolForClient(SHARE_MIN_CLIENT_VERSION, ["share"]);
  if (shareTool && typeof shareTool.share === "function") {
    try {
      let image = dataUrl;
      const writer = await getMiniToolForClient(SHARE_MIN_CLIENT_VERSION, ["writeTempFile"]);
      if (writer && typeof writer.writeTempFile === "function") {
        try {
          const written = await writer.writeTempFile({ data: dataUrl });
          if (written && written.filePath) image = written.filePath;
        } catch {
          image = dataUrl;
        }
      }
      await shareTool.share({ type: "image", image_resource: image });
      return;
    } catch (error) {
      const code = error && typeof error === "object" ? (error as { errCode?: number }).errCode : undefined;
      if (code === 15503) {
        toast("今天分享次数用完了");
        showPoster(dataUrl, "可以截图保存这张成绩图");
        return;
      }
    }
  }

  const saveTool = await getMiniToolForClient(SAVE_IMAGE_MIN_CLIENT_VERSION, ["saveImageToPhotosAlbum"]);
  if (saveTool && typeof saveTool.saveImageToPhotosAlbum === "function") {
    try {
      await saveTool.saveImageToPhotosAlbum({ filePath: dataUrl });
      toast("成绩图已保存到相册");
      return;
    } catch {
      showPoster(dataUrl, "没能写入相册，可以截图保存");
      return;
    }
  }

  showPoster(dataUrl, "当前环境不能直接分享，可以截图保存");
}

async function renderPoster(run: ShareRun, background: HTMLImageElement): Promise<string | null> {
  const card = document.createElement("canvas");
  card.width = 720;
  card.height = 1280;
  const g = card.getContext("2d");
  if (!g) return null;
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
  g.font = "92px " + BRUSH;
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
  g.font = "64px " + BRUSH;
  g.fillText(dishName(run.percent, run.won), 360, 930);
  g.fillStyle = "#ffcf6b";
  g.font = "800 76px sans-serif";
  g.fillText(run.score.toLocaleString("en-US"), 360, 1010);

  g.textAlign = "left";
  g.fillStyle = "#f3ddb8";
  g.font = "26px sans-serif";
  g.fillText(
    (run.hard ? "难" : "简单") +
      " · " +
      "★".repeat(run.stars) +
      "☆".repeat(3 - run.stars) +
      " · 糊脸 " +
      run.counters +
      " 次 · 连躲 " +
      run.bestDodge,
    48,
    1068,
  );
  g.fillStyle = "#fff6e6";
  g.font = "24px sans-serif";
  wrap(g, copy, 48, 1112, 624, 34);
  g.fillStyle = "#d9b98a";
  g.font = "22px sans-serif";
  g.fillText("来小红书搜「豆腐西施」一起玩", 48, 1236);

  try {
    return card.toDataURL("image/png");
  } catch {
    return null;
  }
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

function toast(line: string): void {
  if (host) host.toast(line);
}

function showPoster(dataUrl: string, hint: string): void {
  if (host) host.show(dataUrl, hint);
}
