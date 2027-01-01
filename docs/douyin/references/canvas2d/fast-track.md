# Canvas 2D 快速直通轨（推荐用于豆包 Auto / 快速模型与高效单轮转换）

**执行前置：** 已完成准入且用户已同意该游戏的转换。仅在该游戏从未确认过转换且尚无已完成 CLI 转换的依据时，才按[转换前确认](../../SKILL.md#转换前确认)询问一次并等待；已经确认过转换的同一游戏直接执行，无需再次确认。

> 本文件是 [Canvas 2D 子 Skill](SKILL.md) 的精简可执行版。**不要一口气通读全部参考长文档，也不要在动手前维护冗长的 `feature-list.json` / `progress.md` / 多套自写脚本**；按下面 5 步线性推进尽快产出功能保底 ZIP，仅在 `check` 报错、看图发现视觉差异或需要上传级完整核验时，再按需查阅 [canvas2d-visual.md](canvas2d-visual.md)、[canvas2d-recipes.md](canvas2d-recipes.md) 或 [canvas2d-badcases.md](canvas2d-badcases.md)。所有记录、截图和 ZIP 放在互动内容打包目录外。
>
> **验证预算与防空转护栏（必守，避免超时）**：
> - **先快筛再拉全量，严禁自造 Playwright / Puppeteer / Chromium 预览套壳或 `nohup`+`sleep` 轮询**：入口取证统一用 1 条内置 `python3 <skill 绝对路径>/scripts/intake-probe.py <URL或目录> --out <工程外目录>/intake --timeout 15` 完成；首次 `check` 0 错后**立刻且仅使用** CLI 内置无头自检（跨平台 `douyin-interact-bridge-cli preview ... --json --no-open --port 0 --selftest-browser auto`，macOS/Linux 亦可用 `bash <skill>/scripts/web-preview.sh selftest`；调试迭代阶段加 `--dpr 1` 提速约 2 倍，失败时先读 `selftest.steps[].observed` 坐标与像素差值一次校准，最终 ZIP 再跑双 DPR），禁止反复重跑十余轮自检或截数十上百张图。
> - **视觉精修最多 2 轮，先 `pack` 保底**：`check` 清零错误与性能热点且 Feed/Detail 截图目视无遮挡/缺字/拉伸后，**立刻执行 Step 4 `pack`**，不要把 `pack` 拖到最后。

新建移动 H5 的 Feed <32 MiB，点击后仅挂载当前房间，详情 <64 MiB。颜色图长边 ≤1024。帧循环内禁止新建离屏画布，按场景复用并释放。完整背景用布局尺寸绘制，源图尺寸不得参与像素定位。三或九参数绘制、精灵帧、读回、依赖原始宽高的资源排除在[批量压缩](../asset-optimization.md#颜色图清单)外。

## 5 步直通契约

### Step 1：原版视觉基准取证（≤ 5 步工具调用）
1. 复用[准入检查](../conversion-intake.md)的原版触屏试玩结论与入口，确认核心玩法、素材（图片/图集/字体/音频/视频）与原版 UI 状态。
2. 无头截取至少 1 张原版核心游玩画面到工程目录外（如 `verification/orig.png`），**亲自读取该图片**，锚定必须保留的「完整背景构图 + 核心主体与 UI 风格 + 关键操作 + 音频」。
3. 对原版可运行 Web 目录跑一次 `douyin-interact-bridge-cli check <原版目录> --json` 摸底（CLI 已内置 `canvas2d.*`、`perf.canvas2d-*`、`container.canvas2d-*` 与 `asset_budget` 检查）。

### Step 2：原源码直迁与视觉/移动端预算加固（严禁从零重写）
1. **绝对禁止从零重写简化版（Fidelity First）**：必须直接基于原源码、原始图片/图集/关卡数据与音频迁移，不删减玩法或数值；**严禁**在初始化链路中用空 `try/catch` 静默吞掉画布、图片或音频异常。
2. **遵守 4 条视觉底线**（细则见 [canvas2d-visual.md](canvas2d-visual.md)）：
   - **全屏世界铺满、严禁画中画内容框**：背景、地图与可延展玩法世界按 `setTransform(1,0,0,1,0,0)` 铺满 100% 当前视口，严禁把核心游戏世界（天空/云/地面/地图）缩进“背景内嵌截断小盒”的画中画里，也严禁地图/菜单上下留纯黑条或 contain 外兜底条；
   - **禁止边缘单行/窄条像素拉伸填充**；
   - **禁止为安全区或可读性新增原版没有的常驻暗带、压暗遮罩或大色块底板**；
   - **全部 UI 居中优先 + 防按钮遮挡主体**：在视觉保真前提下，标题、提示气泡、任务条、状态卡片与菜单均按所在纵向区间居中优先；可延展世界通过相机/地平线构图留出操作带，固定棋盘/牌桌采用「顶 HUD / 中主棋盘 / 底操控带」纵向三段不重叠布局，确保按钮既避开安全区又不遮挡核心角色或棋盘。
3. **拆双场景 + 接宿主（只按抖音游戏容器策略实现）**：移动端 Feed 和详情页可分别选择横屏或竖屏，迁移时默认保留原作方向。拆出 `scenes/feed.js`（仅独立单击、≥ 88×88 热区，按[主入口规则](../container.md#32-按钮与主入口)接入详情：外竖默认自绘、也允许纯 Feed；外横必须常驻平台主按钮）与 `scenes/detail.js`（完整玩法、安全区内开放拖动）；统一通过 `dy.deferFeedReady()`、`dy.onLifecycleChange`、`dy.watchSafeArea()`、`dy.loadArchive()`/`saveArchive()` 与 `dy.createOffscreenVideo()` 接入宿主；离线音频转 44.1 kHz MP3，不得删成静音。**严禁参照 Web 模拟器实现编写浏览器分支（如 DOM `<video>` 绕行）或特化兜底。**
   - **离屏视频容器铁律（`dy.createOffscreenVideo()`，Android/iOS 真机实测闭环）**：① **有成片 MP4 时必须优先走 `dy.createOffscreenVideo()`**——原版自带成片 MP4 时优先直接入包播放，**严禁**为省包体改迁重 CPU 的同步程序化 Canvas 建图管线（一次性创建几十张离屏画布同步烘图），更**严禁**用 `setTimeout(..., 2000–3000)` 延迟同步重算来躲避冷启动探针超时（真机会在延迟到期时卡死主线程导致双端停滞）；② **先起播再等 `onCandraw`**——端内仅在调用 `play()` 后才触发 `onCandraw`，必须在 `onCanplay` 或设置 `src` 后主动调用 `video.play()`，**严禁只在 `onCandraw` 回调里启动首播**（否则双端死锁不出画，触发 `canvas2d.offscreen-video-candraw-deadlock` 阻断）；③ **注册 `onCandraw`、读 `video.currentTime` 同步时间轴并用 `video.seek(t)` 跳转**——收到 `onCandraw` 后再执行 `paintTo`，播放期间仅读取 `video.currentTime` 同步进度（`OffscreenVideo` / `InnerAudioContext` 的 `currentTime` 均为**只读属性**，切章/拖动/重播必须调用 `video.seek(seconds)` / `audio.seek(seconds)`，严禁直接写 `video.currentTime = ...` 否则触发 `canvas2d.media-readonly-current-time` / `container.media-readonly-current-time` 阻断；也禁止在 `update(dt)` 每帧反复强制 `seek()`）；④ **离屏画布必须先调 `getContext('2d')` 再中转绘制**——创建并复用独立离屏 `<canvas>` 后**必须先调用 `offscreenCanvas.getContext('2d')`** 分配 2D 表面（未初始化会导致双端真机持续纯黑，触发 `canvas2d.offscreen-video-paintto-no-2d-context` / `container.offscreen-video-paintto-uninitialized-canvas` 阻断），再 `video.paintTo(offscreenCanvas, 0, 0, 0, 0, vw, vh)` 并用 `ctx.drawImage(offscreenCanvas, ...)` 合成到主画布目标区，**严禁直接 `paintTo(主画布)`**（触发 `canvas2d.offscreen-video-paintto-main-canvas` 阻断）。
   - **先出画、离开就释放**：首帧不 `await` 图片、字体和存档，先画底色和可点按主体就调用 `ready()`；首屏用不到的素材放 `detail/assets/`。原版用全局对象缓存图片时，改成在详情 `mount` 里创建、`unmount` 里释放（可直接复制模板的 `asset-scope.js`）。见[加载与内存规则](../performance.md#加载先出画再加载)；
   - **按需渲染、桩模块与居中安全避让**：① 若场景 `update()` 在静止页（如 Game Over / Victory）会返回 `false` 停掉 RAF，点击 `TRY AGAIN` / `Play Again` 等交互后必须调用 `app.invalidate()` 且入口派发保底重绘，避免静止后点击永久定格；② 剥离或桩接原版 DOM/调试模块（如 `createDevPanel`）时，必须全文件检索所有方法调用（如 `.refresh()`）确保 stub 方法齐全；③ **视觉保真优先于居中调整**，Feed 与详情页均铺满 100% 当前内容视口，统一通过 `dy.watchSafeArea(listener)` 订阅安全区（退出时 `unsubscribe()`），**每次 `watchSafeArea` / `onLayout(sizeChanged)` 回调无论 `sizeChanged` 为真或假，都必须无条件标脏依赖安全区的离屏 UI 缓存（`layer-cache`）并触发重绘**（真机异步 `onSafeAreaChange` 到达时 `sizeChanged === false`），无快照时按 `scene` 对称兜底（Feed：`side 20% / top 15% / bottom 75%`；详情：`side 12% / top 15% / bottom 90%`）；所有展示 UI 与点击/滑动按钮按自身 Y 区间用下方 `symmetricBand` 计算最大对称安全宽（`maxW = 2 * min(cx - sL, sR - cx)`）居中放置，不被 Feed 右下互动列连累左偏或越界擦碰图标；若原 Y 区间被挤窄到不足可读宽度再上移出避让带，底部主按钮与 `safeArea.bottom` / 平台「进入详情」留出 `24–32px` 间距（顶部角落图标同样遵守 `safeArea.top`）。
   - **上屏画布 / 触控坐标 / 对称安全带 / `OffscreenVideo` 最小正确范式（直接复用，无需另拉模板或读取非契约字段 `event.canvasX`）**：
     ```js
     // 1) 上屏主画布（全视口铺满，DPR ≤ 2）
     const mainCanvas = document.createElement('canvas');
     document.body.appendChild(mainCanvas);
     const ctx = mainCanvas.getContext('2d');
     const dpr = Math.min(window.devicePixelRatio || 1, 2);

     // 2) 触控/指针坐标统一走标准 clientX/Y + getBoundingClientRect()（严禁读 event.canvasX）
     function toCanvasUV(ev, canvas) {
       const r = canvas.getBoundingClientRect();
       return (r.width > 0 && r.height > 0)
         ? { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height }
         : null;
     }

     // 3) 按 Y 区间取居中对称安全带（无快照时按 scene 对称兜底；宽按钮/多列控件宽度不超过返回 width 即可零遮挡居中）
     function symmetricBand(yTop, yBottom, W, H, snap, scene = 'feed', gap = 8) {
       const isDetail = scene === 'detail';
       const safe = snap?.safeArea || { left: W * (isDetail ? 0.12 : 0.2), top: H * 0.15, right: W * (isDetail ? 0.88 : 0.8), bottom: H * (isDetail ? 0.9 : 0.75) };
       const cx = W / 2;
       let sL = safe.left, sR = safe.right;
       for (const a of (snap?.avoidAreas || [])) {
         if (a.bottom + gap <= yTop || a.top - gap >= yBottom) continue;
         if (a.right + gap <= cx) sL = Math.max(sL, a.right + gap);
         else if (a.left - gap >= cx) sR = Math.min(sR, a.left - gap);
       }
       const half = Math.max(0, Math.min(cx - sL, sR - cx));
       return { left: cx - half, right: cx + half, width: half * 2, cx, safe };
     }

     // 4) 离屏视频：先创建离屏画布并调用 getContext('2d')，先 play() 再等 onCandraw，paintTo 离屏后 drawImage 合成
     const off = document.createElement('canvas'); // 不挂 document.body
     off.width = 640; off.height = 360;
     off.getContext('2d'); // 必须先初始化 2D 表面，否则真机纯黑
     let videoReady = false;
     const video = dy.createOffscreenVideo();
     video.onCanplay(() => { video.play(); });
     video.onCandraw(() => { videoReady = true; });
     video.onError((err) => { console.warn('video error', err); });
     video.src = 'assets/clip.mp4';
     video.play();
     // 渲染帧内（仅读取 video.currentTime 同步进度；切章/重播必须调用 video.seek(sec)，严禁赋值 video.currentTime = ...）：
     if (videoReady && video.videoWidth > 0) {
       if (off.width !== video.videoWidth || off.height !== video.videoHeight) {
         off.width = video.videoWidth; off.height = video.videoHeight;
         off.getContext('2d');
       }
       video.paintTo(off, 0, 0, 0, 0, video.videoWidth, video.videoHeight);
       ctx.drawImage(off, 0, 0, off.width, off.height, dx, dy, dw, dh);
     }
     ```
4. **移动端 2D 硬预算**：
   - DPR 封顶：`Math.min(window.devicePixelRatio || 1, 2)`；
   - 离屏画布单边控制在 `≤ 2048`（严禁超过 `4096`）；
   - 拖动局部变化优先用标准离屏 `<canvas>` 静态层缓存（可复用模板 `layer-cache.js`），避免渲染循环内每帧 `shadowBlur`、新建渐变或同步 `getImageData`（源码 ≥ 5 个文件或打包产物残留 ≥ 3 处正数 `shadowBlur` 将触发 `perf.canvas2d-shadow-blur-blocked` **硬阻断**）；
   - 新版 CLI 的 `h5-adapter` 已内置 `Path2D`、`roundRect`、`reset()`、`putImageData` 自动条带分片、`measureText` 盒度量、空格 `rgb()` 归一化、`TextDecoder('ascii'/'latin1')` 与 `ctx.font` 双引号防护，无需手写重复垫片。

### Step 3：`check` 清零错误与性能热点 + 无头像素门禁 + L3 视觉 4 项核验
1. 运行 `douyin-interact-bridge-cli check <候选工程> --json`（需落盘进度追踪时加 `--harness-dir <工程外目录>`），**必须同时达成两项再进自检**：
   - `errors == 0`（清零 `api.*`、`canvas2d.*`、`container.*`、`perf.canvas2d-shadow-blur-blocked`、`common.runtime-audio`）；
   - **清零 `perf.main-package-size`、`container.feed-blocked-by-image`、`container.feed-memory-high`、`container.detail-resources-retained`、`container.memory-leak-growth`、`container.audio-context-leak`、`container.per-frame-gradient-churn`、`container.per-frame-readback`、`perf.canvas2d-*`、`canvas2d.offscreen-video-*`、`canvas2d.review-offscreen-video-*`、`canvas2d.review-ondemand-pointer-invalidate`、`canvas2d.review-debug-hook` 与 `h5.video` 告警（不要因为 `ok: true` 就带着性能热点、视频风险、调试钩子或按需停帧漏重绘直接打包！）**：
     - 命中 `perf.canvas2d-shadow-blur` / `perf.canvas2d-hotspot-summary` / `perf.canvas2d-shadow-blur-blocked`：一次性将每帧 `shadowBlur` 替换为离屏预烘焙光晕贴图或双层半透明描边/发光圈；
     - 命中 `perf.canvas2d-per-frame-gradient`：将静态渐变移到离屏画布缓存（`layer-cache.js`），每帧 `drawImage` 合成；
     - 命中 `perf.canvas2d-drag-full-clear`：将静态背景缓存到离屏层，拖动时仅局部重绘动态元素。
2. **首次 `check` 通过后直接打包并对最终 ZIP 终验（省去目录+ZIP 重复双跑；仅排错时在目录上用 `--dpr 1` 快跑，严禁自造 Playwright / HTTP 预览套壳）**并保存截图证据（每次修改源码后须先重跑 `check` 刷新 `.douyin-interact-bridge-cli/build` 再跑 `selftest`）：
   - **3 条避坑硬边界（必读，杜绝空转）**：
     - `.douyin-interact-bridge-cli/build` 是小游戏容器产物（入口是 `game.js`，**没有 `index.html`**），严禁用 `python3 -m http.server` 直接托管它；
     - Web 模拟器中的游戏跑在隔离沙盒 iframe 内，外部 Playwright / CDP 脚本读不到 `window.__gameApp.*` 等内部状态，**严禁**往业务代码注入全局状态钩子给外部脚本读；
     - **严禁**为了拍 Victory/通关截图克隆改难度副本（如减怪、无敌）或连拍几十上百张盲拍图——单次任务总截图控制在 `selftest` 核心态（**≤ 15 张**），深层终局按源码核验与 `selftest --actions` 核心操作覆盖即可。
   - **15 秒可复用的 `--actions` JSON 模板**（外竖自绘入口模式需在 `feed` 步追加点击自绘按钮并只写 `"expect": { "scene": "detail" }`，纯 Feed 模式需在顶层声明 `"feed_only": true`，三类模式边界见 [preview-selftest.md](../preview-selftest.md)；优先用零裁图的 `id` + `canvas_point` + `expect.region_change`，支持 `tap`/`hold`/`drag` 与纯等待 `wait` 100–10000ms，双 DPR 跑完仅 ~18 秒）：
     ```json
     {
       "steps": [
         {
           "id": "feed-tap",
           "name": "Feed 点击主控件",
           "scene": "feed",
           "canvas_point": { "x": 0.5, "y": 0.72 },
           "gesture": { "type": "tap" },
           "expect": { "region_change": { "x": 0.1, "y": 0.15, "width": 0.8, "height": 0.7, "min_fraction": 0.02 } }
         },
         {
           "id": "detail-wait-advance",
           "name": "详情纯等待验证视频或局内画面持续推进",
           "scene": "detail",
           "gesture": { "type": "wait", "duration_ms": 1800 },
           "expect": { "region_change": { "x": 0.05, "y": 0.15, "width": 0.9, "height": 0.65, "min_fraction": 0.02 } }
         },
         {
           "id": "detail-interact",
           "name": "详情触发核心操作（tap / hold / drag 按需选用）",
           "scene": "detail",
           "canvas_point": { "x": 0.5, "y": 0.8 },
           "gesture": { "type": "tap" },
           "expect": { "region_change": { "x": 0.05, "y": 0.15, "width": 0.9, "height": 0.7, "min_fraction": 0.02 } }
         }
       ]
     }
     ```
   ```bash
   # 仅排错迭代时对目录传 --dpr 1 快跑；常规首次 check 0 错后直接进 Step 4 pack，对最终 ZIP 一次完成终验
   # Windows 直接调用 CLI 内置自检（macOS/Linux 同样适用，亦可用下方 web-preview.sh）：
   # douyin-interact-bridge-cli preview <候选工程> --json --no-open --port 0 --selftest-browser auto --scene feed --dpr 1 --actions <工程外目录>/actions.json --evidence <工程外目录>/feed-shots
   bash <skill 绝对路径>/scripts/web-preview.sh selftest <候选工程> --scene feed --dpr 1 --actions <工程外目录>/actions.json --evidence <工程外目录>/feed-shots
   ```
3. **绝不盲信 JSON `ok: true`——强制完成轻量级 L3 视觉 4 项自检**：核对 `selftest.visuals`、`selftest.dpr_layout_mismatch` 与 `report.errors` 后，**亲自读取** Feed 首帧、进详情、返回 Feed 与 Detail 冷启动这 4 张 PNG，对照 `verification/orig.png` 逐项勾选以下 4 项（任一项不通过即定向修复，总精修轮次 **≤ 2 轮**）：
   - **素材**：核心图片/图集/字体/影片/UI 正常渲染，无缺图方块、乱码、黑屏或纯色占位；
   - **背景与全屏世界（否决项）**：全画布四边连贯铺满，**无“渐变背景内嵌缩小游戏盒”的画中画内容框**，**无地图/菜单上下纯黑条**，无 contain 外纯色兜底条、无边缘拉丝、无拼接缝或 2×2 双倍平铺；
   - **图层**：层叠关系与原版一致，无新增原版没有的常驻暗带/压暗底板，遮罩边缘无越界溢出；
   - **UI 居中与防遮挡（否决项）**：无论 Feed 还是详情页，画面比例与原版一致，**标题、提示气泡、任务条、状态卡片、菜单等全部展示 UI 及居中按钮在视觉保真前提下水平居中不左偏**（不被 Feed 右下互动列连累整页左移）；DPR 1 与 DPR 2 构图完全重合（无左上角 1/4 缩角、无 2 倍放大或平铺错位）；可点击按钮/滑杆完整落在安全区内、**与平台「进入详情」按钮留出清晰间距，且不遮挡角色、棋盘等核心视觉主体**。

### Step 4：清理调试钩子、立即产出功能保底 ZIP 并完成同包补证
1. **清理临时调试钩子与验证文件**：移除源码中残留的全局调试/状态注入钩子（如 `window.__gameApp`、`window.__debug*`、`window.__test*`、`window.__force*`），并确认所有验证脚本、临时截图与原版快照都在打包目录之外。
2. **立即执行 `douyin-interact-bridge-cli pack <候选工程> --out <工程外目录>/candidate.zip --json` 产出功能保底 ZIP**（有 Git 时顺手做保底提交），随后对**该最终 `candidate.zip`** 完成同包终验：
   - 运行 `check <candidate.zip> --json` 确认 `errors == 0`、无 `perf.canvas2d-shadow-blur-blocked` 与 `h5.video`；
   - **必跑终包双 DPR 终验（不可跳过）**：即便 Step 3 调试仅用 `--dpr 1` 已通过，对最终 `candidate.zip` 仍须运行至少 1 次完整双 DPR 终验（Windows/macOS/Linux 通用 `douyin-interact-bridge-cli preview <candidate.zip> --json --no-open --port 0 --selftest-browser auto --scene feed --dpr both --actions <工程外目录>/actions.json --evidence <工程外目录>/zip-feed` 与 `--scene detail --dpr 1 --evidence <工程外目录>/zip-detail`；macOS/Linux 亦可用 `web-preview.sh selftest`），确认 DPR 1 / DPR 2 交互命中均通过且 `dpr_layout_mismatch: false`；
   - **同包补证**：若 Step 3 看图后发生过任何代码/资源改动，**必须亲自重读本次 `candidate.zip` 产出的 Feed + Detail 截图完成 L3 4 项复核**，禁止拿改前目录截图顶替最终 ZIP 证据。
3. 若包体超限或 `asset_budget.packages[].oversized_images` 存在大图，再基于保底锚点按 [asset-optimization.md](../asset-optimization.md) 和 [resources.md](../resources.md) 定向压缩并复验。

### <a id="full-verification"></a>Step 5：仅上传 / 正式交付前按需补齐防篡改核验（常规本地转换与单轮评测在 Step 4 即可结束）
[长局验收](../preview-selftest.md#完整自检的覆盖清单)按局保留进度和证据。随机加赛不反复从开局重跑，未实际触发的结算、重开保留为缺项。

1. 完整交付、上传前或需要双 DPR 交互操作与防篡改证据绑定时，准备[操作用例](canvas2d-adapt.md#准备操作用例)（`actions.json`）并对同一份固定 ZIP 运行完整取证与校验：
   ```bash
   set -e
   verifier="$skill_dir/scripts/verify-canvas2d-report.py"
   bundle="$artifact_dir/capture"
   python3 "$skill_dir/scripts/check-canvas2d.py" "$candidate" --progress "$artifact_dir/progress.md" > "$artifact_dir/static-source.json"
   python3 "$verifier" capture "$zip" --actions "$actions" --out "$bundle"
   python3 "$verifier" verify "$zip" --capture "$bundle" --features "$artifact_dir/feature-list.json" --review "$artifact_dir/check-result.json" > "$artifact_dir/acceptance-verification.json"
   ```
   （`feature-list.json` 与 `check-result.json` 字段结构见 [canvas2d-adapt.md](canvas2d-adapt.md#固定候选产物)；换 ZIP 后对新包重新取证核验。）
2. 通过后对同一份已验收 ZIP 运行 `douyin-interact-bridge-cli preview "$zip" --scene feed --no-open` 保留常驻模拟器入口，交付 ZIP 路径、SHA-256、常驻 URL 与验证报告（明确标注本地校验与 Web 模拟器覆盖范围，真机表现按实测另记）。
