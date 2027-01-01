# Canvas 2D 单点 Badcase 问题库

本文件沉淀 Canvas 2D 作品在**抖音真机（iOS 高性能+ / Krypton、Android 宿主）**与**无头自检**中实测踩过的单点 badcase 与标准解法。排查前先记录产物 SHA-256、CLI／SDK／Web 策略或真机版本、Feed／详情入口和最小复现。目标环境能力范围见[兼容矩阵](canvas2d-compat.md)。

## 速查索引

| 编号 | 症状 / 现象 | 适用范围 | 一句话根因与解法 | 详情 |
|---|---|---|---|---|
| C2D-01 | 本机浏览器画面正常，Web 模拟器裁剪或点击失败 | 使用 `clip` / `isPointInPath` / `isPointInStroke` | Web 策略过滤三者；改用 `drawImage` 源矩形、普通离屏遮罩与几何命中 | [C2D-01](#c2d-01) |
| C2D-02 | Web 渐变正常，安卓只显示底色 | 使用 `createConicGradient` | 安卓原生 2D 不支持锥形渐变；烘焙为贴图或等效分段绘制 | [C2D-02](#c2d-02) |
| C2D-03 | 模拟器正常，iOS 首屏黑屏且堆栈出现 `syncToNative` | 大尺寸离屏 `putImageData` | iOS Krypton 单次 `putImageData` 有 1 MiB 上限且不能复用同一原生 `ImageData`；用新版 CLI 重新 `check`/`pack`（`h5-adapter` 已独立条带分片） | [C2D-03](#c2d-03) |
| C2D-04 | 模拟器正常，双端真机初始化失败或底色发黑 | `TextDecoder('ascii')` 或空格分隔 `rgb(r g b)` | 旧版适配层仅支持 UTF-8 且原生 2D 不认空格色值；升级 CLI（新版 `h5-adapter` 已兼容 ASCII/Latin-1 与空格 `rgb()` 归一化），源码仍建议用标准逗号语法 | [C2D-04](#c2d-04) |
| C2D-05 | 模拟器只显示圆形视野，双端真机露出圈外地图 | `destination-in` + 较小偏移遮罩 | 双端原生 2D 只在 `drawImage` 目标矩形内合成；改用与目标画布等大的透明离屏遮罩以 `(0, 0)` 1:1 合成 | [C2D-05](#c2d-05) |
| C2D-06 | 模拟器宝石有实心渐变，双端真机主要显示描边 | 半透明 `fillRect` 后接 `CanvasGradient` | 双端原生 2D 渐变沿用前次纯色填充透明度；将渐变预绘到独立透明离屏画布再 `drawImage` 贴回 | [C2D-06](#c2d-06) |
| C2D-07 | 拖动时停顿跳跃或留下残影 | 详情页高频拖动每帧全屏重绘 | 缓存静态层（`dy.platform.createLayerCache` 或模板 `layer-cache.js`），拖动按脏矩形局部恢复 | [C2D-07](#c2d-07) |
| C2D-08 | 音频调用成功，连续重播反馈不稳定 | 运行时振荡器 / PCM 合成音频 | 离线渲染为包内 44.1 kHz MP3，运行时仅播放预制音频文件 | [C2D-08](#c2d-08) |
| C2D-09 | 切页缩放异常、留黑边或热区偏移 | Feed ↔ 详情切换或 DPR 变化 | 缓存键同时包含宽、高、DPR 和安全区；先取上屏画布再建离屏画布；统一用 `clientX/Y` + `getBoundingClientRect()`（禁读 `event.canvasX/Y`） | [C2D-09](#c2d-09) |
| C2D-10 | 详情点开始仍显示菜单，或返回 Feed 点击有反馈但玩法停住 | 切页或前后台恢复后动画循环未重启 | `hide` 取消帧并清句柄，`show`/切页/点开始统一按「无排队帧即重调度」恢复循环（或用 `dy.platform.createThrottledLoop`） | [C2D-10](#c2d-10) |
| C2D-11 | 同一菜单在 iOS 可读，Android 字号明显偏小 | `ctx.font` 拼接包内注册字体 | 含回退项的字体串被二次加引号导致解析失败；只对单一注册名引用一次（新版 `h5-adapter` 也已加双引号兜底） | [C2D-11](#c2d-11) |
| C2D-12 | 方法正常调用、画面刷新，角色却几乎不动 | 移植后 `update(dt)` 参数单位/含义漂移 | 核对原版入参是绝对时间戳还是帧间隔 `dt`（秒 vs 毫秒），调用方与实现保持一致 | [C2D-12](#c2d-12) |
| C2D-13 | 云存档读不到或重启后最高分始终归零 | 接入 `dy.loadArchive()` | `loadArchive()` 返回 `{ ok, exist, archive }` 包裹对象而非裸字符串；须判 `res?.ok && res.exist` 再 `JSON.parse(res.archive)` | [C2D-13](#c2d-13) |
| C2D-14 | 按钮点一次触发两次（连切两关、连续重开） | 同时监听 `pointerdown` 与 `click` | 触摸抬起补发合成 `click` 击穿去重；仅用单一路径或在 `pointerdown`/`pointerup`/`pointercancel` 入口统一刷新时间戳防抖 | [C2D-14](#c2d-14) |
| C2D-15 | 真机贴图加载失败、字体方块或超大离屏画布 OOM | `.webp` / `.woff2` / 单边 `> 4096` 离屏画布 | 平台 `.pkg` 剔除 `.webp`、不支持 `.woff2`；转 `.png`/`.jpg` 与 `.ttf`，离屏画布单边严控 `≤ 2048` | [C2D-15](#c2d-15) |
| C2D-16 | 真机人物只剩剪影、背景变成纯色或叠加效果异常 | Canvas 2D 的 15 种高级混合模式 | 检出后阻断打包，按画面效果选择兼容画法并重新校验 | [C2D-16](#c2d-16) |
| C2D-17 | 绘制时反复创建离屏画布，可能导致卡顿 | 同一场景、同一位置连续 30 帧新建离屏 Canvas | 将画布移到循环外，清空后复用 | [C2D-17](#c2d-17) |

---

## <a id="c2d-01"></a>C2D-01：裁剪与命中被过滤

**现象与根因。** 安卓详情页样例运行了 `clip` 和路径命中，Web 策略对 `clip`、`isPointInPath`、`isPointInStroke` 有过滤。依赖这些调用的延迟 UI 可能在启动后一段时间才暴露问题。

**修法与复测。** 裁图使用 `drawImage` 源矩形，复杂遮罩使用普通离屏画布。根据绘制用的图形数据计算命中。实际触发延迟 UI，检查遮罩内外、描边边界以及两个 DPR 的交互反馈。复查 CLI `check --json`（`canvas2d.unsupported-member`）与 Web 兼容报告。

## <a id="c2d-02"></a>C2D-02：锥形渐变丢失

**现象与根因。** 安卓 H5 样例调用 `createConicGradient` 时显示底色。指定 Web 合同登记了这个方法，模拟器画面可能正常；CLI 容器探针与静态检查会以 `canvas2d.android-unavailable` 告警。

**修法与复测。** 固定渐变烘焙为贴图。角度变化用同一张贴图旋转。进入实际状态后比较关键颜色、边缘和动画周期。

## <a id="c2d-03"></a>C2D-03：像素条带重复提交越界

**现象与根因。** iOS 高性能+（Krypton）在首帧写入离屏画布时，原生 `putImageData` 在 `syncToNative` 抛出 `RangeError`。Incursio 的地面阴影为 1536 × 896。旧 H5 适配层虽已按每条 ≤ 256 KiB 提交，连续提交同一个原生 `ImageData` 在第二条仍会失败，导致 Feed 和详情黑屏。

**修法与复测。** 使用包含此修复的新版 CLI 重新执行 `check` 和 `pack`。`h5-adapter` 按原尺寸和像素生成条带，每条创建独立的 `ImageData`。用重打的同一份 ZIP 在 iOS 验证 Feed 首帧和详情启动，并检查阴影与地面是否完整。

## <a id="c2d-04"></a>C2D-04：赛道初始化与颜色故障

**现象与根因。** Gravity Defied Web 的初始化在 iOS 和 Android 都因 `TextDecoder("ascii")` 落到旧版仅支持 UTF-8 的兼容层而中断。通过初始化后，真机对 Canvas 使用的空格分隔 `rgb(r g b)` 解析有差异，白色背景和绿色赛道显示异常。

**修法与复测。** **工具已回流**：新版 CLI 的 `h5-adapter` 已内置 `TextDecoder` 对 `ascii`/`latin1`/`windows-1252` 的解码支持以及 `fillStyle`/`strokeStyle`/`shadowColor` 的空格分隔 `rgb()/rgba()` 归一化。业务源码仍建议显式使用逗号分隔的 RGB/RGBA 或十六进制，并在 Feed 和详情核对初始化、背景色、赛道线条和操作控件。

## <a id="c2d-05"></a>C2D-05：圆形遮罩越界

**现象与根因。** HappyNewYearAnn 详情先画整地图，再以 `destination-in` 和 `drawImage` 提交较小的圆形遮罩。双端原生 Canvas 只对这次图片绘制覆盖的矩形执行合成，矩形外保留原地图像素。Chromium 会清掉这些像素。CLI 静态检查与 `container-probe` 会以 `canvas2d.review-destination-in-bounds` / `container.canvas2d-destination-in-bounds` 预警。

**修法与复测。** 将小遮罩画入与目标画布等大的透明离屏画布，再以 1:1 尺寸 `(0, 0)` 合成。视野移动时先清空缓存遮罩再重画。比对圈内、遮罩矩形内的透明角和遮罩矩形外三个区域，验证移动后没有残影。

## <a id="c2d-06"></a>C2D-06：渐变继承前次填充的透明度

**现象与根因。** Columns 先用 `rgba(0,0,0,0.18)` 填棋盘，再用不透明的 `CanvasGradient` 填宝石。Android 和 iOS 的渐变绘制沿用上一次实际填充的颜色透明度，即使 `globalAlpha` 读数为 1。Chromium 画出完整填色。CLI 静态检查与 `container-probe` 会以 `canvas2d.review-gradient-fill-opacity` / `container.canvas2d-gradient-alpha-bleed` 预警。

**修法与复测。** 把宝石渐变预绘到独立的透明离屏画布，再用 `drawImage` 贴到棋盘。复用按配色生成的贴图。用相同棋盘底色和宝石颜色核对宝石中心、描边和棋盘空格，覆盖当前块、已落块及 NEXT 预览。

## <a id="c2d-07"></a>C2D-07：拖动整页重绘

**现象与根因。** 光栅实验室在安卓详情页拖动探针时观察到画面断续。已定位到每次出帧重画渐变、网格和固定 UI 的开销。

**修法与复测。** 将静态层缓存到离屏画布（可直接用 `dy.platform.createLayerCache` 或模板 `layer-cache.js`），按帧合并移动，抬手处理最终触点。恢复前后位置的并集并留出描边或阴影范围。检查残影、取消与相邻热区。[拖动配方](canvas2d-recipes.md#拖动局部重绘与离屏缓存)

## <a id="c2d-08"></a>C2D-08：运行时合成音频

**现象与根因。** 安卓详情页的静音样例连续重播时，后几轮未复现首轮早段波形。

**修法与复测。** 将合成结果离线生成包内 44.1 kHz MP3 音轨，为必要的力度或速度状态生成变体，消除 `common.runtime-audio` 阻断。核查触发、播放进度、循环、重播和切页恢复。

## <a id="c2d-09"></a>C2D-09：画布与热区尺寸不同步

**排查路径。** Feed 与详情切换时可能只有高度或 DPR 变化。检查缓存键是否包含宽、高、DPR 和安全区，排查是否误读了非契约字段 `event.canvasX/Y` 或 `clientX/Y` 漏减 `canvas.getBoundingClientRect()` 偏移。

**修法与复测。** 在同一次重新布局更新 Canvas 位图、命中变换和离屏缓存，先取得上屏画布再创建离屏画布。统一使用模板 `pointer-coordinates.js` 换算坐标。用 DPR 1、2 验证 Feed 往返，另验详情直达。

## <a id="c2d-10"></a>C2D-10：切页后动画循环未恢复

**真机现象。** 《投篮上分》旧版在 iPhone 14 点 Play 后已从 `menu` 进入 `playing`，画面仍显示菜单；返回 Feed 点按后，球已出手但坐标在两个采样时刻相同。

**排查与预防。** 旧版代码在 hide 时取消帧和清空句柄，恢复时按「循环逻辑能否运行」判断是否启动，漏掉了「能运行但已没有排队帧」的情况。在 `dy.onLifecycleChange` 中 `hide` 取消帧并置 `frameId = null`，`show`、切页和点击开始均在 `frameId === null` 时主动调度新帧（或直接使用 `dy.platform.createThrottledLoop(..., { scope: 'global' })`）。

## <a id="c2d-11"></a>C2D-11：同一字体在双端显示不一致

**真机现象。** 《投篮上分》旧版同一详情菜单的标题、BEST 和 Play 在 Android 上明显小于 iOS。游戏把已经含回退项的字体字符串再次当成单个字族加引号，导致 `ctx.font` 使用了错误的字族名。

**排查与预防。** 拿到 `dy.loadFont` / `FontFace` 实际注册的单一字体名后只引用一次再拼回退族；新版 `h5-adapter` 已对误套双重引号的 `ctx.font` 增加兜底清理。以同一包版本、场景状态和可比显示尺寸比较双端可见大小与裁切。

## <a id="c2d-12"></a>C2D-12：方法入参和实现与原逻辑的一致性

**现象与根因。** 《马力欧制造》转换版画面持续刷新、触控到达画布，角色却几乎不动。原版引擎对相邻帧时间戳作差，转换版 `main.js` 传入的已是帧间隔 `dt`，`engine.js` 又减去上一帧间隔导致物理时间几乎不推进。

**修法与复测。** 对照原版调用点和方法实现，核对入参含义与单位（秒 / 毫秒 / 绝对时间戳 / 相对步长），并用同输入连续采样两帧验证角色位移与计时推进。

## <a id="c2d-13"></a>C2D-13：`dy.loadArchive()` 直接 `JSON.parse(res)` 导致云存档静默失效

**现象与根因。** `dy.loadArchive()` 返回的是结构化对象 `{ ok, code, exist, archive, updateTime, logid }` 而非裸 JSON 字符串（详见 [Three.js BC-02](../threejs/threejs-badcases.md#bc-02)）。直接 `JSON.parse(await dy.loadArchive())` 抛出异常并被外层 `catch` 吞掉，导致存档永远归零。

**修法与复测。** 先校验 `res && res.ok && res.exist && typeof res.archive === 'string'` 再 `JSON.parse(res.archive)`，可参考官方模板 `cloud-progress.js`。

## <a id="c2d-14"></a>C2D-14：按钮 `pointerdown` + 合成 `click` 双触发

**现象与根因。** 移动端触摸抬起后适配层在满足轻点条件时会补发合成 `click`（详见 [Three.js BC-09](../threejs/threejs-badcases.md#bc-09)），同时监听 `pointerdown`/`pointerup` 与 `click` 会导致点一次重开/切关连续执行两次。

**修法与复测。** Canvas 2D 优先统一只消费 `pointerdown`/`pointermove`/`pointerup`/`pointercancel` 单一事件链；若因兼容原逻辑同时保留 `click`，必须在 `pointerdown`/`pointerup`/`pointercancel` 入口无条件刷新 `lastPointerTapAt` 并对 350ms 内的合成 `click` 去重。

## <a id="c2d-15"></a>C2D-15：`.webp` / `.woff2` 素材或超大离屏画布导致真机失效或 OOM

**现象与根因。** 平台编译 `.pkg` 会静默剔除 `.webp`，原生宿主不支持 `.woff2` 字体；此外单边超过 4096px 的离屏 2D 画布或图片在移动真机极易分配失败或触发 OOM。CLI `check` 会以 `common.webp-asset`、`perf.canvas2d-large-offscreen`、`perf.canvas2d-oversized-image` 与 `container.canvas2d-oversized-canvas` 预警。

**修法与复测。** 打包前将 `.webp` 转为 `.png`/`.jpg`、字体统一用 `.ttf` 子集；离屏画布与大图单边控制在 `≤ 2048px` 并复用离屏实例。

## <a id="c2d-16"></a>C2D-16 高级混合失效，人物变成剪影或背景变成纯色

**现象与原因。** 同一画面在浏览器里正常，在部分真机上却只剩剪影或纯色。真机不支持某种混合模式时，会按默认的 `source-over` 绘制，代码仍能运行。例如 `multiply` 失效后，不透明填充会盖住背景细节。用于人物压暗时，后续的 `destination-in` 只能保留人物轮廓。

**拦截范围。** 移动端互动内容直接使用以下 15 种 `globalCompositeOperation` 模式绘制时，`check` 报错 `canvas2d.unsupported-advanced-blend-mode`，`pack` 不生成 ZIP。即使浏览器显示正常，也需改用兼容画法后重新校验。

- `multiply`、`screen`、`overlay`、`darken`、`lighten`
- `color-dodge`、`color-burn`、`hard-light`、`soft-light`、`difference`、`exclusion`
- `hue`、`saturation`、`color`、`luminosity`

| 需要保留的效果 | 推荐画法 |
|---|---|
| 人物压暗，边缘保持透明 | 把人物单独画到透明离屏画布，用 `source-atop` 叠加半透明黑色。要保留 72% 亮度，就叠加 28% 不透明度的黑色。 |
| 背景调色，保留原图细节 | 替代 `multiply` 时，在离屏画布上按原调色值分别缩放 RGB 三个通道，保留透明度。缓存结果，避免每帧读写像素。 |
| `screen` 提亮 | 深色底的单层标题可试用 `lighter`。多层光晕直接替换易过曝，可分层调低 `globalAlpha` 或预制贴图，同帧核对高光和色偏。 |
| 其他叠加效果 | 静态效果可用预制贴图。已使用 WebGL 的项目可用着色器实现复杂混合。 |

**真机验证。** 对照浏览器的同一场景，检查人物说话和旁白切换时的亮度、透明边缘，以及切换场景后的背景细节。用 `save()` 和 `restore()` 隔离测试绘制，用 `getImageData` 对比不透明和半透明样本。例如两层不透明的 `#808080` 经 `multiply` 应接近 `#404040`，回退后仍为 `#808080`。

## <a id="c2d-17"></a>C2D-17 离屏 Canvas 持续分配

- **仅告警。** 静态扫描提示循环体或重复回调中直接创建画布（`perf.offscreen-canvas-loop-allocation`）。运行时提示短时重复创建或多个画布尺寸归零（`container.offscreen-canvas-churn`）、单帧批量创建（`container.offscreen-canvas-allocation-burst`）。先确认是否为一次性缓存。无法定位调用位置时不升级为错误。
- **拦截。** 同一场景、同一调用位置连续 30 帧新建离屏画布时，`container.offscreen-canvas-sustained-allocation` 阻断 `check`、打包和本地无头自检。每帧只计一次，某帧未创建或切换场景后重新计数。门户预览记录 `error`，绘制和交互继续。
- **修复与复测。** 把 `dy.createCanvas()` 或 `document.createElement('canvas')` 移到绘制循环外，按尺寸或用途缓存，用 `clearRect` 清空后复用。重新运行 `check` 和无头自检，覆盖实际触发效果的场景。检查只覆盖采样期间执行的代码。
