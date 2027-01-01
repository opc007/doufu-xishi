// Canvas 2D 离屏静态层缓存与局部恢复辅助：
// 基于标准离屏 <canvas> 缓存静态背景，严格遵循抖音游戏容器 2D 能力边界。

const MAX_LAYER_PIXELS = 2400000;

export const screen = document.querySelector('canvas#main-canvas');

export function createLayerCache(width, height) {
  const screenCtx = screen.getContext('2d');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  let logicalW = 1;
  let logicalH = 1;
  let scaleX = 1;
  let scaleY = 1;
  let dirty = true;

  function resize(nextW, nextH, dpr) {
    const w = Math.max(1, +nextW || 1);
    const h = Math.max(1, +nextH || 1);
    const maxRatio = Math.sqrt(MAX_LAYER_PIXELS / Math.max(1, w * h));
    const ratio = Math.min(2, Math.max(0.5, Math.min(Math.max(1, +dpr || 1), maxRatio)));
    const pxW = Math.max(1, Math.round(w * ratio));
    const pxH = Math.max(1, Math.round(h * ratio));
    if (w === logicalW && h === logicalH && canvas.width === pxW && canvas.height === pxH) return false;
    logicalW = w;
    logicalH = h;
    if (canvas.width !== pxW) canvas.width = pxW;
    if (canvas.height !== pxH) canvas.height = pxH;
    scaleX = pxW / w;
    scaleY = pxH / h;
    dirty = true;
    return true;
  }

  function invalidate() {
    dirty = true;
  }

  function restore(bounds) {
    if (!screenCtx || canvas.width <= 0 || canvas.height <= 0) return;
    const left = bounds ? Math.max(0, Math.floor(bounds.left * scaleX)) : 0;
    const top = bounds ? Math.max(0, Math.floor(bounds.top * scaleY)) : 0;
    const right = bounds ? Math.min(canvas.width, Math.ceil(bounds.right * scaleX)) : canvas.width;
    const bottom = bounds ? Math.min(canvas.height, Math.ceil(bounds.bottom * scaleY)) : canvas.height;
    if (right <= left || bottom <= top) return;
    const dstW = screenCtx.canvas && screenCtx.canvas.width > 0 ? screenCtx.canvas.width : canvas.width;
    const dstH = screenCtx.canvas && screenCtx.canvas.height > 0 ? screenCtx.canvas.height : canvas.height;
    const rx = dstW / canvas.width;
    const ry = dstH / canvas.height;
    screenCtx.setTransform(1, 0, 0, 1, 0, 0);
    screenCtx.drawImage(canvas, left, top, right - left, bottom - top, left * rx, top * ry, (right - left) * rx, (bottom - top) * ry);
  }

  function render(drawBackground, drawDynamic, dirtyBounds) {
    if (!screenCtx || !ctx) return;
    if (dirty) {
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      if (typeof drawBackground === 'function') drawBackground(logicalW, logicalH);
      dirty = false;
      restore();
    } else if (dirtyBounds) {
      restore(dirtyBounds);
    } else {
      return;
    }
    if (typeof drawDynamic === 'function') {
      screenCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      drawDynamic(logicalW, logicalH);
    }
  }

  function dispose() {
    dirty = true;
    canvas.width = 0;
    canvas.height = 0;
  }

  return {
    canvas,
    ctx,
    get dirty() { return dirty; },
    get width() { return logicalW; },
    get height() { return logicalH; },
    get scaleX() { return scaleX; },
    get scaleY() { return scaleY; },
    resize,
    invalidate,
    restore,
    render,
    dispose,
  };
}
