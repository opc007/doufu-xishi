# PC 端渲染零黑屏与常见报错排障库

本库汇总 PC 实测高频渲染黑屏（`PC-BC-*`）、`pack-pc` 静态规则与运行时报错速查。`pack-pc` 已内置阻断规则会在打包阶段直接定位行号与修法。

## 高频渲染与架构 Badcase（`PC-BC-01`–`PC-BC-18`）

- **`PC-BC-01`（`pc.three-shader-duplicate-colorspace-pars`）**：Three.js r160+ 自动为 `THREE.ShaderMaterial` 注入 `colorspace_pars_fragment`，手写 `OutputPass`/`ShaderPass` 再写 `#include <colorspace_pars_fragment>` 会报 `LINEAR_SRGB_TO_LINEAR_DISPLAY_P3 : redefinition` / `sRGBTransferOETF : function already has a body` 黑屏。**修法**：删除该 `#include`（直接调 `sRGBTransferOETF(color)` 或用 `#include <tonemapping_fragment>` / `#include <colorspace_fragment>`），或改用 `THREE.RawShaderMaterial`。
- **`PC-BC-02`（`pc.three-depth-feedback-loop`）**：自写 `EffectComposer` 时 `target.clone()` 会浅拷贝同一个 `depthTexture`，后处理 Pass 边采样深度边写入触发 `GL_INVALID_OPERATION: Feedback loop` 静默全黑。**修法**：克隆后立刻分离副缓冲深度附件，且每帧复位读写缓冲：
  ```js
  this.renderTarget1 = target;
  this.renderTarget2 = target.clone();
  this.renderTarget2.depthTexture = null;
  this.renderTarget2.depthBuffer = false;
  // 每帧 render() 开头重置：this.readBuffer = this.renderTarget1; this.writeBuffer = this.renderTarget2;
  // 仅当 pass.needsSwap && !pass.renderToScreen 时交换，末尾 renderer.setRenderTarget(null)
  ```
- **`PC-BC-03` & `PC-BC-04`（`pc.canvas-texture-uninit-guard` / 缩放越界）**：PC `dy.createCanvas()` 离屏画布初始宽高可能直接等于视口，仅判 `canvas.width !== w` 会跳过初始化导致 `Cannot set properties of undefined (setting 'needsUpdate')`；窗口放大后仅设 `needsUpdate = true` 会触发 WebGL2 `texSubImage2D` 越界（`GL_INVALID_VALUE: Offset overflows texture dimensions`）致 HUD 消失。**修法**：DOM→Canvas 迁出的离屏 `CanvasTexture` 统一判空并在尺寸变化时重建释放旧纹理，且将 HUD 绘制包在 `try/catch` 故障隔离边界内确保异常不拖垮主循环：
  ```js
  if (!hudTexture || hudCanvas.width !== w || hudCanvas.height !== h) {
    if (hudTexture) hudTexture.dispose();
    hudCanvas.width = w; hudCanvas.height = h;
    hudTexture = new THREE.CanvasTexture(hudCanvas);
    hudTexture.colorSpace = THREE.SRGBColorSpace;
    hudTexture.minFilter = THREE.LinearFilter;
    hudTexture.generateMipmaps = false;
    hudMaterial.map = hudTexture; hudMaterial.needsUpdate = true;
  }
  ```
- **`PC-BC-05`（`pc.webgl-proxy-host-media`）**：对宿主 `dy.createImage()` / `dy.createCanvas()` 套 `new Proxy(...)` 传给 WebGL `texImage2D` / `drawImage` 会破坏内部槽校验，报 `Overload resolution failed` 或加载卡死。**修法**：移除 `Proxy`，先 `await loadSubpackage(...)` 再给真实 `Image` 赋 `src`。
- **`PC-BC-06`（资源后缀与大图膨胀）**：云端构建会剔除 `.webp`/`.hdr`，TMG 原生模块表仅索引 `.js`（不认 `.mjs`/`.cjs`）；不透明大图转无损 `.png` 会暴涨 8–12 倍。**修法**：交由当前 `pack-pc` 自动完成 `.webp` 智能转码（不透明→`.jpg`、透明→`.png`）、`.hdr → .bin` 别名与 `.mjs/.cjs → .js` 规范化；新增不透明大图优先 `.jpg`。
- **`PC-BC-07`（`pc.no-undef`）**：TMG 原生模块处于独立严格作用域，跨文件裸读 `globalThis.Foo` 或顶部写未赋值 `var Foo;` 会在真机报 `ReferenceError: Foo is not defined`。**修法**：改用 `module.exports` / `require('./...')`，或读写两端统一写 `globalThis.Foo`。
- **`PC-BC-08`（`pc.canvas-context-conflict`）**：主画布被 2D HUD/Loading 抢占、同画布混用 WebGL 与 `'2d'`，或清屏后即调 `ready()` 会导致黑屏或停在纯色页。**修法**：3D 工程第 1 次 `dy.createCanvas()` 归 `WebGLRenderer` 独占，HUD/Loading 必须用第 2 块起离屏画布 + `CanvasTexture` 叠加渲染；打开 `renderer.debug.onShaderError`，首帧真实渲染后再调 `ready()`。
- **`PC-BC-09`（生命周期、代理调用与 BGM）**：锁死 `scene === 'detail'` 会致首进点不动；隐藏恢复未重启 `rAF` 会定格；`globalThis.requestIdleCallback(...)` 在代理对象上抛 `Illegal invocation`。**修法**：`visible !== false && type !== 'hide' && scene !== 'feed'` 即保持可交互，恢复可见重启 `rAF`，用 `setTimeout(..., 0)` 替代 `requestIdleCallback`，缩放与松键不断 BGM。
- **`PC-BC-10`（游戏内 Loading 缺失或被分出）**：PC 嵌入态无宿主 Loading 弹窗；Loading 被拆入分包或业务自管分包复用 `dy-pc-assets` 会导致数秒黑屏干等。**修法**：游戏内 Loading 必须留在主包，首帧即展示进度条并接入 `dy.loadSubpackage` + `onProgressUpdate`，业务分包使用语义名。
- **`PC-BC-11`（DOM→Canvas 透出原始 HTML 标签与文字溢屏）**：原版通过 `el.innerHTML` 拼接 `<span class="enemy">...</span>`、`<span style="color:#ff5040">爆头</span>`、`<br>`、`&nbsp;` 等富文本，迁入 Canvas 后若直接丢给 `ctx.fillText()`，画面会原样印出 `<span ...>` 源码并超出屏幕左右边界。**修法**：将业务文案改为结构化字段或富文本分段解析器（按 `<span style/class>` 拆成 `{ text, color }[]` 并解码 HTML 实体），绘制前用 `ctx.measureText` 计算总宽并在超过安全宽度时自动换行或缩小字号（`maxWidth`）。
- **`PC-BC-12`（FPS 进局后鼠标光标未消失 / 鼠标移动不自动转镜头）**：抖音 PC 容器 `tmg-core` 对 `requestPointerLock` 施加了 `interactionKind === "up" | "end"` 的手势门禁（在 `onMouseDown` 内直接调用会被 `ONLY_MANUAL` 拒绝，导致 `isPointerLocked()` 恒为 `false`、系统光标不隐藏、鼠标移动无法自动转视角）；或业务把 `requestLock()` 写成空函数、暂停/结算漏调 `exitPointerLock()`。**修法**：① 使用最新 `pack-pc`（`pc-adapter` 运行时已自动把 `onMouseDown` 触发的 `dy.requestPointerLock()` 桥接到同次点击抬起 `onMouseUp/onTouchEnd` 同步锁定）；② 业务侧在进局/继续/局内未锁态点击时正常调用 `dy.requestPointerLock?.()`，进入暂停/菜单/装备/结算/隐藏时立即调用 `dy.exitPointerLock?.()` 恢复光标，并保留非锁态拖拽转视角与点击开火兜底。
- **`PC-BC-13`（`pc.dy-shadowed` 预压缩包顶层变量 `dy` 遮蔽宿主全局 `dy`）**：预压缩/混淆的第三方包（如 Vite/Rollup/Three.js 产物）顶层存在 `function dy(...)` 或 `var dy` 声明时，会静默遮蔽宿主全局 `dy`，导致 `dy.loadSubpackage` / `dy.deferFeedReady` / `dy.onLifecycleChange` 实际访问到混淆函数（`undefined`）而跳过分包下载、卡在资源加载失败。**修法**：重命名预压缩包顶层局部 `dy` 标识符，或将宿主调用统一改为 `globalThis.dy.*`；`pack-pc` 已内置 `pc.dy-shadowed` 自动拦截。
- **`PC-BC-14`（Three.js 2D HUD 叠加层误用基类 `Camera` 或默认 `OrthographicCamera(near=0.1)` 致黑屏）**：全屏 HUD 平面若绑定基类 `new THREE.Camera()` 会在 `WebGLRenderer.render` 报 `TypeError: camera.updateProjectionMatrix is not a function`；若用无参 `new THREE.OrthographicCamera()`（默认 `near=0.1`）配合 `z=0` 的 Quad 会被近裁剪面裁掉黑屏。**修法**：HUD 叠加层统一用 `new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10)`、`camera.position.z = 1`、`quad.frustumCulled = false`。
- **`PC-BC-15`（进局拖拽后 3D 世界突然全黑、2D HUD 正常：`dy.onMouse*` 裸读 `e.clientX/clientY` 致相机 `NaN`）**：抖音 PC 原生 `dy.onMouseDown/Move/Up` 传 `e.x / e.y`，若业务直接做 `e.clientX - prevX` 会算出 `NaN`，把 3D 相机位置污染为 `(NaN, NaN, NaN)`，表现为标题页正常、一拖拽 3D 世界全黑但 2D HUD 仍在。**修法**：① 使用最新 `pack-pc`（`api-policy.js` 已自动补齐 `x/y/clientX/clientY/movementX/movementY`）；② 业务侧读取坐标统一写 `const x = e.x ?? e.clientX ?? 0`，并对 `dx/dy` 做 `Number.isFinite` 保护；定位此类问题时先停掉最终 HUD 绘制对比同帧 world-only 与 world+HUD，切勿盲改全局 `autoClear`。
- **`PC-BC-16`（启动卡死「加载中」或报 `Cannot read properties of null (reading 'precision')`：临时 GPU 探针调用 `WEBGL_lose_context.loseContext()`）**：部分 Three.js 工程会在画质检测中额外 `createCanvas().getContext('webgl2')` 再调 `WEBGL_lose_context.loseContext()`，在 PC 小游戏容器会耗尽/丢弃主 WebGL 上下文，使 `getShaderPrecisionFormat` 返回 `null` 并导致首帧永远不触发 `ready()`、30 秒后被宿主 `PUBLISH:gameExit` 回收。**修法**：删除基于额外 WebGL 上下文 + `loseContext()` 的画质探针（桌面默认走高画质或复用主渲染器 `capabilities`），并升级最新 `pack-pc` 启用 `getShaderPrecisionFormat` 判空兜底。
- **`PC-BC-17`（移除 HTML/CSS 背景后透明 WebGL 画布退化为纯黑底）**：原 Web 工程若依赖 `<body style="background: linear-gradient(...)">` 衬底 + `WebGLRenderer({ alpha: true })`，迁入无 DOM 的 PC 容器后透明背景会直接落黑，深色文字/UI 将不可读。**修法**：移除 HTML 渐变背景时同步补齐 `scene.background`、`renderer.setClearColor(...)` 或天空盒/2D 背景渐变层。
- **`PC-BC-18`（FPS 锁定后视角猛甩、不点鼠标也自动开火；H5 每次点击触发两遍）**：宿主在指针锁定期间会另发一组模拟鼠标（坐标在画面宽 75%、高 50% 附近跳动，还带按下和抬起），又会把鼠标转成触摸派发到画布；旧适配层把它们当成了真实操作。**修法**：用最新 `pack-pc` 从**源码**重新打包（旧 ZIP 带的是旧适配层），业务代码不用改；验收时先确认已锁定，再移动鼠标 200 px 以上，看视角是否连续、弹药数是否不变。

## 常见报错与规则速查表

| 报错 / 规则号 | 原因 | 修复动作 |
| --- | --- | --- |
| `pc.dom-forbidden` / `h5.dom-text` / `h5.dom-content` / `h5.dom-control` / `h5.dom-size` | PC 容器禁用真实 DOM，HTML/CSS 菜单、文字与控件不会显示也点不到（`h5.dom-*` 是提醒，不阻断打包） | 由你按 [DOM → Canvas 迁移](../dom-to-canvas.md) 用 Canvas 画出相同内容与命中区，重新打包后再交付 |
| `pc.dy-shadowed` | 顶层存在局部 `function dy` / `var dy`（常见于预压缩包）遮蔽宿主全局 `dy`，导致 `dy.loadSubpackage` 等静默失效 | 重命名顶层局部 `dy` 或改用 `globalThis.dy.*` |
| `pc.input-unsupported` | 使用了 `<input>`/`<textarea>`/`<select>`/`contenteditable`/`prompt`/`dy.showKeyboard*`/`dy.onKeyboard*` | PC 端全面不支持自由文本与表单输入；移除输入控件，改为画布内预设按钮或选项交互 |
| `pc.godot-unsupported` | 尝试在 PC 端打包、预览或上传 Godot 工程/导出产物 | PC 端暂时不支持 Godot；告知用户改用 Canvas 2D、Three.js 等标准 Web/H5 或原生小游戏工程 |
| `Cannot read properties of undefined (reading 'getContext')` | 在禁 DOM 环境中依赖 `document.getElementById` 查不到画布，或 `createCanvas()` 返回空 | 统一经 `dy.createCanvas()` 创建画布并在 `.getContext()` 前判空 |
| `Cannot set properties of undefined (setting 'cursor' / 'opacity')` | 原生 `game.js` 仍读写宿主画布或旧 DOM 对象的 `.style` 属性 | 删除 `.style.*` 写操作，视觉显隐/光标高亮全在 Canvas 内绘制 |
| 点击开始/进入按钮无反应或 FPS 无法开火（强绑指针锁） | 仅在 `dy.isPointerLocked() === true` 时才隐藏开始层、放行交互或允许开火，或仅绑 `onMouseUp` 申请指针锁 | `onMouseDown` 命中按钮即刻关闭开始层进局，同步调 `dy.requestPointerLock?.()` 并保留拖拽转视角与非锁态点击开火兜底 |
| Canvas HUD 印出 `<span class="...">` 原文或横幅溢屏 | DOM→Canvas 迁移时沿用了原 `innerHTML` 模板字符串直接调 `ctx.fillText()`，且未限宽 | 解析富文本标签为彩色分段或去标签+解码 HTML 实体，并按安全宽度 `measureText` 换行/缩字 |
| FPS 对局中系统鼠标光标未隐藏 | `requestLock()` 被改为空 stub 或进局/局内点击未调 `dy.requestPointerLock?.()` | 开始/继续/局内未锁态 `onMouseDown` 同步调 `dy.requestPointerLock?.()` 隐藏光标，暂停/菜单/结算/隐藏时调 `dy.exitPointerLock?.()` 恢复 |
| 真机卡死黑屏「加载中」（`TypeError: dy.getWindowInfo / createWebAudioContext / isPointerDown is not a function`） | 直接裸调新契约方法，但当前 PC 浏览器宿主仅提供 `getSystemInfoSync` / `getAudioContext` | 统一改为 `dy.getWindowInfo?.() \|\| dy.getSystemInfoSync()`、`dy.getAudioContext?.() \|\| dy.createWebAudioContext?.()` 及本地 `pointerDown` 兜底 |
| `package.pc-runtime-package` / `require("game.js")` 加载失败 | 源包混入 `app-config.json` 或旧 GameWeb 运行包，或把单文件包当运行包处理 | 将原 ZIP 直接传给 `pack-pc <输入>` 自动还原并重打 |
| `pc.subpackage-required` | 超过单包阈值（4 MiB）未声明平台分包 | 在 `game.json` 声明 `subPackages` 与非空 `<root>/game.js` 后重打 |
| `package.feed-ready-missing` | 启动链缺少 `dy.deferFeedReady()` / `dy.reportFirstSceneReady()` | 同步初始化取回调，首帧可交互后调用一次 |
