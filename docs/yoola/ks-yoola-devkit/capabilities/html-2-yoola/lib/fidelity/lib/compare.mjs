import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

export function comparePNGs(reference, candidate, options, dpr = 1) {
  const a = PNG.sync.read(reference),
    b = PNG.sync.read(candidate);
  if (a.width !== b.width || a.height !== b.height)
    throw new Error(
      `截图尺寸不同：${a.width}×${a.height} / ${b.width}×${b.height}；不自动缩放`,
    );
  const { width, height } = a;
  const aa = Buffer.from(a.data),
    bb = Buffer.from(b.data);
  const ignored = new Uint8Array(width * height);
  const bounds = (r) => ({
    x: Math.max(0, Math.floor(r.x * dpr)),
    y: Math.max(0, Math.floor(r.y * dpr)),
    right: Math.min(width, Math.ceil((r.x + r.width) * dpr)),
    bottom: Math.min(height, Math.ceil((r.y + r.height) * dpr)),
  });
  for (const rect of options.ignore ?? []) {
    const r = bounds(rect);
    for (let y = r.y; y < r.bottom; y++)
      for (let x = r.x; x < r.right; x++) {
        const i = y * width + x;
        ignored[i] = 1;
        aa.fill(0, i * 4, i * 4 + 3);
        bb.fill(0, i * 4, i * 4 + 3);
        aa[i * 4 + 3] = bb[i * 4 + 3] = 255;
      }
  }
  const mask = new PNG({ width, height });
  pixelmatch(aa, bb, mask.data, width, height, {
    threshold: options.threshold,
    includeAA: options.includeAA,
    diffMask: true,
  });
  const overlay = new PNG({ width, height }),
    heatmap = new PNG({ width, height });
  let comparedPixels = 0,
    diffPixels = 0,
    left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let i = 0; i < width * height; i++) {
    const offset = i * 4,
      different = !ignored[i] && mask.data[offset + 3] > 0;
    if (!ignored[i]) comparedPixels++;
    if (different) {
      diffPixels++;
      const x = i % width,
        y = Math.floor(i / width);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    for (let c = 0; c < 3; c++) {
      overlay.data[offset + c] = Math.round(
        (a.data[offset + c] + b.data[offset + c]) / 2,
      );
      heatmap.data[offset + c] = ignored[i]
        ? 110
        : different
          ? [255, 65, 89][c]
          : Math.round(a.data[offset + c] * 0.24 + 190);
    }
    overlay.data[offset + 3] = heatmap.data[offset + 3] = 255;
  }
  if (!comparedPixels)
    throw new Error("忽略区域覆盖了整幅截图，不能计算通过率");
  const regions = (options.regions ?? []).map((rect) => {
    const r = bounds(rect);
    let count = 0,
      diff = 0;
    for (let y = r.y; y < r.bottom; y++)
      for (let x = r.x; x < r.right; x++) {
        const i = y * width + x;
        if (!ignored[i]) {
          count++;
          if (mask.data[i * 4 + 3]) diff++;
        }
      }
    return {
      ...rect,
      comparedPixels: count,
      diffPixels: diff,
      diffRatio: count ? diff / count : null,
    };
  });
  const diffRatio = diffPixels / comparedPixels;
  return {
    metrics: {
      width,
      height,
      comparedPixels,
      ignoredPixels: ignored.reduce((a, b) => a + b, 0),
      diffPixels,
      diffRatio,
      passed: diffRatio <= options.maxDiffRatio && regions.every((area,i)=>
        options.regions[i].maxDiffRatio===undefined || (area.comparedPixels>0 && area.diffRatio<=options.regions[i].maxDiffRatio)),
      bounds: diffPixels
        ? {
            x: left / dpr,
            y: top / dpr,
            width: (right - left + 1) / dpr,
            height: (bottom - top + 1) / dpr,
          }
        : null,
      regions,
    },
    overlay: PNG.sync.write(overlay),
    heatmap: PNG.sync.write(heatmap),
  };
}
