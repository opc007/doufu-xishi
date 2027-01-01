---
name: douyin-threejs-convert
description: 供抖音小站CLI的存量转换流程按需调用。接收已通过准入检查的 Three.js 工程，固定使用 Three.js r160 与 dy 宿主完成原码高保真移植、移动端 GPU 预算加固、画面/音频离线化、像素门禁与视觉对照验收及功能保底出包。
---

# Three.js 转换子 Skill

**执行前置：** 已完成准入且用户已同意该游戏的转换。仅在该游戏从未确认过转换且尚无已完成 CLI 转换的依据时，才按[转换前确认](../../SKILL.md#转换前确认)询问一次并等待；已经确认过转换的同一游戏直接执行，无需再次确认。

**优先遵循[主 Skill](../../SKILL.md)。** 登录与准入、容器规范、CLI 验收、上传与投稿均以主 Skill 为准。

> **高效直通推荐（尤其适用豆包 Auto 等快速模型与常规单轮转换）**：直接按精简单页 [Three.js 快速直通轨（fast-track.md）](fast-track.md) 的 5 步执行即可，**不要一口气通读全部参考长文档或维护多余建档/多轮编排**；仅在 `check` 报错或视觉排障时按需查阅下文附表。

## 4 条不可违背的工程铁律

1. **视觉保真第一，严禁预防性重写/降级（Fidelity First）**：必须以原工程源码、原始 3D/2D 资产（`.glb`/贴图/字体/关卡数据）、原程序化世界生成算法、原始 PBR/自定义着色器、骨骼角色/武器子部件与音频为蓝本 1:1 直接移植（TS/Vite/ESM 可用 `esbuild` 编译适配至 r160）。**绝对禁止**在缺乏实测卡顿证据时做预防性改写或降质：严禁改写简陋方块版、严禁手写离线二进制序列化器（如 `world.bin`）替换原程序化世界、严禁批量把 PBR 材质降为 `MeshPhongMaterial`、严禁删减原模型部件或把实时 3D Feed 退化成静态 2D 海报。
2. **先看原版截图 + 强制亲自看图对比（Visual Ground-Truth Loop）**：动手前必须无头截取至少 1 张原版核心画面并亲自读取；跑完 `web-preview.sh selftest` 后，**绝不能只看 JSON `ok: true`**，须同时核对 CLI 输出的 `selftest.visuals`（`non_black_ratio`、`luma_std`）与 `selftest.webgl_errors`，并**亲自读取** Feed 与 Detail 截图对照原版修复差异（颜色、主体轮廓、植被/建筑/人物完整度均须对齐，严禁带着走样画面或调试代码强行打包）；严禁在初始化中用空 `try/catch` 静默吞掉 WebGL/加载异常。
3. **分层 GPU 预算（零画质损失基线 + 按实测瓶颈最小侵入调优）**：主画布禁止混用 `2d` 与 `webgl`（`h5.canvas-context-conflict`）；渲染器像素比统一封顶 `≤ 1.5`（仅实测持续 `< 30 FPS` 时单向温和降至不低于 `1.0`，原引擎若含 `adaptive` 动态缩放须托底实际 `pixelRatio * scale >= 1.0`）；关闭离屏 `WebGLRenderTarget` MSAA 时**只定点改 `samples: 0`**，**严禁为了消除 MSAA/后处理告警而将原游戏 `quality` 预设改为 `"low"`**（常连带把分辨率锁死在 `1.0` 以下导致整体发糊）；阴影贴图 `≤ 1024`，自定义 GLSL 阴影采样器显式声明 `highp`（如 `uniform highp sampler2DShadow`）并声明 `precision highp float;`，**自定义 GLSL 着色器严禁使用动态下标访问数组（含循环变量 `i` / `i+1`），所有 GLSL 数组调用一律只用编译期常量下标（小数组写常量 `if` 选择器，大数组改 `DataTexture`，见 [BC-18](threejs-badcases.md#bc-18)）**。仅当实测初始化耗时 `> 1.5s` 时在原函数内按帧分片（不重写离线格式），仅当实测真机/预览明显阻塞或 `< 30 FPS` 时再按真实瓶颈做低视觉损失调优（如关闭大批量 `InstancedMesh` 冗余 `castShadow`、阴影降频更新、延迟/轻量替代重型 `PMREMGenerator`/`renderer.compile()`/多 Pass 后处理），不误伤原本流畅的场景。
4. **先出功能保底 ZIP，再按需压缩/调优**：优先在 `check` 0 错误后打候选 ZIP，通过双场景视觉对照及终验后留作保底包；仅当包体超限或真机确认瓶颈时再做离线资源压缩或定向优化。

通过 [Three.js 产物标准](threejs.md) 与 [Three.js 适配（固定 r160）](threejs-adapt.md) 按需查阅白名单、API 索引、改写配方和单点排障库。

## 入口交接

接收主 Skill / [存量转换流程](../convert.md) 在入口先检查产出的上下文，不重复做准入判断：

| 接收内容 | 用途 |
|---|---|
| 原始输入路径、准入结论与路线依据 | 确认核心渲染走 Three.js（含 WebGPU → Three.js WebGL 2 迁移动作），保留原版玩法与素材。 |
| 原版运行入口、原版核心截图与试玩基准 | 用于首屏、核心玩法、结算、画面与音频对照，防止改写中偷删玩法。 |
| 首次 `check --json` 报告 | 定位版本、外链、DOM、音频、API 差异与 `perf.three-*` 移动端 GPU 告警。 |
| 留底锚点（推荐 Git 初始提交或工程外目录快照） | 保证搬运过程中任一步改坏都能随时回退。 |
| 目标约束与用户已确认决策 | 移动端 Feed 和详情页各自的横竖屏方向（迁移时默认保留原作方向）、Feed 仅点按、详情主入口（外竖默认自绘、外横必须平台主按钮）、详情分包、第三方 SDK 取舍与自由文本替代方案。 |

所有记录文件、截图与中间 ZIP 统一放在互动内容打包目录之外，避免被打进互动内容包。

## 锁定 r160 与原版视觉锚定

1. **原版视觉基准**：无头运行原版并截取至少 1 张核心画面存到打包目录外（如 `verification/orig.png`），亲自读取确认核心主体、色彩光影与交互方式。
2. **固定版本与离线化**：Three.js 必须统一为 **r160（`three@0.160.1`）**，本地文件从 [`assets/threejs-r160-selftest/vendor/three`](../../assets/threejs-r160-selftest/) 复制或通过 npm 安装 `three@0.160.1`，禁止任何 CDN 链接引用与运行时联网。
3. **摸排待改项**：对可运行 Web 目录运行 `douyin-interact-bridge-cli check <工程> --json` 锁定 `three.*` / `h5.*` / `common.*` / `container.*` / `perf.three-*` 待处理条目；复杂多文件工程可按需加 `--harness-dir <目录>` 生成 `feature_list.json`。

## 原源码直迁与移动端 GPU 加固

优先直接基于原工程源码与资产推进改写（需要拆多域并行时参考 [threejs-adapt.md](threejs-adapt.md)）：

- **API 严守白名单**：核对 Three.js 调用，对照 [r160 白名单](threejs-r160.md) 与 [r160 API 索引](threejs-r160-api.md)，按 [替换做法与烘焙/节流配方](threejs-recipes.md) 局部等价替换；白名单外扩展不能使用。
- **画面与界面**：HTML DOM / CSS 界面按 [DOM → Canvas 迁移](../dom-to-canvas.md) 迁入 `CanvasTexture` / 画布界面层；2D HUD 与背景贴图层同步遵守 [视觉保真规范](../canvas2d/canvas2d-visual.md)（全视口铺满、严禁画中画内容框与上下黑条、禁止边缘单行拉丝、禁止无原版依据的常驻压暗底板）；Feed 场景与详情页场景拆成两个文件（`scenes/feed.js` 与 `scenes/detail.js`），共享状态放公共模块，严格遵守安全区与 Feed 仅点按规则。无论 Feed 还是详情页，3D 画布与菜单背景铺满 100% 当前内容视口；**视觉保真优先于居中调整**，3D 相机与全部展示 UI 保持水平居中不因 Feed 右侧互动列左偏；可点击按钮/滑杆按自身 Y 区间对称安全宽 `2 * min(cx - sL, sR - cx)` 居中避让（不足最小可读宽时再纵向移出避让带），与平台「进入详情」按钮留出清晰间距且不遮挡 3D 核心主体。
- **横屏 Feed 防遮挡**：按当前安全区和避让区先给游戏按钮及命中区留足空间，再用剩余高度排标题和说明。放不下时收紧间距、适当缩小标题，保留可读的说明。视口变矮或安全区变化后，检查各行文字和按钮互不重叠，绘制与命中区一致。
- **触控时保持完整帧**：持续渲染的场景与 HUD 共用 WebGL 画布时，按下或按住期间不要中断主循环。输入回调更新状态，由主循环在同一帧先画场景再叠加 HUD，避免松手时单独画 HUD 导致背景闪黑。保留后台暂停，恢复时不把暂停时长计入降帧判断。
- **安卓 / 移动端 GPU 预算**：必做零画质损失基线（封顶 `pixelRatio <= 1.5`、关离屏 MSAA、阴影贴图 `≤ 1024`、自定义 GLSL 补齐 `precision highp float` 与 `highp` sampler 精度）；仅当实测启动 `> 1.5s` 或明显掉帧时，在原函数内分帧构建或关闭冗余阴影/后处理，不预防性降质或重写离线二进制。
- **音频离线化**：按 [离线音频与原仓库音轨转换](../convert.md#离线音频与原仓库音轨转换) 将运行时合成与效果离线渲染为包内 44.1 kHz MP3，消除最终产物的 `common.runtime-audio` 阻断错误，不得直接删成静音。
- **高性能+ 与容器适配**：复用 CLI 打包层与 `DouyinGamePlatform` 运行时垫片（常规图片/GLB `Blob` URL、`TextEncoder`、轻量 XML `DOMParser`、触控指针捕获、`dy.platform` 烘焙与切页清理）；单点踩坑查 [threejs-badcases.md](threejs-badcases.md)。

## 校验、像素门禁与视觉对照验收

全部改写完成后执行端到端验收：

1. 执行 `douyin-interact-bridge-cli check <工程> --json`，核对 `three.revision == 160`、`three.*` / `container.*` / `common.runtime-audio` 均 0 阻断错误，并清零硬故障/黑屏/泄漏类 `perf.*` 告警；提示类 `perf.three-*`（如 `postprocessing-chain`、`sync-pmrem`、`sync-compile`）按实测耗时与帧率取舍，不为了消告警破坏原版光影与材质。
2. 准备交付时可直接按[快速直通轨](fast-track.md)打候选 ZIP，在同一 ZIP 上完成下列自检与看图，避免先在目录重复执行。使用主 Skill 的 `scripts/web-preview.sh selftest` 执行双场景无头自检（Feed 往返 + 独立 Detail 冷启动 + `--evidence` 截图输出，完整交付时补双 DPR `--actions` 用例），确认 `ok: true`、`selftest.visuals` 像素门禁全通过且 `selftest.webgl_errors` 为空。
3. **亲自读取**生成的 Feed 首帧、Feed 交互后、Detail 首帧与交互后 PNG 截图，与原版基准截图对照，确认核心 3D 模型、光照氛围、交互响应、中文与安全区布局均无退化。

## 先出功能保底 ZIP 与按需定向调优

- **定向返工**：若静态检查、像素门禁或看图对照发现问题，仅针对具体根因做定向修复并重测，不做无关重构；同一问题最多返工 2 轮，满 2 轮仍未通过即停止并原样回报用户（`manual_triage`）。
- **先出功能保底 ZIP**：已通过终验的同一候选 ZIP 直接留用，否则执行 `pack` 并对最终 ZIP 验收。通过后保存功能保底锚点（有 Git 时提交，无 Git 时保存工程外快照）。
- **按需资源压缩**：仅当包体超限或真机采样确认存在显存/帧率热点时，再基于保底版本按[离线素材优化](../asset-optimization.md)与 [resources.md](../resources.md) 做离线素材压缩或单点调优并复验；改坏则立即回退保底版本。
- **经验回流**：排查出的新单点问题补入 [threejs-badcases.md](threejs-badcases.md)；共性缺口登记回流进 CLI 适配层、检查规则或白名单。

## 回传状态与后续交接

| 状态 | 回传内容 | 后续动作 |
|---|---|---|
| `ready_for_delivery` | 已通过 `check`、像素门禁与双场景视觉对照的工程/ZIP、SHA-256 与功能保底锚点 | 交回主 Skill 进入交付与真机评测（保留 `preview --no-open` 入口或按需 `upload`）。 |
| `needs_user_decision` | 受影响玩法、冲突规则、可选替代方案 | 等待用户确认方案后从受影响步骤恢复。 |
| `environment_blocked` | 阻塞阶段、命令输出日志与恢复条件 | 解决环境阻塞后继续当前阶段。 |
| `manual_triage` | 2 轮修复后仍未通过的报错/findings、最小复现与最近可用基线 | 交由人工介入定位，结论明确后再恢复。 |

## 文档索引

| 文件 | 用途 |
|---|---|
| [fast-track.md](fast-track.md) | **推荐优先**：单页 5 步快速直通轨（特别适合豆包 Auto 等快速模型与高效单轮转换） |
| [threejs.md](threejs.md) | Three.js 互动内容产物标准、模板结构、存档与生命周期基础写法 |
| [threejs-adapt.md](threejs-adapt.md) | r160 迁移对照、`DouyinGamePlatform` 边界、分域分工、验收闭环与多 Agent 协作模板 |
| [threejs-r160.md](threejs-r160.md) | Three.js r160 真机白名单（原样可用 / 要改写 / 不支持） |
| [threejs-r160-api.md](threejs-r160-api.md) | Three.js r160 完整 API 索引（按需核对类构造参数、方法与属性） |
| [threejs-recipes.md](threejs-recipes.md) | 各类 API 改写配方、静态烘焙与更新节流写法 |
| [threejs-badcases.md](threejs-badcases.md) | 真机黑屏、切页贴图丢失、存档异常、HUD 裁切等单点排障库 |
| [`assets/threejs-r160-selftest/`](../../assets/threejs-r160-selftest/) | iPhone 真机 52 组通过的 r160 参考工程与本地 `vendor/three` |
