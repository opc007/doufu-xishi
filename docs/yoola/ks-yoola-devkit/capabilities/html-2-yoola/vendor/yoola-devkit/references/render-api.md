# WebGL 渲染规范

快手互动作品支持通过 Canvas 2D / WebGL / WebGL 2 渲染画面。遇到接口不可用、加白或兼容问题时，联系 Yoola 平台侧排查。

## 画布获取

```js
var canvas = window.canvas; // 全局唯一 Canvas 元素，由脚手架预置

// 可按需选择 2d / webgl / webgl2 上下文
var gl;
try { gl = canvas.getContext('webgl'); } catch (e) {}
```

通过 `KwaiRender.init()` 初始化后，`KwaiRender.canvas` 和 `KwaiRender.gl`（WebGL 上下文）已就绪，无需手动调用上述代码。

## 离屏画布

```js
// 离屏渲染优先在主 WebGL 上下文内使用 framebuffer
var framebuffer = gl.createFramebuffer();
// 用于渲染到纹理、缓存图层等
```

快手环境中离屏画布为 `ks.createCanvas()`（第 2 次及以后调用），H5 环境为 `document.createElement('canvas')`，`KwaiRender` 内部已做适配。

## 屏幕适配（resize）

`kwaiStandard/main.js` 内置 `resize()` 函数，已按 `devicePixelRatio` 设置 canvas 物理尺寸，布局参数写入 `AIGCUtils.Layout`。无需重复实现。

画布坐标系以**逻辑像素**为单位（`AIGCUtils.Layout.w` / `AIGCUtils.Layout.h`），绘制时不需要手动乘以 DPR。

场景背景可独立从画布原点绘制至四边；主体使用统一缩放比例和布局偏移。顶部系统控件和 `safeTop` 只用于自定义按钮及点击热区的避让。

H5 预览读取实际显示画布的宽高。普通调试先以 414×896 为尺寸上限，再按可用宽高等比缩放。平台预览中，宽窗口内居中放置符合作品方向和目标比例的画布，窄长手机使用实际竖屏视口。外层窗口可以留下背景，作品画布内部优先延展场景背景。横屏作品可通过 `orientation=landscape` 指定预览方向。

内容完整显示时，用同一缩放值 `s = Math.min(canvasW / designW, canvasH / designH)` 和对齐偏移 `offsetX`、`offsetY`。只允许背景在确认边缘可裁时使用等比覆盖，即 `Math.max(...)`，或用另外的场景图层延展边缘。直接将原图宽高改成与画布宽高一致会在比例不同时变形，禁止这样绘制。矩形容器可重排，文字、人物、圆环、方格和按钮等内容保持设计比例。缺少可延展的素材时允许留出协调的边缘空间。触控先减去对齐偏移，再除以相同的 `s`，映射回玩法设计坐标。

试玩至少检查 360×800 窄长视口、390×693 约 9:16 视口和 900×620 宽预览窗口。圆环应仍为圆形、原稿里的正方格应仍为正方格，正文与主要按钮应完整可见且热区对齐。

## 帧循环

`kwaiStandard/main.js` 是锁定模板，**游戏包不得修改**。快手端 `game.js` 先取得主画布，再引入依赖画布的业务模块，最后启动 `main.js`；H5 的 `index.html` 也要先设置 `window.canvas`，再引入业务模块。业务代码在 `gameplay/render/` 中将绘制挂接到主画布 `gl.clear` 之后，由模板清屏时同帧触发：

```js
// gameplay/render/render.js：由游戏实现 renderFrame(gl)，不修改 main.js
(function installMainClearHook() {
  function tryHook() {
    if (!window.canvas) return false;
    var gl = null;
    try { gl = window.canvas.getContext('webgl'); } catch (e) {}
    if (!gl) return false;
    if (gl.__gameHooked) return true;
    var origClear = gl.clear.bind(gl);
    var rendering = false;
    var hookedClear = function (mask) {
      origClear(mask);
      if (mask !== gl.COLOR_BUFFER_BIT || rendering) return;
      rendering = true;
      try { renderFrame(gl); } finally { rendering = false; }
    };
    try { gl.clear = hookedClear; } catch (e) {}
    if (gl.clear !== hookedClear) {
      console.error('[Render] 无法挂接主画布清屏，请检查运行环境');
      return true;
    }
    gl.__gameHooked = true;
    return true;
  }
  if (!tryHook()) {
    var retry = function () { if (!tryHook()) requestAnimationFrame(retry); };
    requestAnimationFrame(retry);
  }
})();
```

`renderFrame(gl)` 需由游戏实际实现并绘制画面；只引入文件不会自动绘制。重复清屏会覆盖已画内容，示例通过 `rendering` 防止绘制内的 `gl.clear` 递归触发自身。若环境不允许覆盖 `gl.clear`，不要认为挂接已成功，应针对该包采用其兼容的绘制入口。时间差使用 `AIGCUtils._now()` 计算，禁止直接调用 `performance.now()`。

## 触摸输入

```js
canvas.addEventListener('touchstart', onStart, { passive: false });
canvas.addEventListener('touchmove',  onMove,  { passive: false });
canvas.addEventListener('touchend',   onEnd,   { passive: false });
canvas.addEventListener('mousedown',  onStart);
canvas.addEventListener('mouseup',    onEnd);

// 坐标换算（逻辑像素）
function scalePos(cx, cy) {
  var r   = canvas.getBoundingClientRect();
  var dpr = window.devicePixelRatio || 1;
  return {
    x: ((cx - r.left) * (canvas.width  / dpr)) / r.width,
    y: ((cy - r.top)  * (canvas.height / dpr)) / r.height,
  };
}
```

`{ passive: false }` 是强制要求，否则快手容器无法阻止默认滚动行为。

## 禁止的 UI 实现方式

完整禁用 Web API 清单（含 DOM / 外部字体库等）见 [kwai-minigame-spec.md](kwai-minigame-spec.md#禁用-web-api-清单)，此处不重复列出。

## 帧率控制

```js
require('./kwaiOpenApi/kwai-render.js'); // game.js 中按需引入
KwaiRender.setPreferredFramesPerSecond(60); // 目标 60 fps
```

## 字体加载

```js
require('./kwaiOpenApi/kwai-render.js');
// 字体通过 ks.loadFont 加载，KwaiRender 内部封装，详见 kwai-api/render/font.md
```
