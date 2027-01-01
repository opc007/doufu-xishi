# Canvas 2D：产物标准和写法

Canvas 2D 互动内容是一个网页：入口 `index.html`，一块画布，全部内容用 2D 上下文画。`check` 读 `index.html`，把脚本打成一个包、前面加上适配层和 CLI 编出的入口，转成以 `game.js` 为入口的互动内容产物，让它在没有网页的互动内容容器里运行。所以写法要照下面的标准，否则浏览器里能玩、到了互动内容里出问题。

## 产物标准

| 项目 | 要求 | check 不满足时 |
|---|---|---|
| 入口 | 根目录的 `index.html`，里面有脚本 | 错误 `h5.no-script` |
| 本地脚本 | `index.html` 引用的脚本都在工程里，路径用相对路径 | 错误 `h5.script-missing` |
| 画面 | 只有一块画布，用 `getContext('2d')` 画全部内容：背景、角色、文字、按钮 | 提醒 `h5.dom-content`、`h5.canvases` |
| 方向 | 默认竖屏：`<meta name="openplay-orientation" content="portrait">`；横屏用 `landscape`，可用 `openplay.json.feedOrientation` 单独声明 Feed 方向 | 没写时提醒 `h5.orientation` |
| 场景 | Feed 场景写在 `scenes/feed.js`，详情页场景写在 `scenes/detail.js`，`main.js` 按宿主场景用 `import()` 加载 | 不查，自己确认 |
| 操作 | Feed 里只用点按：`pointerdown`、`pointerup` 或 `touchstart` 系列 | 只找到键盘操作时提醒 `common.keyboard-only` |
| 首屏 | 同步初始化取 Ready 回调，首帧绘制完成且点按可用后调用 | 不查，自己确认 |
| 留边 | 按钮、文字与命中区按安全区快照布局，无快照时按保守留边 | 不查，自己确认 |
| 字体 | 字体文件放进工程，用 `FontFace` 加载；不引用站外样式和字体 | 提醒 `h5.remote-css` |
| 素材 | 图片、声音用相对路径 | — |
| 不能用 | Worker、视频元素、指针锁定、blob 地址、往页面元素上写文字；宿主的 `tt`（互动内容里只剩 `request`、`callGameContainerMethod`）、旧的 `openplay` | 提醒；`openplay` 提醒 `h5.legacy-sdk` |
| 大小 | 要处理的文件不超过 1 GB。按[首屏与后续资源](dy-interactive.md#首屏与后续资源)放置素材，核对[包体限制](checklist.md#最终产物) | 错误 `common.size`、`package.zip-expanded-limit`、`common.zip-size` |
| SDK | `index.html` 里在互动内容脚本之前 `<script src="douyin-interact-bridge-sdk.js"></script>`，用全局 `dy` | — |

<why>互动内容容器里没有网页，只有一块屏幕画布。适配层把互动内容建的第一块画布接到屏幕上，再补出图片、声音、存储、网络和触摸事件；HTML 元素和 CSS 都不会显示。</why>

## 目录

`template` 不建用户的工程，它生成一份**参考模板**给你看：一个能通过 `check` 和[无头自检](preview-selftest.md)的最简单的 Canvas 2D 互动内容。写新互动内容时：

1. 生成参考模板：`douyin-interact-bridge-cli template <临时目录> --name <互动内容名> --json`。临时目录要是新的空目录（比如 `mktemp -d` 建一个，再在里面放 `ref/`），不要放在用户的工程里。
2. 读一遍参考模板的 `index.html`、`main.js`、`scenes/feed.js`、`scenes/detail.js`：一个合标准的互动内容长什么样、文件怎么摆。
3. 在用户要的目录里建工程，照参考模板摆成这样：

```
index.html        入口：竖屏声明、douyin-interact-bridge-sdk.js、main.js（从参考模板拷，--name 给了互动内容名的话标题已经对了）
openplay.json     声明 detailEntry 为 scenes/detail.js（从参考模板拷）
main.js           入口脚本：场景切换、安全区布局、Ready（照参考模板的写，共享进度换成这个互动内容的）
scenes/feed.js    Feed 场景：只用点按（必须单独一个文件）
scenes/detail.js  详情页场景：切到详情页才挂载，安全区里可以拖动（必须单独一个文件）
<共享模块>.js      两个场景共用的规则、数值、画法和进度（比如完整例子里的 mole.js），名字自己起，别叫 game.js
cloud-progress.js  云存档读写与最高分合并（从参考模板拷）
douyin-interact-bridge-sdk.js  SDK 运行时（从参考模板拷；check 时换成 CLI 自带的那一版）
.dy/dy.d.ts       dy 的类型声明，编辑器提示用，不进产物（从参考模板拷）
fonts/            思源黑体和许可证（SIL OFL 1.1），用 FontFace 加载（从参考模板拷）
.gitignore        忽略 .douyin-interact-bridge-cli/（从参考模板拷）
```

Feed 场景和详情页场景各用一个文件。共用素材放进 `assets/`，只有详情页使用的素材放进 `detail/assets/`，引用使用项目根相对路径。`check` 转出的产物在 `.douyin-interact-bridge-cli/build/`，不要手改。

## 写法

### 两个场景文件

参考模板的 `main.js` 用 `dy.onLifecycleChange` 取得初值，并跟踪切页、切后台和回前台。Feed 首屏调用 Ready 后，用动态 `import()` 预加载详情分包。切到详情时，调用详情模块的 `prepareScene()` 读取专属素材，资源就绪后挂载。详情冷启动直接加载。

每个场景文件导出 `createScene()`，返回 `main.js` 会调的几个方法：

| 方法 | 什么时候调 | 做什么 |
|---|---|---|
| `mount(app)` | 切到这个场景 | 记下 `app`（画布、`app.box` 安全区矩形、`app.centeredBand`、`app.placeCenteredHitbox`、`app.font`、`app.applyDesignTransform`、`app.vibrate`、`app.store`）；用 `app.createAssets()` 新建本场景的资源域 |
| `unmount()` | 切走 | 清掉进行中的触点、拖动、动画，调用 `assets.dispose()` 释放图片、离屏画布和音频（[内存](performance.md#内存离开就释放)） |
| `onLayout()` | 安全区或窗口变了 | 按新的 `app.box`、`app.centeredBand` 与 `app.placeCenteredHitbox` 重排 |
| `update(dt)` | 每帧（切后台时不调） | 推进规则和动画 |
| `onPointer(type, p, e)` | 画布上的 `pointerdown`、`pointermove`、`pointerup`、`pointercancel` | `p` 是设计坐标；Feed 只认点按，详情页可以拖动 |
| `render(ctx)` | 每帧 | 背景与世界铺满全屏（禁止画中画内容框），文字/气泡按 `centeredBand` 居中，按钮按 `placeCenteredHitbox` 避让居中 |

两个场景共用的东西放进共享模块，两个场景文件都 `import` 它：规则、数值、画法，以及这一局的进度。ES 模块只执行一次，两个场景拿到的是同一份状态，所以 Feed 里玩到一半进详情页能接着玩；场景文件自己只留切走就该清掉的状态。两处玩法一样也这样拆，场景文件只管各自的布局、输入和画面。

### 设计尺寸和屏幕

以下以竖屏 720×1560 设计尺寸为例，整体缩放并居中放进屏幕；绘制和命中使用同一坐标系。性能参数由作品及实际数据决定：

```js
import { pointerToCanvasUV } from './pointer-coordinates.js';

var W = 720, H = 1560, dpr = 1, scale = 1, ox = 0, oy = 0;
function applyCanvasSize() {
  // 总像素不超过 240 万，平板和折叠屏上自动降低清晰度
  dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2400000 / (window.innerWidth * window.innerHeight)));
  var nextW = Math.round(window.innerWidth * dpr);
  var nextH = Math.round(window.innerHeight * dpr);
  if (canvas.width !== nextW) canvas.width = nextW;
  if (canvas.height !== nextH) canvas.height = nextH;
  scale = Math.min(canvas.width / W, canvas.height / H);
  ox = (canvas.width - W * scale) / 2;
  oy = (canvas.height - H * scale) / 2;
}
applyCanvasSize();
var ctx = canvas.getContext('2d');
// 画之前：ctx.setTransform(scale, 0, 0, scale, ox, oy)，之后都按 720×1560 的坐标画
// 逻辑像素（安全区快照）换算成设计坐标：
function toDesign(x, y) { return { x: (x * dpr - ox) / scale, y: (y * dpr - oy) / scale }; }
function pointerToDesign(e) {
  const uv = pointerToCanvasUV(e, canvas);
  if (!uv) return null;
  return { x: (uv.x * canvas.width - ox) / scale, y: (uv.y * canvas.height - oy) / scale };
}
```

保留模板的 `pointer-coordinates.js`，统一使用标准 `PointerEvent` 的 `clientX/Y` 扣除 `canvas.getBoundingClientRect()` 偏移后按显示宽高归一化（**严禁读取非契约字段 `event.canvasX/Y`**，否则触发 `api.runtime-filtered`）。按钮绘制与命中测试使用同一套设计坐标。

画布用 `document.createElement('canvas')` 建好放进页面，CSS 让它铺满（参考模板的 `index.html` 里样式已经写好）。第一块画布是屏幕画布，其他画布只能作为离屏画布。

已有安卓 Krypton/Skity 场景中观察到上下文重置后缓存的 `CanvasGradient` 可能失效；涉及渐变和尺寸变化时需验证实际设备画面，不能把该现象当作所有设备的普遍行为。

### 留边与居中优先布局

统一通过 `dy.watchSafeArea(listener)` 订阅安全区（注册时同步收到初值，快照变化及切窗失效回退为 `null` 时自动触发，退出时调用 `unsubscribe()`）。将矩形逻辑像素用 `toDesign` 换算成设计坐标，更新绘制和命中区。采用「全屏世界层 / 居中 UI 层 / 避让交互层」三层解耦：无论 Feed 还是详情页，**背景与可延展玩法世界铺满 100% 当前视口（严禁缩成画中画内容框或留上下黑条）**；标题、提示气泡、状态卡片、菜单等展示 UI 居中优先；点击按钮、滑杆等交互控件在完整避开 `safeArea` 外沿与 `avoidAreas` 的前提下**高优先级保持居中且不遮挡视觉主体**——不要简单地把整块 `safeArea` 减去右侧局部 `avoidAreas` 得到偏左矩形，再把标题、气泡、舞台和按钮全部按偏左矩形排版。

参考模板内置了共享模块 `safe-layout.js`（Canvas 2D 与 Three.js 模板通用，先调用一次 `resolveSafeRegions` 缓存解析结果再复用），通过 `app` 暴露三个接口：

- `app.centeredBand(yTop, yBottom)`：供非交互展示 UI（标题、副标题、提示气泡、任务条、状态卡片）按自身纵向区间取最大对称居中宽带，不被下方 Feed 右侧互动列等局部 `avoidAreas` 连累挤窄或拉偏。
- `app.isPointInteractive(point, options)`：供全屏点击、长按蓄力、全屏拖动等自由交互区判定触点是否落在原始 `safeArea` 内且未落入任何 `avoidAreas`（不做左右对称裁剪，避免左侧无遮挡区变成死区）；具体按钮仍按 `placeCenteredHitbox` 返回的对称居中矩形独立命中。
- `app.placeCenteredHitbox({ width, height, hardMinWidth, minHeight, preferredY, bottomGap, avoidGap, lockSize })`：供点击按钮、滑杆、操作面板等交互控件按所在纵向区间居中避让（含 `avoidGap` 间距）；原位能对称收窄至 `>= hardMinWidth` 时直接留原位居中；中轴本身被挡、整行无空隙或 `lockSize: true` 时按最小纵向位移移出局部避让带居中，均不可行时取距中轴最近落点。**极端窄带 badcase 兜底**：若中轴未被遮挡但对称可用宽已不足 `hardMinWidth`（几何不可解），为避免静默跳位掩盖问题不做纵向避让，保留 `hardMinWidth` 原位居中并显式返回 `collided: true`（`reason: 'below-min-width'`）暴露冲突（不视为合规避让，须缩短文案或改图标降低 `hardMinWidth`）。按钮内文字使用 `app.drawFittedText(...)` 无变形绘制（支持折行与等比缩字，禁止传 `fillText` 的 `maxWidth` 压扁字形），绘制与命中都用返回矩形。返回值的 `reason`（`fit` / `narrowed` / `below-min-width` / `row-blocked` / `center-blocked` / `size-locked`）与 `collided` 可写入日志对照真机与模拟器。
- `app.box`（由 `safeBox(...)` 计算）：供整体主舞台或棋盘参考，扣除 `avoidAreas` 后优先取以屏幕水平中轴对称的最大矩形，回退时优先离屏幕中轴偏移最小。缺快照时按 `scene`（`'feed'` / `'detail'`）分别使用对称保守留边（设计坐标，与各引擎模板统一比例，详见 [container.md](container.md)「安全区」）：

```js
var SAFE_FEED = { left: W * 0.2, top: H * 0.15, right: W * 0.8, bottom: H * 0.75 };
var SAFE_DETAIL = { left: W * 0.12, top: H * 0.15, right: W * 0.88, bottom: H * 0.9 };
```

上边避开状态栏和详情页顶部导航，Feed 左右对称留出右侧互动列宽度（避免居中元素左偏），下边留给作者名、描述和平台主按钮；详情页左右对称避开边缘手势热区，下边避开系统导航与右下音乐开关。背景始终按 `setTransform(1, 0, 0, 1, 0, 0)` 铺满完整画布。

### 主循环和首屏

```js
const ready = dy.deferFeedReady();
var last = performance.now(), frameId = null;
function invalidate() {
  if (paused || frameId !== null) return;
  last = performance.now();
  frameId = requestAnimationFrame(frame);
}
function frame(now) {
  frameId = null;
  if (paused) return;
  var animating = update(Math.min(0.05, (now - last) / 1000)) !== false;
  last = now;
  draw();
  if (animating && frameId === null) frameId = requestAnimationFrame(frame);
}
draw();
ready();
invalidate();
```

同步初始化时取得 Ready 回调，首屏画好且点按可用后调用。上述循环仅为示例；加载、渲染和性能决策根据作品需要及实际数据确定。

### 按钮和点按

按钮就是画出来的圆角矩形加文字。输入处理须遵守 Feed 点按规则且不阻断宿主翻页；以下以 `pointerdown` 和 `pointerToDesign(e)` 的坐标命中为例：

```js
var buttons = [];
function button(label, x, y, w, h, onTap) { /* 画圆角矩形和文字 */ buttons.push({ x: x, y: y, w: w, h: h, onTap: onTap }); }
canvas.addEventListener('pointerdown', function (e) {
  var p = pointerToDesign(e);
  buttons.forEach(function (b) { if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) b.onTap(); });
});
```

- Feed 只用点按（见下方打地鼠 `scenes/feed.js` 示范）。需要拖动或长按的玩法只写在 `scenes/detail.js` 里，先核对手势起点避开宿主热区（详情页右侧有 44dp 宿主左滑进个人页拦截区）。
- 能点的东西不小于 88×88（设计尺寸）。
- 没有弹窗、Toast：结果、提示都画在画面里，不用 `dy.showModal`、`dy.showToast`。
- 点中、得分时可以振动一下：`if (typeof dy !== 'undefined' && typeof dy.vibrateShort === 'function') dy.vibrateShort({});`

### 文字

```js
var family = dy.loadFont && dy.loadFont('fonts/NotoSansSC-Subset.ttf');
if (!family && typeof FontFace === 'function' && document.fonts) {
  var face = new FontFace('GameFont', 'url(fonts/NotoSansSC-Subset.ttf)');
  face.load().then(function (f) { document.fonts.add(f); font = 'GameFont, sans-serif'; invalidate(); }, function () {});
}
ctx.font = '48px ' + font;
ctx.textAlign = 'center';
ctx.fillText('得分 12', 360, 200);
```

验证作品所需文字均能显示，并保留字体许可（[resources.md](resources.md#字体)）。正文不小于 28，按钮和标题 36 以上（设计尺寸）。原生 2D 上下文的 `measureText()` 可能缺少盒度量；H5 适配层提供兜底，仍需在目标环境验证。适配层也提供 `ImageData` 与 `putImageData` 兼容。

### 图片和声音

```js
var img = new Image();
img.onload = function () { ready = true; };
img.src = 'assets/mole.png';
ctx.drawImage(img, x, y, w, h);

var hit = new Audio('assets/hit.mp3');
hit.play();     // 命中时播放音效
```

素材格式和兼容要求见 [resources.md](resources.md)；验证实际画面与交互。平台打包可能剔除 `.webp`；原生图片对象的加载状态和失败处理需在目标设备验证。

### 矢量路径与 `Path2D`

H5 适配层提供 `Path2D`、SVG 路径解析和 `ctx.roundRect` 兼容；原生小游戏工程的 API 可用性需在实际宿主验证。

### 存档

将参考模板中的 `cloud-progress.js` 拷入工程。最高分可直接复用 `createBestScore()`。启动时在后台调用 `start()`，结算时调用 `record(score)`，界面读取 `best`。模板内部直接调用 `dy.loadArchive()`、`dy.saveArchive()`，先成功读档再保存。

关卡等结构化进度可复用同一文件的 `createCloudProgress(snapshot, restore)`。前者返回一份完整的可序列化快照，后者校验和合并已解析的云档，内容无效时抛错。数据变化后调用 `changed()`，回到前台时调用 `start()` 重试未成功的读档。见 [互动内容接入](dy.md)。

### 切到后台

适配层把宿主的前后台转成网页的 `visibilitychange`：

```js
document.addEventListener('visibilitychange', function () {
  paused = document.hidden;                        // 切后台：停计时、停背景音乐
  if (!paused) last = performance.now();           // 回来：重设上一帧的时间
});
```

## 用不了的东西

| 不能用 | 原因 | 换成 |
|---|---|---|
| HTML 元素做界面（div、button、input） | 互动内容里只显示画布 | 画在画布里 |
| `innerHTML`、`textContent` 写文字 | 不会显示 | `fillText` |
| `<link>` 引的站外样式、网络字体 | 不会加载 | 字体放进工程，`FontFace` 加载 |
| Worker、视频元素、`URL.createObjectURL` | 没有 | 分帧处理；序列帧 |
| 键盘、鼠标悬停、右键 | 手机上没有 | 点按 |
| `alert`、`confirm`、`dy.showModal`、`dy.showToast` | 容器规范不允许弹窗 | 画在画面里 |
| `tt.xxx`、`openplay.xxx` | 互动内容里拿不到宿主的 `tt`，`openplay` 已经换成 `dy` | 浏览器写法或 `dy` 的接口（[sdk.md](sdk.md)） |

## 完整例子：打地鼠

竖屏。九个洞里随机冒出地鼠，点中加分，30 秒一局，越到后面冒得越快；有开始、结束、再来一局，最高分存入当前玩家的云档。Feed 里点地鼠；进详情页接着这一局，还能按住锤子一路划过去连敲。本例演示使用宿主跳转按钮（生成模板时加 `--detail-entry host`，或使用默认自绘模式并在 `scenes/feed.js` 补充自绘入口调用 `dy.enterDetail()`）。全部用图形画。

照上面「目录」建好工程：`index.html`、`openplay.json`、`cloud-progress.js`、`douyin-interact-bridge-sdk.js`、`.dy/`、`fonts/`、`.gitignore` 和 `main.js` 从 `template --name 打地鼠 --detail-entry host` 生成的参考模板拷（`main.js` 不用改：场景切换、安全区、Ready 和两个场景共用的云存档都在里面），再写下面三个文件，然后 `check --json`、按 [规则 4](../SKILL.md#4-每写完一版就校验跑模拟器) `pack` 并跑 Feed 和详情冷启动的双 DPR 无头自检。全部通过后用 `preview --no-open` [保留预览会话](preview-selftest.md#保留预览会话)，将入口和报告一起交付。用户明确要求预览或调试时，按规则 4 打开浏览器并提供可重新打开的入口。需要上传时按规则 6 处理。

`mole.js`（两个场景共用的规则、布局和画法，这一局的进度也在这里）：

```js
// 打地鼠的规则和画法：Feed、详情页两个场景共用，这里不接输入。
// 模块只执行一次，两个场景拿到的是同一个 game：Feed 里打到一半进详情页，这一局接着打。
const ROUND = 30;

export const game = {
  state: 'ready',            // ready 等开始；play 互动内容中；over 结束
  score: 0, left: ROUND, newBest: false, spawnIn: 0,
  holes: Array.from({ length: 9 }, function () { return { up: 0, hit: 0 }; }),
};

// ---------- 规则 ----------
export function start() {
  Object.assign(game, { state: 'play', score: 0, left: ROUND, newBest: false, spawnIn: 0.3 });
  game.holes.forEach(function (h) { h.up = 0; h.hit = 0; });
}
function gameOver(store) {
  game.state = 'over';
  game.holes.forEach(function (h) { h.up = 0; });
  game.newBest = game.score > store.best;
  store.recordBest(game.score);
}
export function tick(dt, store) {
  game.holes.forEach(function (h) { h.hit = Math.max(0, h.hit - dt); });
  if (game.state !== 'play') return;
  game.left -= dt;
  if (game.left <= 0) { game.left = 0; gameOver(store); return; }
  const pace = 1 - game.left / ROUND;                          // 0 → 1：越到后面越快
  game.spawnIn -= dt;
  if (game.spawnIn <= 0) {
    const free = game.holes.filter(function (h) { return h.up <= 0 && h.hit <= 0; });
    if (free.length) free[(Math.random() * free.length) | 0].up = 1.1 - pace * 0.55;   // 冒出来停留几秒
    game.spawnIn = 0.75 - pace * 0.4;
  }
  game.holes.forEach(function (h) { h.up = Math.max(0, h.up - dt); });
}
export function whack(i) {                                      // 打中返回 true
  const h = game.holes[i];
  if (game.state !== 'play' || !h || h.up <= 0) return false;
  h.up = 0; h.hit = 0.25; game.score += 1;
  return true;
}

// ---------- 布局：box 是 main.js 按安全区算出的矩形（设计坐标） ----------
// 抬头 150、九个洞、底下提示和按钮 210，整块放在 box 里、上下居中
export function board(box) {
  const w = box.right - box.left, h = box.bottom - box.top;
  const cell = Math.min(w / 3, (h - 360) / 3);
  const x0 = (box.left + box.right) / 2 - cell * 1.5;
  const top = box.top + (h - (150 + cell * 3 + 210)) / 2 + 150;
  const centers = game.holes.map(function (_, i) {
    return { x: x0 + cell * (i % 3 + 0.5), y: top + cell * (Math.floor(i / 3) + 0.5) };
  });
  const bw = Math.min(400, w);
  return { cell: cell, top: top, cx: x0 + cell * 1.5, below: top + cell * 3 + 40, centers: centers,
    button: { x: x0 + cell * 1.5 - bw / 2, y: top + cell * 3 + 100, w: bw, h: 120 } };
}
export function holeAt(b, p) {                                  // 每个洞的点按范围是整格，远大于 88×88
  return b.centers.findIndex(function (c) { return Math.abs(p.x - c.x) < b.cell / 2 && Math.abs(p.y - c.y) < b.cell / 2; });
}
export function inside(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }

// ---------- 画法 ----------
export function text(ctx, font, str, x, y, size, color) {
  ctx.fillStyle = color || '#fff';
  ctx.font = size + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export function drawButton(ctx, font, label, r, pressed) {
  const pad = pressed ? 3 : 0;
  ctx.fillStyle = '#fe2c55'; roundRect(ctx, r.x + pad, r.y + pad, r.w - pad * 2, r.h - pad * 2, (r.h - pad * 2) / 2); ctx.fill();
  text(ctx, font, label, r.x + r.w / 2, r.y + r.h / 2, 44, '#fff');
}
export function drawBackground(ctx, canvas, color) {          // 背景铺满全屏
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}
function drawHole(ctx, c, r, h) {
  ctx.fillStyle = '#123021';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + r * 0.6, r, r * 0.36, 0, 0, Math.PI * 2); ctx.fill();
  if (h.up <= 0 && h.hit <= 0) return;
  // 地鼠：半圆的头加身子；被打中时变红、眼睛变成两道
  ctx.fillStyle = h.hit > 0 ? '#e0614d' : '#9c6b43';
  ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.72, Math.PI, 0); ctx.lineTo(c.x + r * 0.72, c.y + r * 0.6); ctx.lineTo(c.x - r * 0.72, c.y + r * 0.6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1b1b1b';
  if (h.hit > 0) { ctx.fillRect(c.x - r * 0.38, c.y - r * 0.2, r * 0.22, r * 0.06); ctx.fillRect(c.x + r * 0.16, c.y - r * 0.2, r * 0.22, r * 0.06); }
  else { ctx.beginPath(); ctx.arc(c.x - r * 0.26, c.y - r * 0.18, r * 0.08, 0, Math.PI * 2); ctx.arc(c.x + r * 0.26, c.y - r * 0.18, r * 0.08, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#f2a7a0';
  ctx.beginPath(); ctx.arc(c.x, c.y + r * 0.02, r * 0.1, 0, Math.PI * 2); ctx.fill();
}
// 抬头（得分、剩余时间、最高分）和九个洞；底下的提示和按钮由各个场景自己画
export function drawBoard(ctx, font, b, best) {
  text(ctx, font, '得分 ' + game.score, b.cx, b.top - 110, 56, '#fff');
  text(ctx, font, '还剩 ' + Math.ceil(game.left) + ' 秒　最高 ' + best, b.cx, b.top - 40, 32, 'rgba(255,255,255,.75)');
  game.holes.forEach(function (h, i) { drawHole(ctx, b.centers[i], b.cell * 0.36, h); });
}
```

`scenes/feed.js`（Feed 场景，只用点按）：

```js
import { game, start, tick, whack, board, holeAt, inside, text, drawButton, drawBackground, drawBoard } from '../mole.js';

const TAP_SLOP = 22;
const TAP_TIME = 750;

export function createScene() {
  let app = null;
  let press = null;    // 仅用于待机/结算态按钮：{ id, x, y, time, btn }
  let pressBtn = false;

  return {
    mount(hostApp) { app = hostApp; press = null; pressBtn = false; },
    unmount() { app = null; press = null; pressBtn = false; }, // 切走时清掉进行中的触点
    onLayout() { press = null; pressBtn = false; },
    update(dt) { tick(dt, app.store); },

    onPointer(type, p, e) {
      if (!app || !app.box) return;
      const b = board(app.box);
      if (type === 'pointerdown') {
        if (game.state === 'play') {
          if (whack(holeAt(b, p))) { app.vibrate(); app.invalidate(); }
          return;
        }
        if (!press || e.timeStamp - press.time > TAP_TIME) {
          const hitBtn = inside(p, b.button);
          press = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, btn: hitBtn };
          pressBtn = hitBtn;
          if (pressBtn) app.invalidate();
        }
        return;
      }
      if (!press || e.pointerId !== press.id) return;
      const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP;
      if (type === 'pointerup' && !moved && e.timeStamp - press.time <= TAP_TIME && game.state !== 'play' && (press.btn || inside(p, b.button))) {
        start();
        app.invalidate();
      }
      if (type === 'pointerup' || type === 'pointercancel' || moved) {
        const hadBtn = pressBtn;
        press = null;
        pressBtn = false;
        if (hadBtn) app.invalidate();
      }
    },

    render(ctx) {
      if (!app) return;
      drawBackground(ctx, app.canvas, '#2d6a45');
      if (!app.box) return;
      const b = board(app.box);
      app.applyDesignTransform(ctx);
      drawBoard(ctx, app.font, b, app.store.best);
      if (game.state === 'ready') {
        text(ctx, app.font, '点冒出来的地鼠，30 秒一局', b.cx, b.below, 32, 'rgba(255,255,255,.85)');
        drawButton(ctx, app.font, '开始', b.button, pressBtn);
      } else if (game.state === 'over') {
        text(ctx, app.font, game.newBest && game.score === app.store.best ? '新纪录！这局 ' + game.score + ' 分' : '时间到，这局 ' + game.score + ' 分', b.cx, b.below, 36, '#fff');
        drawButton(ctx, app.font, '再来一局', b.button, pressBtn);
      }
    },
  };
}
```

`scenes/detail.js`（详情页场景，切到详情页才挂载）：

```js
// 详情页场景：宿主切到详情页才挂载。从 Feed 进来接着这一局（game 是共享的）；从详情页冷启动从「开始」玩起。
// 详情页无 Feed 纵向翻页容器，按钮与敲击均可直接在 pointerdown 立即触发（~22ms）；动态拖尾数组加硬上限且原地回收。
import { game, start, tick, whack, board, holeAt, inside, text, drawButton, drawBackground, drawBoard } from '../mole.js';

const MAX_TRAIL = 24;

export function createScene() {
  let app = null;
  let dragId = null;   // 正在划的手指
  let trail = [];      // 锤子划过的痕迹（硬上限防长时增长）

  function inBox(p) {
    const box = app.box;
    return p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;
  }
  function hammer(p) {
    if (trail.length >= MAX_TRAIL) trail.shift();
    trail.push({ x: p.x, y: p.y, t: 0 });
    if (whack(holeAt(board(app.box), p))) app.vibrate();
  }

  return {
    mount(hostApp) { app = hostApp; dragId = null; trail = []; },
    unmount() { app = null; dragId = null; trail = []; },  // 切回 Feed 时清掉划了一半的触点与数组
    onLayout() { dragId = null; },
    update(dt) {
      tick(dt, app.store);
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].t += dt;
        if (trail[i].t >= 0.25) trail.splice(i, 1);
      }
    },

    onPointer(type, p, e) {
      if (!app || !app.box) return;
      if (type === 'pointerdown') {
        if (game.state !== 'play' && inside(p, board(app.box).button)) { start(); app.invalidate(); return; }
        if (inBox(p)) { dragId = e.pointerId; hammer(p); app.invalidate(); } // 新按下直接接管，防止旧触点丢 cancel/up 锁死
        return;
      }
      if (e.pointerId !== dragId) return;
      if (type === 'pointermove') { hammer(p); app.invalidate(); }
      else dragId = null;                                   // pointerup、pointercancel
    },

    render(ctx) {
      if (!app) return;
      drawBackground(ctx, app.canvas, '#1f4d33');           // 同一套配色，深一点表示进了详情页
      if (!app.box) return;
      const b = board(app.box);
      app.applyDesignTransform(ctx);
      drawBoard(ctx, app.font, b, app.store.best);
      trail.forEach(function (d) {
        ctx.fillStyle = 'rgba(255, 220, 120, ' + (1 - d.t / 0.25).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(d.x, d.y, 18, 0, Math.PI * 2); ctx.fill();
      });
      if (game.state === 'play') {
        text(ctx, app.font, '按住划过去，一路敲', b.cx, b.below, 32, 'rgba(255,255,255,.7)');
      } else if (game.state === 'ready') {
        text(ctx, app.font, '点地鼠，或按住锤子划过去连敲', b.cx, b.below, 32, 'rgba(255,255,255,.85)');
        drawButton(ctx, app.font, '开始', b.button);
      } else {
        text(ctx, app.font, game.newBest && game.score === app.store.best ? '新纪录！这局 ' + game.score + ' 分' : '时间到，这局 ' + game.score + ' 分', b.cx, b.below, 36, '#fff');
        drawButton(ctx, app.font, '再来一局', b.button);
      }
    },
  };
}
```

这个例子里有一局互动内容需要的全部环节：开始、点按、每帧更新、得分反馈、难度递增、结束、存档、再来一局，以及互动内容要的两个场景文件、首屏、留边和前后台（后三样在参考模板的 `main.js` 里）。做别的玩法时保留这个结构：规则和进度放共享模块，Feed 和详情页各一个场景文件，换掉 `tick` 里的规则和各场景 `render` 里的画法。

## 做大一点的互动内容

- **性能**：查看[性能数据](performance-data.md)，结合实际作品和可用观测独立判断；保留功能、画面和容器约束。
- **规则和画面分开**：规则写成不碰画布的对象，`draw` 只负责把状态画出来。
- **Feed 和详情页**：按[容器规范](container.md)分开场景，切页时保留共享进度；如使用分包，核对声明和资源路径。
- **每加一块就运行 `check` 和[无头自检](preview-selftest.md)**：转换不了的问题、主包体积和兼容提醒当场报出来；一版做完再 `upload`，让平台过一遍包校验。
