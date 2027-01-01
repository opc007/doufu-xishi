# Three.js 快速直通轨（推荐用于豆包 Auto / 快速模型与高效单轮转换）

**执行前置：** 已完成准入且用户已同意该游戏的转换。仅在该游戏从未确认过转换且尚无已完成 CLI 转换的依据时，才按[转换前确认](../../SKILL.md#转换前确认)询问一次并等待；已经确认过转换的同一游戏直接执行，无需再次确认。

> 本文件是 [Three.js 子 Skill](SKILL.md) 的精简可执行版。**不要一次性通读全部 30+ 篇参考文档，也不要花大量步数维护多份进度文档、快照或多余仪式**；按下面 5 步线性推进，仅在 `check` 或看图遇到具体报错时按需查 [threejs-r160.md](threejs-r160.md)、[threejs-recipes.md](threejs-recipes.md) 或 [threejs-badcases.md](threejs-badcases.md)。

新建移动 H5 首帧不等图，先画可点主体并调用 ready()。Feed <32 MiB，点击后只加载当前房间，详情 <64 MiB。颜色图和阴影边长 ≤1024。避免全屏半浮点双缓冲，每像素共 16 字节。PMREM 生成器复用至销毁，输出目标单独释放。仅整图颜色 UV 进入[批量压缩](../asset-optimization.md#颜色图清单)，法线、粗糙度、遮罩、打包通道和位移图保留原样。场景退出释放独占资源，共享资源等最后一个消费者退出。

## 5 步直通契约

> 严守主 Skill 规则 4 的**视觉保真底线与出图收口**：① 原版图只走 1 次 `scripts/intake-probe.py`，改后图统一走 CLI 内置无头自检（跨平台 `douyin-interact-bridge-cli preview ... --json --no-open --port 0 --selftest-browser auto --evidence`，macOS/Linux 亦可用 `web-preview.sh selftest --evidence`；调试传 `--dpr 1`，最终 ZIP 跑 `--dpr both`），**严禁手写 CDP / Playwright 拍图脚本或 `nohup`+`sleep` 轮询**；② **视觉还原优先、绝不无证据提前降画质**：原版 3D 世界、着色器、PBR 材质、骨骼/武器子部件与实时 3D Feed 必须 1:1 原码直迁，**严禁**为“预防性优化”手写离线二进制烘焙器（如 `world.bin`）、批量将 PBR 降级为 `MeshPhongMaterial`、删第一人称手臂或把 3D Feed 退化成静态 2D 海报（详规见 [BC-14](threejs-badcases.md#bc-14)、[BC-17](threejs-badcases.md#bc-17)）。

### Step 1：原版基准取证（1 条命令）
1. 运行 `python3 <skill 绝对路径>/scripts/intake-probe.py <原版网址> --out <工程外目录>/intake --timeout 15`（准入已跑过则复用），**亲自读取 `orig.png`**，确认主体、贴图色彩、光影、操作与音频后再拉取源码与资产。

### Step 2：原源码与真实贴图 1:1 直迁（严禁预防性重写/烘焙改写/降级材质）
复用准入时同版源码的首次 `check --json` 报告。一次列出版本、API 差异、音频和首屏就绪等阻断项，按依赖顺序一并处理后再复查。没有改动时不为同一条错误重复执行检查。

1. 锁定本地 **`three@0.160.1`**，禁止 CDN 外链；基于原源码、原始 `.glb`/贴图/关卡数据、程序化世界算法与自定义着色器（含 `ShaderMaterial`/`InstancedBufferAttribute`）直接移植（TS/Vite/ESM 可用 `esbuild` 编译后适配），**严禁**以“原工程版本高于 r160 / 有后处理 / 可能卡顿”为由重写简化版、删模型部件（如第一人称手臂/武器）、把 3D Feed 退化成静态海报，或手写离线二进制序列化器（如 `world.bin`）替换原程序化世界生成（不仅极易写错 `InstancedBufferAttribute`/量化编码导致全场景变色毁模，还会让包体暴涨数倍反拖慢真机冷启）。
2. **完整保留真实贴图与材质（绝不白模/黑屏/塑料感，且文字清晰）**：`.glb` 内嵌 `.webp` 必须离线转码为压缩 `.jpg`/`.png` 并保持 `baseColorTexture` 完整绑定（严禁剥离贴图变纯白模）；原版 `MeshStandardMaterial`/`MeshPhysicalMaterial`/自定义 `ShaderMaterial` 与光照原样保留，**严禁编写 `material-lite` 批量替换为 `MeshPhongMaterial` 或清除 `customDepthMaterial`**；只有单张贴图实测极大（如 `> 2048` 或导致包体超限）时才按需离线压缩，不无条件降分；UI 文字与 HUD 叠层始终保持清晰绘制。
3. 移动端 Feed 和详情页可分别选择横屏或竖屏，迁移时默认保留原作方向。**拆出 `scenes/feed.js`（仅点按、立即可玩）与 `scenes/detail.js`（完整玩法）**，共享同一块主 WebGL 画布（严禁对主画布调用 `getContext('2d')`，否则报 `h5.canvas-context-conflict` / `perf.three-main-canvas-2d-mix` 锁死主画布），遵守 `safeArea`/`avoidAreas` 并按[主入口规则](../container.md#32-按钮与主入口)接入详情（外竖默认自绘、外横必须常驻平台主按钮），初始化严禁空 `try/catch` 吞错。
   - **全屏居中与安全区避让（Feed 与详情页统一）**：画布、3D 世界与菜单背景铺满 100% 当前内容视口（严禁画中画内容框或上下纯黑条）；**视觉保真优先于居中调整**，3D 相机与全部 2D HUD（标题、提示气泡、任务条、卡片、菜单）均保持水平居中，禁止用 `camera.setViewOffset` 或非对称避让区把整屏画面拉偏（横宽型可交互 3D 棋盘优先拉远相机使其落在对称安全宽内）。统一通过 `dy.watchSafeArea(listener)` 订阅安全区（退出时 `unsubscribe()`），无快照时按 `scene` 对称兜底（Feed：`side 20% / top 15% / bottom 75%`；详情：`side 12% / top 15% / bottom 90%`）；每个 UI 与点击/滑动按钮按自身 Y 区间扣掉相交 `avoidAreas`（留 `8px` 间距）后取对称安全宽 `maxW = 2 * min(cx - sL, sR - cx)` 居中放置（宽按钮宽度不超过 `maxW` 即可避免擦碰右侧图标；被挤窄到不足可读宽度时再上移出避让带），顶部角落图标遵守 `safeArea.top`，底部控件与平台「进入详情」或自绘主入口留出清晰间距且不遮挡 3D 主体。
   - **横屏 Feed 防遮挡**：按当前安全区和避让区先给游戏按钮及命中区留足空间，再用剩余高度排标题和说明。放不下时收紧间距、适当缩小标题，保留可读的说明。视口变矮或安全区变化后，检查各行文字和按钮互不重叠，绘制与命中区一致。
4. **操控与多点触控闭环硬约束（杜绝真机点不中/卡死）**：
   - 统一复用模板 `pointer-coordinates.js` 的 `pointerToCanvasUV(e, canvas)`；**按钮绘制与命中检测必须读取同一份布局矩形数组**，竖屏控件优先相对 `safeArea` 对齐。
   - **多点触控按 `pointerId` 独立映射**（摇杆、拖屏视角、油门/转向、开火/跳跃各自跟踪独立 `pointerId`）；清理 `requestPointerLock`；`pointerdown`/`pointerup` 与 `click` 严禁对同一按钮重复触发；核对方向键箭头朝向与逻辑一致（左 `<` / 右 `>`）。
5. **WebGL2 `CanvasTexture`、切页往返与防黑屏硬约束**：
   - **2D HUD 叠层（防冻结/防拉伸/防发糊/防 `toDataURL` 卡顿/防安全区错位缓存）**：2D HUD 仅画在独立离屏 `document.createElement('canvas')` + `CanvasTexture`，**优先按当前视口与渲染像素比对齐尺寸**（`Math.round(w * ratio) × Math.round(h * ratio)`，仅在实际像素尺寸变化时先 `oldTex.dispose()` 再重建 `CanvasTexture`，并设 `generateMipmaps = false`、`minFilter = LinearFilter`；**严禁把竖屏固定尺寸 `720×1560` 直接套进横屏导致横向等效 DPR `< 1x` 发糊**，也不要每帧大半径 `shadowBlur`）；**严禁使用 `hudCanvas.toDataURL()` → `Image.src` 上传 HUD**（触发 `perf.three-canvas-todataurl` 并致严重卡顿降画质）；**若对 `drawHud` 做 `lastHudKey` 去重/节流，缓存键必须包含 `layoutRev` 且每次 `layout()` / `watchSafeArea` 必须清空 `lastHudKey` 与待发节流帧**（防真机异步 `onSafeAreaChange` 被跳过导致按钮停留在旧安全区）；HUD 叠层必须用 **`OrthographicCamera(-1, 1, 1, -1, 0.1, 10)` + `PlaneGeometry(2, 2)`**（严禁用 `PerspectiveCamera` 叠加 HUD 导致横向拉伸裁切）；建议规范 `material.name` 为纯字母/数字/下划线（适配层已内置 `SHADER_NAME` 清洗与 Android/iOS Krypton WebGL2 归一化）。
   - **触控时保持完整帧**：持续渲染的场景与 HUD 共用 WebGL 画布时，按下或按住期间不要中断主循环。输入回调更新状态，由主循环在同一帧先画场景再叠加 HUD，避免松手时单独画 HUD 导致背景闪黑。保留后台暂停，恢复时不把暂停时长计入降帧判断。
   - **切页往返不黑屏（`Detail → Feed → Detail` / 前后台恢复）**：`dy.onLifecycleChange(s)` 无论 `s.visible` 为真或假都先记录目标 `scene`；`s.visible` 从 `false` 回到 `true` 时**必须显式重启 `scheduleFrame()` / `requestAnimationFrame` 并立即绘制一帧**；隐藏态只暂停不销毁 `WebGLRenderer`，`pagehide` 须检查 `if (event && event.persisted) return;` 才释放；监听 `webglcontextlost` / `webglcontextrestored`。
   - **先出画、离开就释放**：首帧不 `await` 模型、贴图、字体和存档，先用底色和简单几何体出画并调用 `ready()`；首屏用不到的素材放 `detail/assets/`。离开详情时对详情 `group` 调用 `disposeHierarchy` 并置空引用，再调用 `dy.disposePlatform({ sceneOnly: true })`；进度存在共享状态里，再次进入时重建。两个场景共用的贴图标 `{ scope: 'global' }`。见[加载与内存规则](../performance.md#加载先出画再加载)；
   - **3D 相机防穿模/NaN 黑屏**：首帧渲染前先执行一次世界/角色 `update` 再摆相机；第三人称跟随相机保证最小水平安全距、限制地面与竞技场硬边界、遇 `NaN/Inf` 回退安全位姿。
6. 将原音频和合成音离线转为 44.1 kHz MP3，切后台暂停、回前台恢复。**每种音效复用 2–3 个播放器**，重播用 `currentTime = 0` 或 `seek(0)`。禁止每次触发都调用 `new Audio()` 或 `createInnerAudioContext()`（清零 `perf.audio-unpooled-new`）。

### Step 3：分层 GPU 预算与按实测调优（零画质损失优先，严禁误伤流畅场景；见 [BC-13](threejs-badcases.md#bc-13)～[BC-17](threejs-badcases.md#bc-17)）
1. **第一层：零画质损失的通用安全基线（所有项目必做）**：
   - 默认 **`renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))`**，严禁未封顶或 `≥ 2`；仅当实测持续 `< 30 FPS`（均帧 `> 33ms`）时温和单向降至不低于 `1.0`（不降到 `0.62×` 发糊，严禁反复抖动重建 RenderTarget）。**严禁为了绕过 MSAA 或后处理告警而把原游戏的 `quality` / 画质预设默认改为 `"low"`**（原游戏 `quality: "low"` 常连带把 `basePixelRatio` 锁死在 `1.0` 甚至叠加 `adaptive` 砍到 `0.65×` 导致竖屏全屏发糊）；若原引擎自带 `adaptive` 动态分辨率，须核查并托底实际 `pixelRatio * scale >= 1.0`。
   - 关闭离屏 `WebGLRenderTarget` MSAA 时**只定点修改 `samples: 0`**（不要用降整档画质来间接触发 `samples: 0`）；阴影贴图封顶 `≤ 1024`；切场显式 `dispose()` `depthTexture` 与旧缓冲；自定义 GLSL 阴影采样器声明 `highp`（`uniform highp sampler2DShadow`）且片段着色器声明 `precision highp float;`；**自定义 GLSL 着色器严禁对数组使用动态下标（含循环变量 `i` / `i+1`），所有 GLSL 数组访问一律使用编译期常量下标（小数组改常量 `if` 选择器，大数组改 `DataTexture`，见 [BC-18](threejs-badcases.md#bc-18)）**。
2. **第二层：仅当实测确实慢/卡时才做的最小侵入调优（无证据绝不提前砍画质）**：
   - **原版程序化世界/初始化若 `< 1.5s` 直接复用原逻辑**；仅当实测单帧构建 **`> 1.5s`** 时，在**原构建函数内部按阶段分帧 `yield`（每帧 ~6–8ms）**，先呈现首屏近景再在后台几帧内补全远景，**绝不自造离线二进制格式（`world.bin`）替换原生成算法**。
   - 仅当**实测真机/预览明显掉帧（`< 30 FPS`）或百万级三角面过载**时，按真机真实 GPU 瓶颈从低感知开销依次调优：① 先关闭大批量 `InstancedMesh` 冗余 `castShadow` 并将阴影改为 `shadowMap.autoUpdate = false` 每 `4–10` 帧更新；② 过密实时镜面/反射 Pass 降频或降分；③ 确实造成长阻塞/掉帧的同步 `PMREMGenerator.fromScene()`、`renderer.compile()`、重型多 Pass 后处理（`EffectComposer`/`UnrealBloomPass`/`SSAOPass`）或高步数体积光才延迟/轻量替代。**不卡的场景严禁无条件砍半植被、降贴图或删后处理/PBR 材质。**
3. **加载进度条门槛（按需展示，不遮挡秒开场景）**：仅当详情分包拉取、大资源解码或世界构建**真实耗时 `> 1.5s`** 且会出现黑屏等待时，切入后第 1 帧立即绘制非黑氛围背景 + 可见进度条（0%→100% + 失败可点「重试」）；本身 `< 1.5s` 秒开的场景不要在已出画的 3D 画面上强叠进度条。严禁 `await renderer.compileAsync()` 与 `HalfFloatType`/`DepthTexture` MSAA。

### Step 4：静态校验与用例准备
1. 运行 `douyin-interact-bridge-cli check <工程> --json`，有错误时修复后复查，同一问题修复两轮仍失败就停下并报告。确认 `errors == 0`（含 `h5.canvas-context-conflict`），并按以下两级处理告警：
   - **必须清零（硬故障/黑屏/泄漏类）**：`three.*`、`container.*`、`common.runtime-audio`、`compat.three-compile-async`、`ios.dynamic-uniform-index`，以及 `perf.main-package-size`、`perf.three-uncapped-dpr`、`perf.three-main-canvas-2d-mix`、`perf.three-canvas-texture-resize`、`perf.three-canvas-todataurl`、`perf.three-msaa-render-target`、`perf.three-glsl-shadow-precision`、`perf.audio-unpooled-new`、`perf.three-lifecycle-pause-no-resume`、`perf.three-dispose-on-pagehide`。
   - **按实测取舍（性能提示类，严禁为清零而毁画质）**：`perf.three-postprocessing-chain`、`perf.three-sync-pmrem`、`perf.three-sync-compile`、`perf.three-large-shadow-map`、`perf.three-canvas-texture-mipmap` 等；流畅不阻塞的场景保留原版效果即可，**绝不要为了把这类提示告警压成 0 而删除原版光影/着色器或改写离线二进制**。
2. 编写贴合本作品真实交互的 `actions.json`（放在工程外如 `verification/actions.json`，覆盖「Feed 点按 → 切入详情（外竖自绘入口单独写 `"expect": { "scene": "detail" }`，勿与 `region_change` 混写）→ 核心操控 `region_change` 校验 → 切回 Feed 恢复」）；仅在排错迭代时对目录跑 `--dpr 1` 快速校准热区（最多 3 轮），常规交付直接进 Step 5 对最终 ZIP 一次完成终验：
   ```bash
   # 仅排错迭代时对目录跑 --dpr 1；常规 check 0 错后直接进 Step 5 pack 并对最终 ZIP 一次完成双 DPR 终验
   # Windows/macOS/Linux 通用（macOS/Linux 亦可用 web-preview.sh selftest）：
   douyin-interact-bridge-cli preview <工程> --json --no-open --port 0 --selftest-browser auto --scene feed --dpr 1 --actions <工程外目录>/actions.json --evidence <工程外目录>/feed-shots
   ```

### Step 5：候选 ZIP 双 DPR 同包终验与视觉对照
1. 确认临时脚本与截图均在打包目录外，执行 `douyin-interact-bridge-cli pack <工程> --out <目标ZIP> --json`。
2. **必跑终包双 DPR 终验（不可跳过）**：对最终 ZIP 执行完整双 DPR 终验（Windows/macOS/Linux 通用 `douyin-interact-bridge-cli preview <目标ZIP> --json --no-open --port 0 --selftest-browser auto --scene feed --dpr both --actions <工程外目录>/actions.json --evidence <工程外目录>/zip-feed` 与 `--scene detail --dpr 1 --evidence <工程外目录>/zip-detail`；macOS/Linux 亦可用 `web-preview.sh selftest`），确认 `dpr_layout_mismatch: false`。
3. **视觉保真与居中硬门禁（亲自读取同一 ZIP 的截图并与 `orig.png` 逐项比对）**：绝不盲信 JSON `ok: true`，必须亲自读取本次 ZIP 产出的 Feed/Detail 截图并对照 `orig.png` 核对：**双场景画布与菜单/3D 世界铺满 100% 当前视口（无画中画内容框、无上下纯黑条）、主色调与光影氛围一致、3D 建筑/地形/植被/骨骼人物与第一人称手部完整无缺失（非白模、无错色块、无塑料感）、标题/提示气泡/卡片/菜单等全部展示 UI 与点击/滑动按钮在视觉保真前提下居中不左偏、文字不乱码、按钮不拉伸、与底部自绘主入口或平台主按钮留出清晰间距且不遮挡 3D 主体、操控反馈符合预期**。全部通过后将该 ZIP 作为保底包，无需重新打包；若发现明显走样须立即回退定位，修改产物后必须重新校验、打包并对新包终验。
