# 抖音 PC 端互动内容适配规范

本规范属于 [douyin-interact-bridge-skill](../../SKILL.md) 的 PC 端分支，仅当用户明确要求制作、转换、校验、打包或上传抖音 PC 端互动内容（含双端作品中的 PC 部分）时读取。沿用主 Skill 的登录、授权和投稿确认流程；双端共用源码时将 PC 入口、适配层与输出目录独立维护。

> PC 容器运行在**标准桌面 Chrome 浏览器渲染环境**（完整支持 Canvas 2D、WebGL / WebGL2 及任意本地版本 Three.js，**不沿用移动端 Three.js r160 白名单、Canvas 2D 子集与 `common.runtime-audio` 限制**），但设计上**禁用真实 DOM 与自由文本输入（`input` 相关全部不支持）**，且 **PC 端暂时不支持 Godot**。运行时由 PC 容器直接注入全局 `dy`（`OffscreenCanvas` Worker 运行时契约见 [抖音 PC API 完整契约](api.md)），无需引入额外 SDK；**所有菜单、HUD、弹窗、按钮与游戏内 Loading 必须用 Canvas 实现**（存量带 DOM 界面须按 [DOM → Canvas 迁移](../dom-to-canvas.md) 改写到画布内）。
>
> 按需查阅：[抖音 PC API 完整契约](api.md) · [PC 渲染零黑屏与报错排障库](badcases.md)。若用户要求在 PC 端新建、转换、打包或预览 Godot 工程/导出包，**直接明确告知用户 PC 端暂时不支持 Godot**，建议改用 Canvas 2D、Three.js 等标准 Web/H5 或原生小游戏工程。

## PC 专用 CLI 命令

PC 端统一调用专用命令 `pack-pc`、`preview-pc`、`upload-pc`（不调用移动端 `template`/`check`/`pack`/`upload`）：

| 命令 | 用途 |
| --- | --- |
| `douyin-interact-bridge-cli pack-pc <目录或ZIP> --out ./dist/game-pc.zip --json` | 校验、转换并打成门户预览与上传共用的 PC 单份 ZIP（校验不通过退出码 5 且不写 ZIP；PC 端暂时不支持 Godot） |
| `douyin-interact-bridge-cli preview-pc <ZIP或目录> [--scene detail] [--no-open]` | 本地 PC 模拟器预览或带 `--selftest-browser` 自检出画与切页（无需上传或 AppID） |
| `douyin-interact-bridge-cli upload-pc [目录] --pc-package <PC ZIP> --title "<标题>" --pc-cover <横图> --json` | 仅上传 PC 作品（自动等比居中补黑生成 900×1600 竖版作品封面） |
| `douyin-interact-bridge-cli upload-pc [目录] --mobile-package <移动ZIP> --pc-package <PC ZIP> --title "<标题>" --cover <竖图> --pc-cover <横图> --json` | 双端上传到同一作品，分别绑定移动端竖版封面与 PC 横版封面 |

- 一次性命令加 `--json`，读取 `ok`/`errors`/`warnings`/`next`；授权与作品管理共用主 CLI 通用命令（`auth status --require-access`、`login`、`auth wait`、`status`、`open`、`publish`）。

## 新建与存量转换

- **从零新建**：先确认简短玩法方案（目标、键鼠映射、1280×720 横屏参考、重开与存档；默认 Canvas 2D / Three.js；**PC 端暂时不支持 Godot**）。界面、菜单、HUD 与 Loading 全部在 Canvas 内绘制（禁止 HTML/CSS DOM UI 与任何 `<input>` 文本输入）；直接面向 `dy` 的原生工程提供 `game.js`、`game.json`（`{"displayMode":"pc","deviceOrientation":"landscape"}`）与 `project.config.json`。
- **存量转换同意（非标准工程首次 `pack-pc` 或改写源码前，原样询问并等待回复，同一项目仅问一次）**：

  > 发布到抖音PC端之前，需要使用**抖音小站CLI**转换为符合抖音的格式。
  > 否则可能导致**无法发布到抖音、或发布解析失败**。
  > 请问是否要进行转换？

- **最小必要适配与高保真**：保留未提交改动并在独立副本适配；1:1 保留原作 3D/2D 场景、Shader、后处理、标题页/开局流程、键鼠手感与完整音频，严禁预防性降质或擅自改开局/数值；存量带 HTML/CSS 界面的 H5 须按原作样式将 DOM 迁入 Canvas（见 [DOM → Canvas 迁移](../dom-to-canvas.md)），并移除任何文本输入框改为画布内预设按钮/选项；记录原作版本与基线并区分原作问题与适配回归。旧 GameWeb 运行包（含 `app-config.json`）直接传给 `pack-pc` 自动还原重打。
- **严禁静默吞错与清屏伪就绪**：启动、Shader 编译和资源加载异常必须显式报错；同步初始化调用 `const ready = dy.deferFeedReady()`，完整首帧（或主包内游戏 Loading 首帧）绘制完成且可响应操作后再调用一次 `ready()`（模式切换或缩放不重复上报）。

## 禁用真实 DOM、DOM → Canvas 实现与禁用文本输入（`input`）

1. **容器只渲染画布，禁用真实 DOM**：PC 运行时不挂载也不渲染 HTML/CSS 节点（H5 转换走虚拟画布环境 + `dy` 键鼠桥接）。
   - **原生 `game.js` 工程**：严禁调用 `document.createElement`、`document.body`、`document.querySelector`、`getElementById`、`innerHTML`、`insertAdjacentHTML`、`DOMParser`、`ShadowRoot` 等真实 DOM API（`pack-pc` 以 `pc.dom-forbidden` 直接阻断）；统一经 `dy.createCanvas()` 分配画布，键鼠输入统一经 `dy.onKeyDown/Up`、`dy.onMouseDown/Move/Up`、`dy.onWheel` 接入。
   - **H5 工程（`index.html` → `pack-pc`）**：`pack-pc --json` 会检查 `h5.dom-text`、`h5.dom-content`、`h5.dom-control`、`h5.dom-size`、`h5.jquery-dom`、`h5.canvases`。这些是提醒，不阻断打包，但**不能只转告用户就交付**：由你按 [DOM → Canvas 迁移](../dom-to-canvas.md) 把菜单、HUD、文字、按钮、弹窗用 Canvas 画出相同内容（文案、位置、样式照原版），用绘制矩形做命中测试并调用原有操作，再重新运行 `pack-pc`；只有第三方库内部、或原版本来就不显示的内容可以保留，并向用户说明原因。布局改按 `window.innerWidth/innerHeight`、画布尺寸和安全区计算，禁止读取 DOM 节点布局尺寸。
   - **DOM → Canvas 严禁透出原始 HTML 标签与超屏截断**：原版写入 `innerHTML` 的动态文案（击杀播报、阵亡提示、公告、对话、道具描述等）迁入 Canvas 后，**严禁**将 `<span class="...">`、`<span style="color:...">`、`<b>`、`<br>`、`&nbsp;`、`&gt;` 等原始 HTML 标记直接交给 `ctx.fillText()`；须改为结构化纯文本/着色分段渲染（或先解析标签色段/去标签并解码 HTML 实体），并按容器/视口安全宽度用 `ctx.measureText` 做自动换行或 `maxWidth` 等比缩字，避免文字溢出屏幕左右边界；同步完整绘制小地图/雷达/血条等原版 HUD 内容，不得留空壳黑框。
2. **主画布独占与 3D HUD 叠层（故障隔离）**：
   - 第 1 次 `dy.createCanvas()` 为唯一上屏主画布（`OffscreenCanvas`），后续调用返回离屏辅助画布；同一画布不可混用 WebGL 与 `'2d'`，严禁将主画布降级为 `new OffscreenCanvas(1, 1)`。
   - 2D 游戏直接在主画布绘制菜单、HUD 与 Loading；3D / Three.js 工程必须最先为 `WebGLRenderer` 创建第 1 块主画布，再用第 2 块起离屏 2D 画布 + `THREE.CanvasTexture` 叠加 HUD/菜单/Loading（尺寸变化或未初始化时按 `PC-BC-03`/`PC-BC-04` 判空重建并 `dispose()` 旧纹理），并将 HUD 绘制与叠层包在 `try/catch` 隔离边界内确保异常不拖垮主循环。
3. **全面禁用文本输入（`input` 相关全部不支持）**：
   - 禁止 `<input>`、`<textarea>`、`<select>`、`<datalist>`、`contenteditable`、`createElement('input'|'textarea'|'select')`、`HTMLInputElement` / `HTMLTextAreaElement` / `HTMLSelectElement` / `InputEvent` / `CompositionEvent`、`prompt()`、`dy.showKeyboard` / `hideKeyboard` / `updateKeyboard` / `onKeyboardInput` / `onKeyboardConfirm` / `onKeyboardComplete`。
   - `pack-pc` 会以 `pc.input-unsupported`、`api.member`、`api.global` 直接阻断，运行期 `dy.showKeyboard*` 返回错误码 `10301`。原作若含昵称/种子/指令等输入框，须改为画布内预设按钮、随机生成或选项切换。

## 生命周期、键鼠输入、指针锁与音频

PC 单实例运行同一局游戏，窗口缩放与沉浸切换不重建实例、不重置进度。

| 宿主状态 | 游戏响应 |
| --- | --- |
| 可见（`visible !== false && type !== "hide" && scene !== "feed"`） | 保持可交互（首击画布会透传并异步切入沉浸态），**不要把输入锁死在 `scene === "detail"`** |
| 非沉浸态（`scene === "feed"`） | 展示画面，不拦截宿主切页手势，清理按压态 |
| 离开 `"detail"`、隐藏（`visible === false`/`type === "hide"`）或失焦 | 立即统一清理按压/拖拽/指针锁；隐藏时暂停渲染与音频，恢复可见后重启 `rAF` 并续播 |

- **输入与松键清理**：原生工程左键拖拽同时合成为单指 `dy.onTouchStart/Move/End`（不误触发 `onTouchCancel`），同一操作只接鼠标或只接触摸，两边都接会触发两遍；H5 工程点鼠标与桌面 Chrome 一致，只派发指针和鼠标事件，画布只监听了触摸的游戏才把左键补成单指触摸；右键 H5 拦 `contextmenu.preventDefault()` + `button === 2`，原生用 `dy.onMouseDown/Up`；原生画布无真实 DOM，禁止直接读写 `canvas.style.cursor` / `el.style.opacity`；隐藏/失焦/退指针锁走同一清理函数，按 `key`/`code`/`button` 幂等释放（即使 `Up` 缺 `x/y`），清理输入**绝不中断 BGM**。
- **指针锁、FPS 光标显隐、开始按钮与 `Escape`**：
  - **FPS / 第一人称鼠标光标必须随状态显隐**：宿主通过 `dy.requestPointerLock()` / `dy.exitPointerLock()` / `dy.isPointerLocked()` 控制指针锁定与系统光标隐藏。凡 FPS / 第一人称视角游戏，**严禁**将 `requestLock()` 写成空实现导致光标悬在画面上不消失；点击画布内“开始 / CLICK TO ENTER / 继续对局”按钮时，**须在 `onMouseDown` 命中后立即关闭遮罩进入可玩态，并同步调用 `dy.requestPointerLock?.()` 锁定并隐藏系统光标**；进入对局后若 `!dy.isPointerLocked?.()`，玩家每次在画布内点击（开火/聚焦）时也应同步补调 `dy.requestPointerLock?.()`；打开暂停菜单、装备/商店页、结算页、返回主菜单或收到 `hide`/离沉浸事件时，**必须立即调用 `dy.exitPointerLock?.()` 释放锁定并恢复鼠标光标**。
  - **锁定后的视角与开火**：锁定后用 `movementX/Y` 累加转视角，只有 `onMouseDown` 才开火；锁定期间 `x/y` 停在锁定前的位置，画布按钮的命中判断要跳过，否则每次开火都会再点一次原来的按钮。宿主锁定时会另外发一组模拟鼠标，最新 `pack-pc` 已过滤；旧 ZIP 要从源码重新打包才有效（见 `PC-BC-18`）。
  - **非锁定兜底**：同步保留**鼠标拖拽转视角 + 左键点击开火兜底**，**严禁**将隐藏开始菜单、FPS 开火或开启交互强绑定到 `dy.isPointerLocked() === true`（否则指针锁在本地预览、未获焦首击或 Esc 冷却期被拒时按钮会完全点不动或开不了枪）。锁态判定通过 `Boolean(dy.isPointerLocked?.())`（H5 可同时读虚拟 `document.pointerLockElement === canvas`）；宿主捕获 `Escape` 退出沉浸并释放指针锁，勿将不可替代核心操作绑在 `Escape` 上。
- **音频连续性**：优先经 `dy.getAudioContext()` / `dy.createWebAudioContext()`（`GameAudioContext` 面向预渲染音频 `decodeAudioData` + `createBufferSource` + `createGain`，不含 `createOscillator` 等合成节点，使用实时合成前须先探测能力或使用预渲染音频）或 `dy.createInnerAudioContext()` 接入宿主音量与首次手势解锁，在 `mousedown`/`keydown` 同步回调中 `resume()`；窗口缩放、全屏与松键清理不得停止或重建 BGM。

## 视口、安全区与坐标换算

- **首帧铺满与尺寸更新**：从加载首帧铺满宿主视口；尺寸变更优先信任 `dy.onWindowResize` 的最新有效宽高（忽略最小化 `0×0`，不同步回退到旧 `getSystemInfoSync()` 值）；DPR 只乘一次用于渲染缓冲像素；窗口缩放/切后台/重开保留原 `renderer`、主画布与唯一 `rAF` 循环。
- **安全区与避让区**：启动调用 `dy.getSafeArea()` / `dy.getHostSafeArea?.()` 并订阅 `dy.onSafeAreaChange` / `dy.onHostSafeAreaChange`，画布内按钮与 HUD 须避开浏览态左上角搜索框（`top < 80px`，若宿主未上报可保守预留 96px 顶距）、沉浸态右上角「退出沉浸模式」与底部播放栏。遍历 `avoidAreas` 时过滤高度超过 `height * 0.5` 的侧栏/整屏浮层。
- **固定画幅 `W × H` 等比居中到 `(left, top, width, height)` 坐标换算**：
  `s = min(width / W, height / H)`，`ox = left + (width - W * s) / 2`，`oy = top + (height - H * s) / 2`，`logicalX = (displayX - ox) / s`，`logicalY = (displayY - oy) / s`；相对位移（`movementX/Y`）只按比例换算不减原点。

## 资源分包与主包内游戏 Loading

- **阈值与上限**：PC 最终 ZIP 上限 **200 MiB**；完整 ZIP 超过 **4 MiB** 时（恰好等于允许单包），**必须在根 `game.json` 声明平台分包**（`subPackages` 或 `subpackages` 之一，不可混用；每个分包目录须含**非空** `<root>/game.js`；业务自管分包用语义名如 `art-pack`/`stage2`，勿复用 CLI 保留名 `dy-pc-assets`）。不透明大图优先 `.jpg`，`pack-pc` 会自动把不透明 `.webp` 转 `.jpg`、透明 `.webp` 转 `.png`、`.hdr` 转 `.bin`、`.mjs/.cjs` 规范化为 `.js`。
- **游戏内 Loading 必须放在主包（严禁分出去）**：PC 嵌入态默认不展示宿主 Loading 弹窗；凡含首屏异步资源或分包加载，主包首帧须立即在画布内展示带进度条/百分比/失败重试的 Loading 界面（严禁纯色干等，3D 用第 2 块离屏 Canvas + `CanvasTexture` 叠层，绝不抢占第 1 块画布）并驱动 `dy.loadSubpackage`：
  ```js
  const task = dy.loadSubpackage({
    name,
    success() { loading.progress = 100; loading.active = false; onDone(); },
    fail() { loading.failed = true; loading.label = '资源加载失败，点击重试'; },
  });
  task?.onProgressUpdate?.(e => {
    const p = Number(e && e.progress) || 0;
    if (p > loading.progress) loading.progress = Math.min(99, p);
  });
  ```
- **用 `preview-pc` 冷启动时，对照原图检查加载封面的上下方向**。Three.js `WebGLRenderer` 直接使用 `ImageBitmap` 纹理时，`Texture.flipY` 不生效。默认平面 UV 下，用 `createImageBitmap(blob, { imageOrientation: 'flipY' })` 解码封面。若素材、UV 或着色器已做上下翻转，避免重复翻转。不要全局改写 `createImageBitmap`。

## PC 容器 `dy` API 速查与禁用边界

完整 TypeScript 签名与回调/事件结构见 [抖音 PC API 完整契约](api.md)（所有带 `?` 的可选接口调用前均需做 `typeof dy.xxx === 'function'` 能力探测）。

| 类别 | 常用接口 | 要点 |
| --- | --- | --- |
| 键鼠/滚轮/触摸 | `isPointerDown`、`on/offKeyDown`、`on/offKeyUp`、`on/offMouseDown/Move/Up`、`on/offWheel`、`on/offTouchStart/Move/End/Cancel`（桥接含 `requestPointerLock`/`isPointerLocked`/`exitPointerLock`） | 解绑传同回调引用；原生工程左键同步合成单指触摸；开始按钮与开火不强绑指针锁 |
| 生命/视口/宿主 | `on/offLifecycleChange`、`getWindowInfo`、`getSystemInfo`/`Sync`、`getDeviceInfo`、`getLaunchOptionsSync`/`getEnterOptionsSync`、`on/offWindowResize`、`on/offFrameRateChange`、`getDouyinHostCapabilities`、`invokeDouyinHost`、`getHostVisibility`、`getHostSafeArea`、`on/offHostLifecycleChange`、`on/offHostSafeAreaChange`、`enterImmersion`/`exitImmersion`、`reportGameState`、`sendLogV3`、`forwardHostInput`（桥接含 `getSafeArea`/`onSafeAreaChange`、`getLongArticleInfo`、`enterDetail`） | `onLifecycleChange` 注册即同步触发一次当前态；`aid` 按需现取不缓存 |
| 渲染/音视频/UI | `createCanvas`（`OffscreenCanvas`）、`createImage`、`loadFont`、`getAudioContext`/`createWebAudioContext`（`GameAudioContext`）、`createInnerAudioContext`、`createVideo`/`createOffscreenVideo`（含 `paintTo`）、`setVolume`、`on/offVolumeChange`、`showToast`（桥接含 `createBuffer`、`inflate`、`showModal`/`showLoading`/`createInteractiveButton`） | 帧循环直接用全局 `requestAnimationFrame`；第 1 块画布独占上屏；`GameAudioContext` 主打预渲染音频解码播放 |
| 存储/文件/分包/就绪 | `get/set/remove/clearStorage`、`getStorageInfo`（及 `*Sync`）、`getFileSystemManager`（`ttfile://user` 可写、`ttfile://temp` 只读）、`loadSubpackage`（`Promise` + `onProgressUpdate`）、`get/setClipboardData?`、`createWorker?`（桥接含 `loadArchive`/`saveArchive`、`deferFeedReady`/`reportFirstSceneReady`） | 本地存储 `StorageInfo` 单位 KiB（1MB/条、10MB 总量）；云存档 25KB UTF-8 串行读写 |

- **禁用/不支持**：PC 端暂时不支持 Godot；禁用真实 DOM API；禁用一切文本/表单输入（`<input>`/`<textarea>`/`<select>`/`contenteditable`/`prompt`/`dy.showKeyboard*`/`dy.onKeyboard*`）；禁止 `dy.request` 及外网请求；`vibrateShort/Long`、`mergeVideo` 与 `showKeyboard/hideKeyboard/updateKeyboard` 返回不支持错误码 `10301`；最低兼容 Chrome 80。

## 交付前验证、性能基线与上传门禁

1. **打包清零错误，DOM 内容改用 Canvas 画**：执行 `douyin-interact-bridge-cli pack-pc <目录> --out ./dist/game-pc.zip --json`，确认 `ok: true`、`errors == 0`（已内置分包、200 MiB、`pc.godot-unsupported`、`pc.dom-forbidden`、`pc.input-unsupported`、`pc.no-undef`、画布冲突及 WebGL 黑屏检查），业务侧 `h5.dom-text`/`h5.dom-content`/`h5.dom-control`/`h5.dom-size` 提醒不阻断打包，但要先用 Canvas 画出相同内容并重新打包，提醒清空后再交付。
2. **核心玩法实测门禁（禁止仅看出画/切页截图就交付）**：在 `preview-pc` 本地预览中实测：① 真实点击画布内开始/菜单按钮（命中区与视觉按钮对齐、标题层关闭进局）；② 含第一人称/视角锁定时**必须在锁定状态下验收**：先确认 `dy.isPointerLocked() === true`（H5 看 `document.pointerLockElement`），没锁上的录像和截图不算；锁定后不按键移动鼠标 200 px 以上，视角连续转动且弹药数不变，点一次左键只开一枪；再验 `Esc` 释放恢复提示并可重进，且非锁态下仍可拖拽转视角与开火；③ 核心键鼠推动真实状态变化，失焦无卡键。
3. **1080P 默认画质性能基线**（数据采集口径见 [性能数据](../performance-data.md)，勿用 Android PSS/CPU 替代 PC）：60 帧档平均 ≥ 55 FPS（90% ≥ 50）；30 帧档平均 ≥ 28 FPS（90% ≥ 25）；卡顿 < 5 次/分；内存 `WorkingSet` 90% < 50%、峰值 < 60% 且反复重开无泄漏；CPU `cpuProcUsage` 90% < 70%。
4. **PC 上传门禁（独立于移动端）**：`upload-pc` 仅上传未公开测试版，**不受移动端 `--actions` 无头自检阻断**；只要 `pack-pc --json` 通过且用户要求上传，直接执行 `upload-pc`（横版 `--pc-cover` 建议 16:9 PNG/JPG ≤ 10 MB，放在工程目录外，核对 `pc_cover_uri` 与 `cover_uri`），并在上传后如实列出本地未覆盖项；仅在用户明确要求发布时执行 `publish`。
