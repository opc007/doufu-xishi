# 存量互动内容转换

先按[转换入口检查](conversion-intake.md)得出准入结论。用户仅要求准入检查时直接交付结论。标准抖音小游戏产物若需继续处理，进入[校验与预览](../SKILL.md#4-每写完一版就校验跑模拟器)。

## API 校验结果

`check`、`pack`、`upload` 的 JSON 共用 `api_compatibility`：`failed` 先修复确定性违规或启动错误；`requires_review` 逐项核对动态访问、降级路径及覆盖缺口；`passed` 仅表示本次检查与启动采样通过。原有 `ok` 和退出码规则保留，复核提示不会自动变成硬错误。

共享合同以仓库 `sdk/policy/` 为唯一维护入口，报告中的 `api_policy_version`、`policy_sha256` 可与 Web 模拟器对账。未知成员不会因浏览器存在实现而放行；H5 专用补偿、空实现和可信引擎路径各自保留边界。当前互动内容兼容基线未开放 WebGPU，不能将此结论推断为所有客户端都没有该接口。

普通 JavaScript 与 H5 默认运行 Node 启动采样；缺少 Node、无法识别的旧启动器或专用引擎会明确标出未覆盖部分。继续按所选转换路线采集 Feed、详情和返回 Feed 的浏览器证据。`device_validation: "not_verified"` 表示未进行目标移动真机验收，不能仅凭 `ok: true` 宣称完整玩法和真机兼容通过。

## 转换分发

入口校验放行并确定路线后，按下文原有流程完成原版基准和首次 `check` 摸底。若该游戏此前尚未确认过转换且没有已完成 CLI 转换的依据，在“检查原版工程”和“转换工程”之间按主 Skill 的[转换前确认](../SKILL.md#转换前确认)询问一次；**已经确认过转换的同一游戏无需再次确认**，直接按入口结论按需加载以下两个并列子 Skill 之一继续。两条路线均接收原始输入、准入结论、路线依据、原版试玩证据和已有用户决定，按下文的共用流程完成改写、校验和交付。

| 转换路线 | 按需加载的子 Skill | 路线要求 |
|---|---|---|
| Three.js 转换 | [Three.js 快速直通轨](threejs/fast-track.md)（推荐优先） / [Three.js 子 Skill](threejs/SKILL.md) | 严禁从零重写，先看原版截图对照；按 r160、白名单与安卓 GPU 预算直迁，先出功能保底 ZIP。 |
| Canvas 2D 转换 | [Canvas 2D 快速转换](canvas2d/fast-track.md) / [Canvas 2D 子 Skill](canvas2d/SKILL.md) | 按 Canvas 2D 和 `dy` 宿主要求改写渲染与宿主接入，逐文件核对并校验最终 ZIP 的验收证据。 |

功能搬运验收通过后先留存功能保底 ZIP。打包超限时保留可运行源码锚点，再按[离线素材优化](asset-optimization.md)与 [resources.md](resources.md) 收敛包体。运行热点按所选路线的采样证据做单点定向调优。**Canvas 2D 路线从探针到交付使用本地静态校验和无头 Web 模拟器**，首屏和媒体按[子 Skill](canvas2d/SKILL.md)执行。

## 原则

| 原则 | 意思 |
|---|---|
| 拆小步 + 用到再加载 | 按需读取对应子 Skill，避免一次性通读全部长手册造成指令过载 |
| 严禁从零重写简化版 | 必须直接基于原源码、原始 3D/2D 资产、着色器与音频移植；禁止以版本或性能顾虑为由改写成简陋方块/替代场景 |
| 先看原版 + 亲自看图验收 | 动手前无头截取并亲自读取原版关键帧；`selftest` 后绝不盲信 JSON `ok: true`，必须亲自读取 Feed/Detail 截图对照原版修复 |
| 沿已确定的路线改写 | 保留兼容的引擎和原玩法。走 Three.js 路线且原版关卡实际依赖 WebGPU 时，按[迁移流程](#webgpu--threejs-迁移)改用 Three.js 的 WebGL 2 渲染器 |
| 完整保留原互动内容 | 不删减关卡、页面、玩法、数值；不改玩法、不靠删功能过关 |
| 先出功能保底 ZIP 再调优 | 优先跑通并 `pack` 出功能完好的保底 ZIP 留底（有 Git 提交或工程外快照），再按需做资源压缩或性能调优，改坏一键还原 |
| 最终产物没有 DOM | 互动内容里没有网页：HTML 元素、CSS 都不显示，运行时不能依赖它们 |
| Feed、详情页拆成两个场景文件 | 什么引擎都拆（[container.md](container.md)「两个场景文件」）：原来的完整玩法一般归详情页场景，Feed 场景做只用点按就能玩的一段；共用的规则和进度放共享模块 |
| 按产物标准交付 | 产物、目录、校验都照对应引擎的写法文件和 [container.md](container.md) |
| 卡住就问 | 缺源码、缺素材、和容器规范冲突（如 Feed 必须依赖滑动的玩法）时问用户，不自己决定 |
| 没验证的写出来 | 模拟器里试不了的（排行榜、分享、手机上的性能），交付时列明 |

剔除第三方 SDK 不算删减内容；但它连着玩法（比如看广告换道具）时，怎么处理要问用户。

如果原互动内容需要玩家录入自由文本，在玩法清单中标出对应流程，与用户确认替代方案后再改。例如，将昵称输入框改为点选预设名称。这条规则适用于网页输入框及各类游戏引擎的文本编辑控件。

## 六步

开始前按[移动端制作与转换范围](publishing-target.md)核对用户目标，只执行移动端转换，默认保留原作方向，不展示其他发布端选项。横版项目需要改变布局或操作时，先确认具体适配方案，再执行下列步骤。

| 步 | 做什么 | 产出 |
|---|---|---|
| 1. 补齐原互动内容基准 | 复用准入检查的原版无头试玩记录。按需在同一原版环境补测，并核对素材、音视频、离线混音或音轨生成脚本和外部依赖，把页面、玩法、流程和设置列成验收清单。记录未验证项。 | 原互动内容的验收清单（截图、操作记录、音频清单） |
| 2. 检查原版工程 | 按已确定的转换路线准备工程。存量 H5 在改写前执行[首次 check](#存量-h5-先-check-再改写)，记录 DOM、第三方 SDK 和容器规范相关问题；若该游戏尚未确认过转换，检查后按[转换前确认](../SKILL.md#转换前确认)询问一次，同意后进入第 3 步（已经确认过转换的同一游戏直接进入第 3 步，无需再次确认） | 首次检查结果、要处理的问题与用户确认 |
| 3. 转换工程 | 按[整体策略](#转换工程整体策略)推进。先截取并查看原版基准截图、按需轻装留底，再加载对应子 Skill。直接基于原源码与资产迁移，拆分 Feed 和详情两场景文件，按对应路线落实首屏加载与渲染要求。用 `check` 和带像素门禁的无头自检对照原版，以已验收的 ZIP 作为功能保底。 | 原版视觉基准、功能保底 ZIP、能通过 `check` 与视觉验收的工程或产物 |
| 4. 接 SDK 和公共能力 | 输入事件、坐标和屏幕适配、安全区、声音、生命周期、首屏就绪（[sdk.md](sdk.md)）；平台差异集中在一层，互动内容代码少改 | 适配好的工程 |
| 5. 模拟器对照原互动内容 | 迁移验收按[规则 4](../SKILL.md#4-每写完一版就校验跑模拟器)完成[完整无头自检](preview-selftest.md#无头自检分级)：按原版功能清单执行双 DPR 操作用例及往返、独立详情冷启动，核对首帧、日志、运行错误和进度，并用无头截图与原版对照。开发中的局部修改先针对性检查，最终补齐完整覆盖。只有用户明确要求预览或调试时，才按[可见预览](preview-selftest.md#可见预览)打开浏览器，并提供可重新打开的入口。 | 每一项通过、不通过或未验证 |
| 6. 校验与交付 | 校验和无头自检全部通过后，用 `preview --no-open` [保留预览会话](preview-selftest.md#保留预览会话)。按[完成交付](delivery.md)汇报核心工作、提供入口和验证报告，再解释 Feed 沉浸流与详情页；保留下方转换说明。用户要求上传时执行 `upload` 并等待平台处理成功。用户明确要求发布后再 `publish`（SKILL.md 规则 7）。 | 转换说明、验证报告、模拟器入口、两种体验说明 |

最小版本也要走完这六步：先让原互动内容的一条完整流程在模拟器里跑通，再补其余页面。

### 转换工程整体策略

在「转换工程」环节按以下节奏推进，做到**视觉锚定、原码直迁、先出保底 ZIP 再按需调优**：

- **动手前先看原版、轻装留底**：先无头截取至少 1 张原版核心画面并亲自查看，结合首次 `check --json` 锁定必须保留的视觉主体、音频与不兼容 API；有 Git 时做基线提交（无 Git 时可留干净目录快照），不要在动手前把大量时间消耗在冗长建档上。
- **原源码直迁、严禁从零重写**：按确定路线**按需加载** [Three.js 快速直通轨](threejs/fast-track.md) / [Three.js 子 Skill](threejs/SKILL.md) 或 [Canvas 2D 子 Skill](canvas2d/SKILL.md)，直接移植原源码与全部核心资产（`.glb`/贴图/着色器/音频），拆分 `scenes/feed.js` 与 `scenes/detail.js`。Three.js 按快速直通轨落实移动端 GPU 与首屏预算，Canvas 2D 按子 Skill 验证首屏加载和影片路线。
- **像素门禁与功能保底 ZIP**：通过 `check --json` 和 CLI 内置无头自检（跨平台直接 `douyin-interact-bridge-cli preview ... --selftest-browser auto`，macOS/Linux 亦可用 `web-preview.sh selftest`），核对像素门禁及运行错误，**亲自查看 Feed 和详情截图并对照原版**。Canvas 2D 用同一份候选 ZIP 完成验收。通过后保存功能保底 ZIP。
- **按需定向压缩与调优**：对已识别的包体超限或运行热点，基于最近的可运行锚点做单点调整并用原场景复测。Canvas 2D 对比实际 ZIP 和同条件模拟器数据。发现回归立即回退锚点。
- **问题回流与目录洁净**：经复现的单点问题沉淀至对应 `badcases.md`，共性问题回流修进 CLI 适配、检查规则与白名单；所有留底快照、对比包与验收截图均放在互动内容打包目录之外，禁止打入互动内容 ZIP。

## 存量 H5：先 check 再改写

准入放行后先按原流程检查原版；首次 `check` 完成后、改写适配前，按主 Skill 核对该游戏已有转换同意或已完成转换的依据，仅缺少依据时询问一次。

1. 找到原版的可运行 Web 目录。已有 `index.html` 的静态互动内容直接使用该目录。需要构建的项目先按上游说明构建或导出 Web，使用包含 `index.html` 的输出目录。
2. 在修改互动内容适配代码之前，运行 `douyin-interact-bridge-cli check <原版Web目录> --json`，记录本次的 `errors`、`warnings` 和 `product`。
3. 结合无头浏览器的原版记录和首次 `check` 定位渲染与 DOM 依赖，按[转换前确认](../SKILL.md#转换前确认)核对已有同意或已完成转换的依据；已有依据时直接继续改写适配，否则询问一次并等待用户同意。走 Three.js 路线且依赖 WebGPU 时，按下面的迁移流程处理。业务运行依赖真实 DOM 时，按已确定路线完成 [DOM → Canvas 迁移](dom-to-canvas.md)。重新构建改写后的 H5，再运行 `check --json`、完整无头自检和 `pack`；后续局部修改按[自检分级](preview-selftest.md#无头自检分级)选择针对性用例。

存量 H5 转换只调整绘制、输入和宿主接入等技术实现。以原版素材、UI、文案、动效、操作和玩法设定为准。Feed 与详情的场景拆分、输入、进度接续、安全区、Ready 和双场景预览，沿用新互动内容的 [Skill 规则 2、4](../SKILL.md#规则)和 [容器实现指导](container.md#sdk-implementation)。适用的技术改法见下表。原界面或操作与容器规则有冲突时，先找等效实现。需要改变可见界面、手势或功能时，说明具体差异和影响，经用户确认后再改。

## 转换时处理详情入口

按[主入口规则](container.md#32-按钮与主入口)确定模式：
- **外竖里竖／外竖里横（Feed 竖屏）**：默认接入自绘详情入口（`customDetailEntryButton: true` + `dy.enterDetail()`），也允许按需求把全部内容放在 Feed（不放自定义按钮也不显示平台主按钮）。
- **外横里竖／外横里横（Feed 横屏）**：必须使用平台主按钮，不允许自定义（`customDetailEntryButton: false`，禁止 `dy.enterDetail()`）。

| 原版输入 | 转换方式 |
| --- | --- |
| Feed 竖屏且无详情入口 | 默认在 Feed 安全区补一个自绘按钮（`customDetailEntryButton: true` + `dy.enterDetail()`），复用原游戏的按钮材质、字体、配色与动效，并结合原游戏题材拟定有吸引力的行动号召文案（如「继续闯关」「进入完整模式」「开启横屏挑战」等，不机械写死「进入详情」）；若玩法适合纯 Feed 闭环，也可将内容全放 Feed 不设详情按钮。 |
| Feed 横屏（外横里竖／外横里横） | 必须使用平台主按钮（`customDetailEntryButton: false`），不绘制自定义详情入口，也不调用 `dy.enterDetail()`。 |
| 已有首屏主按钮（「Play」「Start」「开始」「继续」等） | **Feed 竖屏优先就地取材**：若原游戏首屏已有唯一主开始按钮（如 `Play` / `Start`），优先直接复用该按钮的原版位置、形状、配色与字体接入 `dy.enterDetail()` 作为进入详情主入口（可按需中文化或微调为贴合题材的行动号召文案），避免另画一个风格割裂的新按钮或双按钮堆叠；仅当该按钮必须在 Feed 局内承担其他交互功能时，才沿用原游戏同一套 UI 视觉风格另放自绘入口。Feed 横屏则保留局内功能，详情入口统一走平台主按钮。 |
| 有可映射到作品详情的入口 | Feed 竖屏直接就地复用原按钮位置、外观与反馈接入 `dy.enterDetail()`；Feed 横屏改由平台主按钮承接。 |
| 已有抖音标准产物 | 直通校验和预览，沿用产物已有入口。只有明确要求切换时才从源码调整。 |

为按钮留出安全区时优先使用原布局留白。首次 `check` 用于摸底，按钮适配在源码阶段完成。

## WebGPU → Three.js 迁移

互动内容 H5 运行环境没有 `navigator.gpu` 或 `webgpu` 绘图上下文。CLI 会对可静态识别的 WebGPU 初始化报 `h5.webgpu`。若初始化隐藏在第三方库、远程脚本或打包产物中，用原版运行记录和源码确认实际渲染路径。只做能力探测或声明离屏 2D 画布的代码不足以判断主渲染器。

1. **在独立的迁移目录复用原代码。** 以包含 `index.html` 的可运行版本为基线，记录首屏、镜头、输入、核心流程及状态。抽离可复用的互动内容规则、物理、时序、关卡、网格和素材。把原始 WebGPU 入口保留在迁移工程目录之外。
2. **用 `WebGLRenderer` 替换渲染层，完成迁移。** 用 `template --engine threejs` 生成参考模板，按 [Three.js 产物标准](threejs/threejs.md) 与 [性能数据](performance-data.md) 建工程。已有 Three.js 场景可以复用适用的对象、几何、相机和材质。直接使用 WebGPU 的工程可以把顶点、法线、颜色和索引接进 `BufferGeometry`，按场景重接灯光、材质和后处理。自定义 WGSL 用 WebGL 2 支持的 GLSL 或等效材质实现。依赖计算着色器时，查清输出用途，按场景选择 CPU 计算、离线烘焙或 WebGL 绘制通道。运行入口使用 `WebGLRenderer`，原有 WebGPU 初始化、计算管线及 Three.js `WebGPURenderer` 的回退模式都不进入产物。
   - 对照实际设备能力和性能采样，评估场景资源与渲染负载；如需简化可见效果，先与用户确认具体差异。
   - 保留启动异常信息，并按容器规范处理 Ready 时机。
3. **接回标准 H5 流程。** 在同一屏幕画布绘制 3D 与 HUD（独立离屏 2D 画布 `CanvasTexture`，禁止对主画布调 `getContext('2d')`），有 DOM 依赖时完成画布化。按容器规范分离 Feed 点按和详情触控，保留可接续的进度，接好安全区及首屏就绪（云存档使用 `dy.loadArchive()` / `dy.saveArchive()`）。迁移后的 H5 依次执行 `check --json`、完整无头自检、对照原版实际操作及 `pack --json`。至少核对核心玩法、首屏和场景切换；真机 WebGL 2 兼容性和性能按实测结果列明。

## H5 的写法映射

CLI 的适配层补了互动内容常用的浏览器全局（`window`、`document`、`requestAnimationFrame`、`Image`、`Audio`、`fetch`、触摸事件等），这些不用改。所有已有的进度持久化调用都改用 [dy 云存档](dy.md)。其余需要适配的能力如下。

| 原来的写法 | 互动内容里 | 改成 |
|---|---|---|
| HTML 元素做界面（div、button、菜单、弹窗）、CSS 排版 | 不显示，也点不到 | 画到画布里，见下面「界面是 HTML 的互动内容」 |
| 画布尺寸按页面元素算（`container.clientWidth`、`getBoundingClientRect()`、`ResizeObserver`） | 页面元素没有布局，尺寸是 0：画布 0×0，整屏黑（`check` 提醒 `h5.dom-size`，`preview --json` 报屏幕一直是同一种颜色） | 按 `window.innerWidth`、`innerHeight` 设画布和相机，窗口变化听 `resize` |
| CSS 做的效果：给画布加 `transform` 晃动、渐变遮罩、滤镜，DOM 做的光效 | 不显示 | 画布晃动改成相机微动；遮罩、光效画在界面层（2D 直接画，three.js 画在 CanvasTexture 上） |
| 原互动内容的弹窗、Toast（暂停框、结算框、排行榜框、提示条） | Feed 和详情页都不许业务弹窗、Toast、二级面板（[container.md](container.md)） | 提出符合容器规则的原位反馈或状态页方案，经用户确认后保留原内容与操作 |
| 实时合成和音效处理（振荡器、程序 PCM、滤波、压缩、混响等） | `check` 对源码中的静态可识别调用报告 `common.runtime-audio` 提醒，继续转换；最终产物仍含调用则报错，阻断打包和上传 | 按[离线音频转换](#离线音频与原仓库音轨转换)导出资源。运行时播放文件或已解码的文件缓冲 |
| 原互动内容自带的声音开关 | 详情页右下角是宿主的音乐开关，不能再做一个功能相同的 | 移除重复开关，遵循宿主的音乐开关和音量 |
| 原仓库音频靠离线脚本混音生成（如 `audio/` 含数十 MB 原始分轨 + `tools/audio.mjs` / `npm run audio` 生成 `.wav`，浏览器 `index.html` 自身静音） | `check` 提醒 `h5.unused-audio` / `h5.wav-audio`；直接留原始 `audio/` 可能超过[包体限制](checklist.md#最终产物)，直接删掉则转换产物完全无声 | 先运行原仓库离线混音脚本导出成片音轨，用 `ffmpeg` 压成单条轻量 MP3（如立体声 96–128 kbps，45 s 仅 ~540–720 KB），移出原始分轨和 `.wav`，再按下面「离线音频与原仓库音轨转换」接入运行时播放并同步时间轴与生命周期 |
| 界面里的符号（❮ ❯ ✦ 🐾 这类） | 参考模板的字体是常用字子集，没有 emoji 和装饰符号，显示成方框 | 换成字体里有的（◀ ▶ ★ ● ← → ↗ ∞ ×），或画成图形 |
| `innerHTML`、`textContent` 写文字 | 不显示 | Canvas 2D `fillText`；three.js 画在 CanvasTexture 上（原版拼给 `innerHTML` 的 `<span ...>`/`<b>` 等富文本须拆成纯文本或分段着色，严禁把 HTML 标签原样传给 `fillText`） |
| `document.write`、`document.writeln` | 不提供运行时兼容；可静态识别的使用在 `check` / 转换时阻止生成产物 | 脚本改成 HTML 中的静态 `<script src>` 或模块导入，交给转换器打包；可见内容改为 Canvas 绘制 |
| `<input>` 文本输入 | 没有 | 需要录入文字时，与用户确认可点选的替代交互 |
| `<link>` 引的站外样式、网络字体 | 不加载 | 字体文件放进包里，`FontFace` 加载 |
| 键盘、鼠标悬停、右键、指针锁定 | 互动内容玩法无法依赖这些输入 | 已通过准入的作品沿用原版等价触屏操作。原版仅支持键鼠时按入口规则拦截，不自动新增触摸映射或虚拟控件来取得准入。Feed 用点按，详情页可用触摸手势或虚拟摇杆 |
| Worker | 用不了 | 音轨合成移到构建前离线处理。其余计算可回到主线程分帧执行 |
| Base64 内联 WASM 库（如 `@dimforge/rapier3d-compat`） | 抖音真机 `TTWebAssembly` 仅支持加载包内独立 `.wasm` 文件，不能实例化内存/Base64 `ArrayBuffer`，且拖垮主包体积（`check` 提醒 `compat.wasm-inline`） | 高度场/胶囊体/圆柱/AABB 等轻量物理改用纯 JS 实现；确需 WASM 时提取独立 `.wasm` 放进 `detail/assets/`，在 `ready()` 之后通过 `fetch` + `WebAssembly.instantiate` 加载 |
| `gl.fenceSync`/`clientWaitSync` 启动预热轮询、`await renderer.compileAsync()` | 部分 Android/iOS 真机 WebGL2 驱动不支持或持续 `TIMEOUT_EXPIRED` / 并行编译卡住（`check` 提醒 `compat.webgl-fence-sync`、`compat.three-compile-async`） | 移除启动前 GPU fence 轮询和阻塞式 `compileAsync`，先同步画轻量首帧并调用 `ready()`；重场景在 `ready()` 后分帧加载且 `.catch()` 必须有降级退出加载态 |
| `.webp` 图片或贴图（含 glTF 的 `EXT_texture_webp`） | 平台打包 `.pkg` 会静默剔除 `.webp`，真机端加载失败 | 全部转为 `.png`（不透明大图可转 `.jpg`），删掉原 `.webp` 并同步更新代码及 `.gltf` 引用（移除 `EXT_texture_webp`） |
| `Path2D`（含 `new Path2D(svgPath)`）与 `ctx.roundRect` | Android/iOS 原生 2D 宿主不自带 `Path2D`（旧版 CLI 仅放空占位，真机一调 `p.moveTo` 就抛 `TypeError` 卡死交互，而浏览器模拟器因自带 `Path2D` 不会报错） | 用新版 CLI 重新 `check`/`pack` 由 H5 适配层提供 `Path2D`（含 SVG 路径与 `fill`/`stroke`/`clip` 回放）及 `ctx.roundRect` 兜底；每帧动态粒子/动效路径仍建议优先直接用 `ctx.beginPath()` 系列绘制，静态路径只初始化建一次复用 |
| `img.complete` / `img.naturalWidth` / `img.naturalHeight` | 原生 `GameImage` 只保证 `width`/`height` 与 `onload`/`onerror`，旧版 CLI 适配层缺这些属性会导致控件不渲染或 `update()` 无限空转 | 用新版 CLI 重新 `check`/`pack` 由 H5 适配层补齐；同时在 `onload`/`onerror` 中更新加载状态，避免图片缺失时主循环停不下来 |
| `new ImageData(...)`、`ctx.measureText().actualBoundingBoxAscent/Descent` 与超大离屏 2D 画布（如 `512×8192`） | Android/iOS 原生宿主不自带全局 `ImageData`（旧版 CLI 仅放空占位，真机调 `putImageData` 直接抛 `TypeError`），且原生 `measureText()` 常只返回 `{ width }`（直接算 `actualBoundingBoxAscent + actualBoundingBoxDescent` 得 `NaN` 导致 `getImageData` 崩在首帧前）；Chrome 模拟器均自带完整实现不会报错。此外单边 > 4096 的离屏 2D 画布在真机易失败或 OOM | 升级 CLI 重新 `check`/`pack`（新版 H5 适配层已内置 `ImageData` 构造与 `putImageData` 宿主桥接、`measureText` 盒度量兜底及 WebGL 2 `ANGLE_instanced_arrays` 兼容）；业务代码读取 `actualBoundingBox*` 仍建议做 `Number.isFinite` 兜底，程序化贴图离屏画布单边控制在 ≤ 2048（严禁超过 4096）并复用画布，勿在 `getContext('webgl')` 开 `preserveDrawingBuffer: true` |
| 视频元素、`URL.createObjectURL`、内嵌贴图的 glb | 没有 | 序列帧；贴图单独放成图片文件 |
| 页面里有多块画布 | 只有第一块是屏幕 | 其余只当离屏画布 |
| WebSocket、Socket.IO、Colyseus 等联机连接或客户端依赖 | `check` 报错 `h5.socket` 并停止转换 | 选择离线版本。原玩法依赖联机时，先和用户确认改写方案 |
| `fetch`、`XMLHttpRequest` 等运行时网络请求 | `check` 对可识别的请求给出 `h5.runtime-network` 提醒 | 将静态素材放进包，单独检查依赖远程服务的流程 |
| 站外脚本、importmap 指向 CDN | `check` 时下载进包（单个不超过 8 MB） | 下载不到就把文件放进包里 |
| 横屏互动内容 | 存量游戏原为横屏默认外横里横，原为竖屏默认外竖里竖；主入口按[第 3.2 节](container.md#32-按钮与主入口)执行 | 保留原方向（默认外横里横；外横里竖／外横里横均须保持 `customDetailEntryButton: false`，常驻平台主按钮，禁止自绘与 `setBtnVisibility`）。如需外竖里横可声明 `openplay.json.feedOrientation: "portrait"`，此时默认使用自绘按钮。切页沿用同一实例与进度，按 SDK 实际视口和安全区重排布局与命中区。 |
| 靠双击、快速连击、拖动、滑动或长按才能玩 | Feed 只允许独立单击 | 与用户确认 Feed 中可通过独立单击完成的玩法。完整手势玩法按详情页规则承接，验证触摸区域和实际反馈。 |

`check` 根据可静态识别的代码给出错误和提醒，规则号见 [checklist.md](checklist.md)。运行行为通过模拟器对照原互动内容验收。

### 经典 jQuery 脚本

按原 HTML 顺序将 jQuery 及互动内容脚本打进互动内容的业务 JS。通过经典 `<script>` 加载的 jQuery 发行版在适配层窗口初始化，业务脚本的 `$` 和 `jQuery` 读取同一窗口属性。通过模块显式导入的依赖保留模块绑定。诸如 `$.extend` 的数据处理可以沿用，操作页面控件的逻辑和界面需要按下文迁到画布。

部分 jQuery 发行版在加载时检查节点复制及独立 HTML 文档，`check` 会通过 `h5.jquery-dom` 提醒这类启动风险。此时可用 JavaScript 替换实际用到的数据工具，并迁移可见控件后再验证。已能启动的版本也需要实测开局和操作。

### PixiJS 的经典脚本和主画布

通过经典 `<script>` 引入的 PixiJS 浏览器发行版可以使用 `PIXI` 或 `window.PIXI`。模块工程可以从 `pixi.js` 显式导入。若互动内容用 PixiJS 自动创建渲染画布，库的能力探测可能先占用主画布。可在 HTML 中声明首块画布，初始化 PixiJS 时把它传给 v4 或 v7 的 `view`，或 v8 的 `canvas`。

### Webpack 的 publicPath

对于通过经典 `<script src="…">` 加载的 Webpack 入口，转换器在脚本执行期间提供原脚本 URL，供 `output.publicPath: 'auto'` 推导资源路径。包内图片等资源保留相对目录。如果构建还依赖运行时插入 `<script>` 下载 JS 分块，可以将业务代码构建成单入口，或用 CLI 支持的模块分包方案。

### 离线音频与原仓库音轨转换

1. **核对原声**和触发点。检查音频文件、内嵌音轨、播放调用和离线混音脚本，结合 `check --json` 的 `common.runtime-audio`、`h5.unused-audio`、`h5.wav-audio`、`common.ogg-audio` 排查。转换时优先沿用原声，建议补齐缺少的 BGM 和交互音效。仅重打包时保留原设置。
2. **在构建前导出资源。** 优先沿用原合成器、电平、音色和混音设置，在工程外渲染输出。固定提示、脚步和枪声分别导出为短音效。固定时间轴（如原片只有离线混音脚本）用原脚本导出整条音轨。引擎声、风声和响应状态的背景音按原玩法选择有限的循环片段或强度档位，把所需滤波、混响、动态处理等烘进文件。变体无法保留明显的音色或玩法反馈时，先向用户说明差异并确认。编码为包内 44.1 kHz MP3，移出原始分轨、母带与离线脚本，保留素材的许可和署名。
3. **接入播放**时用引擎播放器、`new Audio()` 或解码后的包内文件。按[容器规则](container.md#可见性声音和同一互动内容只跑一局)播放 BGM，保留音效触发点、音量和循环。固定音轨的暂停、跳转和重播与原时间轴同步。
4. **复查最终包**时确认音频文件和引用有效，清除产物中的 `common.runtime-audio` 错误并复核其他提醒。按[验收清单](checklist.md#一局互动内容)检查 Feed 自动播放、音效、循环接缝、暂停恢复和切页。

### 缩放画布后的触摸坐标

统一复用模板 `pointer-coordinates.js`，使用标准 `PointerEvent` 的 `clientX/Y` 扣除 `canvas.getBoundingClientRect()` 的 `left/top` 后除以实际显示宽高得到比例坐标（**严禁读取非契约字段 `event.canvasX/Y`**，否则触发 `api.runtime-filtered`）。画面须铺满 100% 当前视口，不留纯黑边。

`h5.canvas-input-coordinates` 会警告 `canvasX / innerWidth`、画布像素直接除以来源不明的 `width` 等用法，以及部分直接用 `offsetX/Y` 或 `layerX/Y` 计算画布尺寸的表达式。转换保留业务公式，由开发者确认坐标单位。用 `--actions` 在 DPR 1、2 下点按按钮并观察预期反馈。

预览出画后点画面中心和边缘，检查命中或移动目标是否与原互动内容一致。只有实际复现时才报告点击偏移，并记录点击位置、显示坐标和换算后的画布坐标。

## 第三方 SDK 剔除清单

互动内容里只能用抖音的能力。先搜出来：

```bash
grep -rnE "adsbygoogle|adBreak|googletag|gtag\(|google-analytics|googletagmanager|PokiSDK|CrazyGames|gdsdk|YaGames|FBInstant|GameMonetize|_hmt|umeng|cnzz|firebase|window\.toy|toy-sdk|hdslb\.com|__TOY_PERF__|wx\.|qq\.|swan\.|tt\.|openplay" <工程目录> --include=*.js --include=*.html
```

| 类别 | 常见的 | 怎么处理 |
|---|---|---|
| 广告 | Google AdSense、H5 Games Ads（`adBreak`、`adConfig`）、IMA、AdMob、Unity Ads、穿山甲等 | 删掉脚本和调用，流程走「没有广告」的分支。激励视频连着奖励的，问用户：去掉入口，还是直接给 |
| B 站 Toy SDK | `window.toy`（`submitScore`、`getRankList`、`getCloudStorage`、`getAuthorRelation`、`navigate`、`setContainerMode` 等），脚本里动态插入 `https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js`。从 B 站下载的 `index.html` 开头还有发布页注入的性能探针（`window.__TOY_PERF__`）和「不在 iframe 里就跳回 B 站」的脚本（`if(window.self===window.top){window.location.replace(…bilibili.com…)}`） | 注入的两段脚本整段删掉（不是互动内容的代码，留着会在互动内容里跳走）。Toy 云存储改用 [dy 云存档](dy.md)；排行榜 `dy` 没有，问用户，常见做法是改成云档里的「我的记录」；关注 UP 主、投币解锁的内容问用户（直接给，还是去掉入口）；`navigate`、跳 B 站主页、视频的入口删掉；`setContainerMode` 横竖屏调用删掉，改为在 `openplay.json` 用 `orientation`（详情方向）和 `feedOrientation`（Feed 方向）声明。`check` 会提醒 `h5.third-party-sdk`、`h5.external-link` |
| 互动内容门户 SDK | Poki（`PokiSDK`）、CrazyGames、GameDistribution（`gdsdk`）、Yandex Games（`YaGames`）、GameMonetize、Facebook Instant Games（`FBInstant`） | 删掉 init、加载进度、广告、登录、存档调用；被它们挡住的开局（等 SDK ready 才开始）改成直接开始；跨次进度统一改用 [dy 云存档](dy.md)，跳过旧本地记录 |
| 统计和监控 | Google Analytics、`gtag`、GTM、百度统计（`_hmt`）、友盟、CNZZ、Firebase | 删掉 |
| 登录、支付、社交 | 第三方登录、微信 JSSDK、PayPal、Stripe 等 | 删掉；要等价能力时问用户，按 [sdk.md](sdk.md) 换 |
| 其他平台的接口、宿主的 `tt` | `wx.`、`qq.`、`swan.`、`tt.` | 换成 `dy` 里对应的接口（`.dy/dy.d.ts`，画布、图片、触摸、音频、振动大多同名）；`dy` 里没有的（登录、支付、排行榜、分享、系统信息等）问用户。产物里的 `tt` 是 `undefined`，留着不改会在运行时报错 |

删完再搜一遍，确认 `index.html` 里没有站外的 SDK 脚本，`check` 通过，并核对 `h5.third-party-sdk`、`h5.external-link`、`h5.remote-css` 等相关提醒的处理结果。原互动内容用 `localStorage` 存的最高分、关卡改成云档后，`h5.local-storage` 也会消失。

## 界面是 HTML 的互动内容

按 [DOM → Canvas 迁移](dom-to-canvas.md) 处理纯 DOM 互动内容、画布上的 HTML 界面，以及依赖 DOM 布局或事件的画布场景。换用 Canvas 绘制时，以原版运行画面和计算样式为准，逐页面、逐状态还原原 UI 的布局、控件样式和反馈。仅为已核实的宿主约束做必要适配。需要重排界面或改变可见样式时，按迁移规则记录差异并先取得用户确认。验收对照原版与转换产物的同状态截图。

## 详情物理分包

H5 工程在 `openplay.json` 声明 `"detailEntry": "scenes/detail.js"`，并从模块脚本动态 `import()` 该入口，即可生成 `detail/` 分包。把详情专属素材放在 `detail/assets/`，使用项目根相对路径。未声明时，`check` 默认把动态导入的代码合入 `dy-web-game.js`。按 [dy 分包与本地验证](dy-interactive.md) 核对产物和切页。

## 交付

转换验收完成后，按[完成交付](delivery.md)先汇报进展、核心工作和本地预览，再介绍 Feed 沉浸流（推荐沉浸流）与详情页，保留以下转换说明和验证报告。单项转换在成果交付后完成；当前请求还包含真机预览、调试、上传或发布时，按[当前请求分流](../SKILL.md#按当前请求选择任务)接续对应任务并报告结果。用户要自己到门户站手动上传时，用 `pack` 交付 ZIP。包里的 `appid` 是占位的 `testappId`，真实应用 ID 由 `upload` 写入，平台处理时也会改写。

**转换说明**：走的哪条路线；Feed 场景和详情页场景各是哪个文件、各放了哪些玩法；改了什么（替换的 DOM 界面、写法映射、换掉的接口）；剔除了哪些第三方 SDK，连着玩法的怎么处理的（用户怎么定的）。

**模拟器入口**。附上常驻预览进程输出的完整地址。进程存活期间，用户可以用同一地址重新打开页面。

**验证报告**：照第 1 步的验收清单逐项写「模拟器通过 / 不通过 / 没验证」。没验证的写明原因，比如「排行榜：模拟器里没有」「手机上的帧率：模拟器里看不出」。可以照这个格式：

```
原互动内容：<名字>（<引擎>，<来源>）　转换路线：<CLI 转换 / 引擎导出 / 产物复用>
预览首屏：<可交互 / 待验证>，首个可交互帧 <耗时> ms，运行错误 <条数>
| 验收项（页面、玩法、流程） | 结果 | 说明 |
|---|---|---|
| 开始页 → 开局 | 模拟器通过 | |
| 对局：拖动瞄准 | 改成点按 | Feed 不能拖动，用户同意改为点按瞄准 |
| 排行榜 | 没验证 | 模拟器里没有 |
| 安全区 | 模拟器通过 / 手机上待验证 | 左右避让变化时重排，实际框架热区投稿后在抖音里核验 |
```
