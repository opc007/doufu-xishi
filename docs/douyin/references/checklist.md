# 上传和投稿之前的清单

两部分：`check` 按规则自动查的（每条问题带规则号 `rule`），和要你自己在代码里、模拟器里确认的。前两节过了再 `upload`；「上传和投稿」那一节过了，用户又明确说发布，才 `publish`。

移动 H5 交付前核对用途清单与实际输出，记录保留原因和每包 RGBA8。运行 `check --json` 和 `pack --json`，复核 `container.detail-memory-surge` 提醒，验证首个有效玩法、两次返回和后台恢复。无输入的详情探针不能代替玩法验证。

## 1. 自己确认的

### 互动内容容器（[container.md](container.md)）

- [ ] Feed、详情页分别确定横／竖屏方向（`deviceOrientation` / `feedOrientation`）；切页沿用同一实例和进度，按当前视口更新绘制和点击坐标，遵守 SDK 安全区与避让区。
- [ ] Feed 场景和详情页场景在两个文件里（Canvas 2D 是 `scenes/feed.js`、`scenes/detail.js`，其他引擎见 [container.md](container.md)「两个场景文件」）；没有一个文件里用 `if` 分两套玩法；从 Feed 开局时没加载详情页场景。
- [ ] Feed 玩法仅靠独立单击即可完成。双击和快速连击均无专属动作、连击计数或奖励。拖动、滑动、长按及其他手势均不触发业务动作。
- [ ] 在无头浏览器分别操作 Feed 和详情页，确认互动内容内没有可键入、粘贴或用自绘键盘填写自由文本的入口。有选名字、选答案的流程时，点选预设项即可完成。
- [ ] 能点的东西不小于 88×88（设计尺寸），相邻的不挤在一起。
- [ ] Feed、详情页画布、背景与可延展世界均铺满 100% 当前内容视口（无“渐变底内嵌缩小游戏盒”的画中画内容框，无地图/菜单上下纯黑条）；在视觉保真前提下，标题、提示气泡、任务条、状态卡片与菜单等全部 UI 居中优先且不因 Feed 右侧互动列整体左偏；点击/滑动按钮和命中区独立避开宿主热区并高优先级保持居中，与平台「进入详情」按钮留出清晰间距且不遮挡角色、棋盘等核心主体。左右避让变化时重排，缺宿主快照时使用 [container.md](container.md) 的对称保守留边。
- [ ] 没有业务弹窗、Toast、Tips、二级面板、底栏、Tab 栏；结果和失败都写在画面里。
- [ ] 按[主入口规则](container.md#32-按钮与主入口)接入详情入口：外竖里竖／外竖里横默认使用自绘按钮（`customDetailEntryButton: true` + `dy.enterDetail()`），也允许纯 Feed 模式不放详情按钮或使用平台主按钮（可调用 `dy.setBtnVisibility(show)` 控制时机）；外横里竖／外横里横必须常驻使用平台主按钮，禁止自定义或调用 `setBtnVisibility`。切回 Feed 保留进度。
- [ ] 同步初始化时拿到 Ready 回调，首屏画好且点按可用后执行。
- [ ] 如果使用分包，核对声明、依赖和实际资源路径。
- [ ] 不跳外链、不跳第三方。

### Feed 秒出与性能

Canvas 2D 转换按[子 Skill 的本地验收范围](canvas2d/SKILL.md)执行。本清单的端内实测项在此路线记为未验证，按静态和模拟器验收项决定交付。

- [ ] 按产物硬限检查包体和资源；通过 `check --json` 或 `pack --json` 记录主包、分包和重复资源。
- [ ] 对照 Feed、详情直达和切页的实际请求，核验[加载时机](dy-interactive.md#预加载与懒加载)，避免启动时一并下载后续资源。`package.loading_stages` 只反映声明分组。
- [ ] Canvas 2D 转换从主包绘制最小可用首屏，详情和非首屏资源按需加载，记录首屏出画和 Ready。影片承担核心画面时，同一份最终 ZIP 通过[核心影片验收](canvas2d/canvas2d-adapt.md#核心影片验收)。
- [ ] 包内不使用 `.webp`（平台打包会剔除）与 `.ogg`（iOS 无法解码，部分安卓宿主重采样易出电流杂音），音频统一使用 44.1 kHz MP3 并在真机核对无电流声，详见[资源要求](resources.md)。
- [ ] 按[首屏就绪验收](container.md#首屏就绪验收)查看模拟器报告；有真机及经核实的进程时，使用 `perf collect --json` 采集可用打点，并记录设备、作品版本和场景。
- [ ] 区分模拟器和真机，标明未采集的指标；没有真机证据时不声称真机性能已验收。
- [ ] ZIP 中无 `.woff2` 文件或引用。存量字体已更换为同款 TTF，并在平台编译包和安卓真机中核对。[字体规范](resources.md#字体)

### 语言兼容性与产物身份

- [ ] 公共产物语言检查无错误；动态 RegExp、带 catch 的属性正则等 `requires_review` 项已经验证降级路径。见[语言兼容性](language-compatibility.md)。
- [ ] 已核对自检、上传的代码指纹、资源/配置变化和规则版本；保留自检报告及实际上传包 SHA-256。探针 skipped / not_applicable 不写成运行验证通过。
- [ ] 真机结果单独记录设备、宿主版本、作品身份、出画证据；未执行的设备验收保持未验证。
- [ ] 通用移动端 `api_compatibility.timing` 为 passed/not_used；缺 Node、incomplete 或 skipped 时先修复检查条件，不上传。PC/专用引擎的 not_applicable 保留覆盖说明。模拟器 `api_timing` 和浏览器 selftest 摘要完整，has_violation 为 false。

### 一局互动内容

- [ ] 从头到尾玩一局：开始 → 操作 → 结束 → 再来一局，不用刷新就能重新开始。
- [ ] 切到后台再回来，互动内容没有乱（计时重设、没有一下子掉很多东西）。
- [ ] 有 BGM 时，滑入 Feed 后不点按、不进详情。模拟器核对播放进度，真机验收以宿主声音开启时能直接听到 BGM 为准。
- [ ] 文字都显示得出来，没有方框，没有超出自己的框；正文不小于 28，按钮和标题 36 以上（设计尺寸）。
- [ ] 所有跨次进度都走云档。验证首次无档、重开恢复、读档失败后继续互动内容，以及慢读档时玩家已产生新进度。
- [ ] SDK 调用失败时互动内容照常能玩（模拟器里没实现的接口就是在测这个）。
- [ ] 本次上传流程对同一待上传产物完成[完整无头自检](preview-selftest.md#无头自检分级)：全套功能用例双 DPR、同实例往返、独立详情冷启动；必要覆盖项通过，退出码 0、`ok: true`，且 `selftest.error`、运行日志均无错误。不能用基础或针对性自检抵扣。按[首屏就绪验收](container.md#首屏就绪验收)核对报告，用正向画面断言验证结果。自检失败、无法运行或必要项未覆盖时，记录原因并暂停上传。

### 存量转换（[convert.md](convert.md)）

- [ ] 对照原互动内容的验收清单逐项走过，没删减内容、没换引擎、没改玩法。
- [ ] 已核对原仓库的声音、触发点和离线混音脚本。运行时合成及效果已离线转为包内 MP3，实际音频引用和播放时机已验证。见[离线音频转换](convert.md#离线音频与原仓库音轨转换)。
- [ ] 第三方 SDK 都剔除了，连着玩法的处理方式用户确认过。
- [ ] 引擎工程导出时填的 `app_id` 是这个互动内容的（和 `upload`、`status` 返回的 `app_id` 一致）。
- [ ] 写好了转换说明和验证报告，没验证的项写明原因。

### 上传和投稿

- [ ] `upload --title … --cover … --json` 成功（平台处理成功）：标题是用户给的或你生成后用户确认的（1 到 30 个字），封面是竖版 PNG 或 JPG；告诉了用户还没投稿。
- [ ] 对照 Feed 出卡、点按、进详情接续和宿主控件避让的自检证据。用户明确要求试玩时，按[可见预览](preview-selftest.md#可见预览)复用标签页。
- [ ] 这个作品还没投稿：已经投稿的，`upload` 会拒绝（退出码 2），问用户要不要作为新作品 `upload --new`。
- [ ] 用户明确说了「发布」「投稿」，才 `publish`；标题、封面在上传时带过了（[container.md](container.md)「封面」），打开发布页后请用户核对并确认。
- [ ] 告诉了用户：投稿后进入审核，每个互动内容只投稿一次，投稿后这个应用不能再上传更新。

## 2. check 的规则号

`check`、目录 `preview`、`upload`、`pack` 共用工程校验。错误会中止命令（退出码 5），提醒仍须告知用户。

### API 时序

调用流程和示例见 [SDK 调用时序](sdk-timing.md)，验证时按其中的模拟器、check 覆盖边界判断。

| 规则号 | 级别 | 改法 |
| --- | --- | --- |
| `api.timing.video-main-canvas` | 错误 | 创建上屏视频前领取主画布；H5 已领取时复用 |
| `api.timing.video-paint-before-candraw` | 错误 | 启动播放，在当前 src 首帧就绪后绘制 |
| `api.timing.video-paint-target-2d` | 错误 | 离屏目标先成功取得 `getContext('2d')`，null 不算成功 |
| `api.timing.video-paint-main-canvas` | 错误 | 离屏中转，再 `drawImage` 合成主屏 |
| `api.timing.media-after-destroy` | 错误 | 销毁后重新创建实例再使用 |
| `api.timing.video-seek-before-frame` | 错误 | seek 或 stop 回到开头后，等待当前目标帧实际解码，再 paintTo 或以 Video 为源 texImage2D |
| `api.timing.video-texture-before-candraw` | 错误 | 当前 src 首帧就绪后，再以 Video 为源 texImage2D |
| `api.timing.buffer-missing` | 错误 | decodeAudioData 成功后，给 BufferSource 赋 AudioBuffer 再 start |
| `api.timing.buffer-source-reuse` | 错误 | Buffer 可复用，每次播放创建新的 BufferSource |
| `api.timing.audio-output` | 错误 | BufferSource 和 createAudio 起播前连接到最终输出。createAudio 自动播放也需经 createMediaElementSource 接入 |
| `api.timing-check-incomplete` | 检查错误 | 检查 Node 和监控事实，重新 check；不属于业务违规 |

时序违规即使被 catch 或发现超过 100 条仍阻断 ZIP。旧静态目标/初始化/回调位置推断保留提醒，修复时以运行证据核对；不把音频直接播放、合法视频预加载或切页本身判错。

### 几类工程共用的

`common.size`、`common.big-file`、`common.keyboard-only` 检查源码工程；`common.webp-asset`、`common.ogg-audio` 检查最终产物。

| 规则号 | 级别 | 意思 | 改法 |
|---|---|---|---|
| `common.size` | 错误 | 要处理的文件一共超过 1 GB | 按实际文件和约束判断 |
| `common.big-file` | 提醒 | 单个文件超过 30 MB | 记录文件和大小，不作为性能结论 |
| `common.keyboard-only` | 提醒 | 只找到键盘操作，没有触摸或点击 | 修改互动内容源码，让开局和核心动作可点按操作 |
| `common.webp-asset` | 提醒 | 产物包含 `.webp` 资源，平台编译 `.pkg` 时会静默剔除，真机加载失败 | 全部转为 `.png`（带透明）或 `.jpg`（不透明），删掉原 `.webp` 并同步更新代码与材质引用（[resources.md](resources.md)） |
| `common.ogg-audio` | 提醒 | 产物包含 `.ogg` 音频，iOS 无法解码，部分安卓宿主重采样也可能产生电流杂音 | 用 `ffmpeg` 全部转为 44.1 kHz MP3，删掉原 `.ogg` 并更新引用；长 BGM 建议用 `new Audio()`（[resources.md](resources.md)） |
| `perf.main-package-size` | 提醒 / 阻断（>4 MB 且含 >2 MB 媒体） | 主包压缩后超过 2 MB（超过 4 MB 且主包图/音/视素材超过 2 MB 时阻断），观众要等更久才能看到首帧 | 首屏用不到的素材移到 `detail/assets/`，留下的图片按显示尺寸压缩（[加载](performance.md#加载先出画再加载)） |
| `container.feed-blocked-by-image` | 错误（阻断） | 图片不返回时 3 秒内未调用 `ready()`，首帧在等图片 | 先画底色并调用 `ready()`，图片到了再重画（[加载](performance.md#加载先出画再加载)） |
| `container.feed-memory-high` | 提醒 / 阻断（>64 MB） | Feed 首屏常驻图片/离屏画布/贴图超过 32 MB（超过 64 MB 阻断） | 把详情资源移入 `detail/assets/`，不要开局预烘全量变体副本（[内存](performance.md#内存离开就释放)） |
| `container.detail-resources-retained` | 提醒 / 阻断（>32 MB） | 从详情回到 Feed 后，仍有超过 16 MB 详情资源没有释放（超过 32 MB 阻断） | 在详情的 `unmount` 里释放（[内存](performance.md#内存离开就释放)） |
| `container.memory-leak-growth` | 提醒 / 阻断（>8 MB） | 连续两次进出详情或停在详情持续运行期间，常驻内存仍继续增长超过 4 MB（超过 8 MB 阻断） | 检查持续累积或循环累积的缓存、画布、贴图和监听器，确保成对释放并复用对象池（[内存](performance.md#内存离开就释放)） |
| `container.audio-context-leak` | 提醒 / 阻断（峰值 >32 或创建 ≥64） | 宿主音频上下文存活/峰值超过 24 或累计创建 ≥ 40（峰值 >32 或累计创建 ≥ 64 阻断） | 按音效名复用固定小池，不再使用时调用 `destroy()` / `dispose()`（[内存](performance.md#内存离开就释放)） |
| `container.per-frame-gradient-churn` | 提醒 / 阻断（≥6/帧） | 稳态每帧新建 Canvas 渐变均值 ≥ 3 个（≥ 6 个阻断），会持续推高真机 Native Heap 导致挂机内存不足 | 静态渐变预绘到 `layer-cache.js` 离屏缓存，光晕/技能特效预烘焙贴图或改用半透明圆叠加（[内存](performance.md#内存离开就释放)） |
| `container.per-frame-readback` | 提醒 / 阻断（≥3/帧） | 稳态每帧调用 `getImageData` 均值 ≥ 1 次（≥ 3 次阻断） | 将像素回读移到初始化阶段一次性计算并缓存（[内存](performance.md#内存离开就释放)） |
| `common.runtime-audio` | 源码提醒；产物错误（阻断） | 源码含可识别的运行时合成或效果处理时提醒整改；转换后产物仍有相关调用时阻断打包、上传 | 转换过程中离线导出 MP3 并替换调用，最终检查实际产物。CLI 不会自动烘焙音频；脚本间接调用和二进制资源需要另外核查 |

### 最终产物

根目录包含 `game.js`、`game.json`、`project.config.json`，两个配置都须为 JSON 对象。`deviceOrientation` 和 `feedOrientation` 均可省略，填写时只接受 `"portrait"` 或 `"landscape"`。移动端详情默认竖屏，Feed 默认沿用详情方向。首包或单个分包超限时，`check`、`pack` 提示，`upload` 拦截。包体限制以服务端配置为准，下表为默认值。

| 规则号 | 通过标准 |
|---|---|
| `package.startup-size` | 移动端首包压缩后 ≤ 4 MiB。Godot 启动分包去重计入，校验时仅扣除 `package.godot_engine_files` 中识别出的标准引擎文件 |
| `package.subpackage-size` | 移动端单个分包压缩后 ≤ 10 MiB，超限时按关卡或加载时机拆分 |
| `common.zip-size` | 完整 ZIP 达到 550 MiB 拦截（含打包开销）。移动端未拆包和轻包均 ≤ 50 MiB。PC 暂不支持 CDN 拆包，整包 < 200 MiB |
| [CDN 素材](dy-interactive.md#首屏与后续资源) | 移动端完整 ZIP 超过 50 MiB 且 CLI 明确建议时才推荐。拆出的原文件合计 ≤ 500 MiB。清单 ≤ 1 MiB，默认最多 1000 个文件。单文件按 CLI 配置校验 |
| `package.zip-expanded-limit`、`package.zip-entry-limit` | 解压后随包文件移动端 ≤ 256 MiB，PC ≤ 1 GiB。含拆出素材的完整包默认 ≤ 1 GiB，条目最多 10,000 个 |
| `package.zip-unsafe-path` | 包内路径规范且最多 1,024 字节 |
| `package.code-size-limit` | JS/JSON 单文件最多 16 MiB，合计最多 64 MiB |
| `package.js-syntax` | 包内 JS、MJS、CJS 语法合法 |
| `package.config-subpackages`、`package.subpackage-entry-missing` | 声明的分包有独立 `game.js`，根路径合法且唯一 |
| `package.js-module`、`package.js-dynamic-module` | 主入口及分包的依赖都在包内。动态加载支持能静态列举全部目标的 Webpack/Rspack 文件名映射 |
| `package.landscape-btn-visibility-forbidden` | Feed 横屏（外横里竖／外横里横）禁止调用 `setBtnVisibility`，发现调用时触发，须移除该调用 |
| `package.btn-visibility-config-required` | 外竖场景使用平台主按钮并调用 `setBtnVisibility` 时，须将 `customDetailEntryButton` 设为 `true` |
| `container.custom-detail-button-forbidden`、`package.custom-detail-button-forbidden` | Feed 横屏（外横里竖／外横里横）产物强校验 `customDetailEntryButton` 必须为 `false`，为 `true` 时触发 |
| `package.legacy-detail-request` | 未开启 `customDetailEntryButton: true`，或在 Feed 横屏产物中主动调用 `dy.enterDetail()` 时触发 |

诊断指向最终产物文件。修复时回到对应的工程源码或构建配置，再跑 `check`。入口是否启动并可玩，在预览和端内验证。

### H5 互动内容（Canvas 2D、three.js）

| 规则号 | 级别 | 意思 | 改法 |
|---|---|---|---|
| `h5.no-script` | 错误 | `index.html` 里没有脚本 | 用 `<script>` 引入互动内容脚本 |
| `h5.script-missing` | 错误 | `index.html` 引用的脚本不在工程里 | 放进工程，或改正 `src`（区分大小写） |
| `h5.importmap` | 错误 | importmap 不是有效的 JSON | 改正引号和逗号 |
| `h5.openplay-json` | 错误 | `openplay.json` 不是有效的 JSON | 改正，或删掉这个文件 |
| `h5.convert` | 错误 | 转换失败：脚本语法错误、找不到 import 的模块、取不到站外脚本、路径跳出了工程 | 照 `message` 和行号改；站外脚本取不到就把文件放进工程 |
| `h5.orientation` | 错误或提醒 | 无效方向报错，省略时按竖屏处理并提示 | 在 `index.html`、`openplay.json` 中声明 `portrait` 或 `landscape` |
| `h5.feed-orientation` | 错误 | `openplay.json` 的 `feedOrientation` 值无效 | 设为 `"portrait"` 或 `"landscape"`，或省略沿用详情方向 |
| `h5.dom-content` | 提醒 | 页面里有画布以外的内容，互动内容里不显示、点不到 | 画到画布里（[convert.md](convert.md)「界面是 HTML 的互动内容」） |
| `h5.dom-control` | 提醒 | 网页控件绑定了点击或触摸操作，转换后无法在画布上点击 | 在画布绘制控件并设置命中区，触发原有动作 |
| `h5.keyboard` | 提醒 | 互动内容已有点击或触摸监听，也绑定了物理键盘 | 核对开局、移动、暂停等键盘动作都有触摸入口 |
| `h5.jquery-dom` | 提醒 | jQuery 发行版包含依赖浏览器 DOM 的初始化检查 | 用 JavaScript 替换所用的数据工具，将可见控件迁到画布并预览 |
| `h5.dom-text` | 提醒 | 往页面元素上写文字 | 改成画在画布里 |
| `h5.document-write` | 错误 | 可静态识别的文档流写入接口使用，运行时不提供兼容 | 脚本改为静态依赖并打包，可见内容迁到画布 |
| `h5.canvases` | 提醒 | 页面里有多块画布，只有第一块是屏幕 | 只放一块，其余当离屏画布 |
| `h5.remote-css` | 提醒 | 引用了站外样式 | 字体放进工程，用 `FontFace` 加载 |
| `h5.legacy-sdk` | 提醒 | 脚本还在用旧的 `openplay` SDK，产物里只有 `dy` | 按 [sdk.md](sdk.md) 改成浏览器写法或 `dy` 的接口；云存档按 [dy 公共能力](dy.md) 接入。排行榜等 `dy` 还没有的能力，和用户确认后处理 |
| `h5.worker` | 提醒 | 用了 Worker | 回到主线程分帧算 |
| `h5.canvas-context-conflict` | 错误 | 工程使用 Three.js / WebGL，同时又对主屏幕画布调用 `getContext('2d')`，会锁死主画布导致黑屏 | 让 `new THREE.WebGLRenderer({ canvas })` 独占主画布；2D HUD 与贴图一律改用独立离屏画布（小游戏用 `dy.createCanvas()`，H5 工程勿复用主画布）+ `CanvasTexture` |
| `h5.webgpu` | 错误 | 检测到 WebGPU 初始化，阻止生成产物 | 按 [WebGPU → Three.js 迁移](convert.md#webgpu--threejs-迁移)改用 `WebGLRenderer`（WebGL 2），再校验和预览 |
| `h5.socket` | 错误 | 检测到联机连接或 Socket.IO、Colyseus 客户端依赖，阻止生成产物 | 选择离线版本。原玩法依赖联机时，先和用户确认改写方案 |
| `h5.runtime-network` | 提醒 | 检测到可识别的运行时网络请求，H5 自动转换不支持迁移远程服务 | 静态资源放进包，单独适配依赖服务端的玩法 |
| `h5.canvas-input-coordinates` | 提醒 | 显示坐标直接参与画布尺寸计算，缩放后可能点偏 | 换算为画布像素，预览点画面中心和边缘确认 |
| `h5.pointer-lock` | 提醒 | 用了指针锁定 | 改成触摸操作 |
| `h5.video` | 提醒 | 用了视频元素 | 改用 `dy.createVideo()` / `dy.createOffscreenVideo()` 加载 H.264 MP4，首帧绘制前展示随包封面。极短动效才考虑序列帧 |
| `h5.unused-audio` | 提醒 | 工程含音频文件或离线音频脚本，但运行时脚本未发现音频播放调用 | 按 [convert.md](convert.md)「离线音频与原仓库音轨转换」合轨压缩为 MP3 并接入运行时播放，移出未引用的原始分轨 |
| `h5.wav-audio` | 提醒 | 工程含 `.wav` 音频，报告文件数量和总大小 | 结合实际资源和采样结果判断 |
| `h5.blob-url` | 提醒 | 用了 blob 地址 | 贴图单独放成图片文件 |
| `h5.glb-images` | 提醒 | glb 里内嵌了贴图 | 导出时贴图单独存放 |
| `h5.unknown-type` | 提醒 | 有不认识的文件类型，不会进产物 | 挪到工程外面，或换成常见格式 |
| `h5.third-party-sdk` | 提醒 | 用了互动内容里没有的第三方 SDK（B 站 Toy SDK、门户、广告、统计） | 按 [convert.md](convert.md)「第三方 SDK 剔除清单」删掉；连着玩法的（排行榜、关注解锁、看广告换奖励）先问用户 |
| `h5.external-link` | 提醒 | 跳到站外页面（`window.open`、`location.href = 'https://…'`） | 删掉；B 站发布页注入的「跳回 B 站」脚本整段删 |
| `h5.local-storage` | 提醒 | 用 `localStorage` 存数据，只留在这台设备上 | 最高分、关卡等跨次进度改用 [dy 云存档](dy.md)；只是本次运行的临时状态可以不改 |
| `h5.dom-size` | 提醒 | 按页面元素的尺寸定画布或布局，互动内容里是 0，会黑屏 | 按 `window.innerWidth`、`innerHeight` 算，听 `resize`（[threejs.md](threejs/threejs.md)「画面和尺寸」） |
| `three.version` | 错误 | 用了 Three.js 但版本不是 r160（含读不出版本、预构建包里打的是别的版本） | Three.js 只能用 r160：从 skill 的 `assets/threejs-r160-selftest/vendor/three` 复制文件进工程（npm 工程装 `three@0.160.1`），按 [threejs-adapt.md「换成 r160」](threejs/threejs-adapt.md#换成-r160)改写 |
| `three.remote` | 错误 | 用链接引用 Three.js（importmap、`<script src>`、`import` 写了网络地址） | 文件放进工程，importmap、import 指向本地路径 |
| `three.api` | 错误 | 工程里用到的 Three.js 导出或扩展模块 r160 里没有（高版本才有、已删除的旧 API、拼错） | 按 [threejs-adapt.md「换成 r160」](threejs/threejs-adapt.md#换成-r160)换成 r160 的写法 |
| `three.migrate` | 错误或提醒 | r160 里没有的写法（`scene.environmentIntensity`、`BatchedMesh.addInstance`、`HDRLoader`、WebGPU/TSL 等）是错误；r160 已弃用的写法（`outputEncoding`、`useLegacyLights`、`mergeBufferGeometries`）是提醒 | 照 `fix` 改，见 [threejs-adapt.md「换成 r160」](threejs/threejs-adapt.md#换成-r160) |
| `three.unlisted` | 错误 | 用了 [r160 白名单](threejs/threejs-r160.md) 里没有的扩展模块，没在互动内容里验证过 | 改用白名单里的写法或自己实现那一小块；离不开时按 [threejs-adapt.md「白名单之外」](threejs/threejs-adapt.md#白名单之外)先验证再写进白名单 |
| `three.unsupported` | 错误 | 白名单里真机会失败的 API（Draco、KTX2、Meshopt 解码器、依赖 `DOMParser` 的加载器、Worker、导出器、WASM 物理、媒体元素音源等） | 按 `fix` 和 [threejs-recipes.md](threejs/threejs-recipes.md) 改写或去掉；要外部素材（未压缩模型）时问用户 |
| `three.replace` | 提醒 | 白名单要求改写的写法（离屏多重采样、`alphaToCoverage`、首屏前 `compileAsync`、指针锁定、`ImageBitmapLoader`、Blob 地址、`OffscreenCanvas`、`TextEncoder`、不会打包的素材扩展名等） | 按 `fix` 和 `threejs/threejs-recipes.md#…` 改，参考工程的 `recipes.js` 可以照抄 |
| `three.inert` | 提醒 | 不报错但真机上不生效、不显示（`CSS2DRenderer`、`VideoTexture`、WebXR、调试面板、手柄） | 改成画在画布里的写法，否则功能会消失 |
| `three.degraded` | 提醒 | 能跑但效果打折或依赖设备扩展（`PositionalAudio` 没有空间定位、浮点渲染目标、GPU 压缩贴图、键盘类控制） | 按改法处理；保留时告诉用户 |
| `three.gltf-extension` | 提醒 | 模型用了真机解不了的 glTF 扩展（Draco、Meshopt、KTX2、WebP、AVIF） | 按 [threejs-recipes.md](threejs/threejs-recipes.md#gltf-compression) 解压、贴图转 PNG/JPG 后重新导出 |
| `compat.wasm-inline` | 提醒 | 脚本内联了 Base64 编码的 WebAssembly（如 `rapier3d-compat`），真机 `TTWebAssembly` 无法实例化内存 `ArrayBuffer` 且拖慢主包 | 轻量物理/逻辑改纯 JS；确需 WASM 时放独立 `.wasm` 到 `detail/assets/`，在 `ready()` 后用 `fetch` + `WebAssembly.instantiate` 异步加载 |
| `compat.webgl-fence-sync` | 提醒 | 调用了 WebGL2 `fenceSync`/`clientWaitSync` 轮询，移动真机可能缺接口或一直 `TIMEOUT_EXPIRED` 卡死启动 | 删除启动阶段 GPU 同步轮询，或加接口判断与严格超时降级 |
| `compat.three-compile-async` | 提醒 | 调用了 `renderer.compileAsync()`，部分移动 WebGL2 并行编译扩展不稳定导致卡在加载中 | 避免在首屏或 `ready()` 前 `await compileAsync`，同步出轻量首帧后按需渲染 |
| `compat.webgl-float-linear` | 提醒 | `FloatType` `DataTexture` 用了 `LinearFilter` 但未检测 `OES_texture_float_linear` 扩展 | 检测扩展，不支持时降级 `NearestFilter`，或改用 `HalfFloatType`/`UnsignedByteType` |
| `container.runtime-error`、`container.webgl2-misdetected`、`container.network-blocked`、`container.unsupported-api`、`container.wasm-inline` | 错误 | `check` 内置的抖音小游戏容器沙箱探针在冷启动 Feed/详情时捕获了真实运行报错、WebGL2 误判、运行时联网或不支持 API | 照探针报错与调用栈修源码（r160 缺失方法、外链/Blob/WASM、依赖 DOM 布局等），修完重跑 `check` |
| `container.float-fbo-incomplete`、`container.missing-asset`、`container.feed-ready-unfired`、`container.probe-timeout` | 提醒 | 容器探针检出 `FloatType` FBO 在 iOS 不完整（36054）、包内缺素材、未报 7001 或首帧同步初始化超时 | 改 `HalfFloatType`、补齐素材路径、核对 `ready()` 调用时机或把重初始化拆到 `ready()` 后分帧 |
| `perf.three-msaa-render-target` | 提醒 | 静态扫描发现正数 `samples` 配置 | 核实对象类型和实际运行配置 |
| `perf.three-alpha-to-coverage` | 提醒 | 静态扫描发现 `alphaToCoverage: true` | 结合实际场景和采样判断 |
| `perf.canvas-same-size-reset` | 提醒 | 同尺寸自赋值清空画布（如 `c.width = c.width`），Krypton 宿主会频繁触发 `Skity::Reset` 与 `RenderBuffer` 重建 | 改用 `ctx.clearRect()` 或 `ctx.reset()` 复用底层缓冲 |
| `perf.webgl-preserve-drawing-buffer` | 提醒 | 开启 `preserveDrawingBuffer: true`，增加帧缓冲拷贝显存开销 | 非必需时关闭或设为 `false` |
| `perf.three-large-offscreen-canvas` | 提醒 | 3D/WebGL 工程中离屏画布尺寸超过 `4096px`，移动真机易 OOM | 将离屏画布单边控制在 `≤ 2048px` |
| `perf.raf-without-visibility-pause` | 提醒 | 使用 `requestAnimationFrame` 但未监听 `visibilitychange` / `onHide` / `onLifecycleChange`，切走保活缓存期间易持续渲染耗电或 OOM | 切后台/滑走时暂停音频、定时器与渲染循环（`h5-adapter` 内置隐藏态 `rAF` 暂停兜底） |
| `perf.blob-revoke-immediate` | 提醒 | `img.src` 赋值后紧邻同步 `URL.revokeObjectURL`，易触发 iOS 临时文件异步加载竞态 | 移至 `img.onload` / `img.onerror` 后释放 |
| `perf.canvas-settransform-matrix` | 提醒 | 单参 `setTransform(matrix)` 或 `Path2D.addPath(path, matrix)` 传入 `ctx.getTransform()` 返回的远程 `DOMMatrix` 会在 iOS Krypton 宿主触发命令缓冲重入覆盖与 `SIGABRT` 闪退 | 改为六参 `ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f)` 或先拷贝为普通 `{ a, b, c, d, e, f }` 对象（`h5-adapter` 已内置兜底） |
| `perf.decoded-image-rgba-budget` | 提醒 | 包内图片（含 GLB 内嵌纹理）未压缩 RGBA8 像素总量超过 `40 MB`，同时驻留易引发移动真机 OOM | 按场景按需加载并及时释放贴图与 `Image` 引用，按实际显示尺寸降分辨率与合并紧凑图集 |
| `perf.large-font-asset` | 提醒 | 单个 `.ttf` / `.otf` / `.woff2` 字体文件超过 `1 MB`（常见于未裁剪全量 CJK 字库），宿主注册与字形缓存常驻内存高 | 按作品实际文案子集化裁剪字体至 `1 MB` 以内，或改用系统无衬线字体 |
| `perf.decode-audio-data-budget` | 提醒 | 业务脚本调用 `decodeAudioData()` 且包内音频总量超过 `1 MB`，解码为未压缩 Float32 PCM 后内存约膨胀 10 倍 | 长 BGM 与旁白改用流式 `new Audio()` / `dy.createInnerAudioContext()`，仅对极短音效使用 `decodeAudioData` |
| `perf.large-video-asset` | 提醒 | 包内 `.mp4` / `.webm` / `.mov` 视频总量超过 `10 MB`，真机解码缓冲与多路驻留开销高 | 降低视频分辨率与码率、按需移入详情分包，切后台/离屏及时 `pause()` 并复用或 `destroy()` |

同一个文件里同一条规则只报一条，`message` 末尾列出行号（「第 23、29 行等，共 25 处」），`line` 是第一处。引擎和第三方库的文件（`vendor/`、`lib/` 下，或 three、cocos2d、laya、phaser 等文件名）跳过常规业务源码提示类规则。

### 性能相关静态线索

`perf.three-*` 和 `perf.webaudio-*`（含未检测 `dyPassThrough` 的无滤波合成音提醒 `perf.webaudio-filter-noise`）为源码模式匹配，标出可能需要结合上下文与真机环境核实的位置；不证明运行频率、泄漏或真机性能问题，也不替代实测。包体数据与运行时数据见[性能数据](performance-data.md)。

### 互动内容产物（`game.js` + `game.json`）

| 规则号 | 级别 | 意思 | 改法 |
|---|---|---|---|
| `minigame.game-json` | 错误 | `game.json` 不是有效的 JSON | 改正 |
| `minigame.project-config` | 错误或提醒 | `project.config.json` 不是有效的 JSON（错误），或没有这个文件（提醒，打包时补上） | 改正；没有就不用管 |
| `minigame.convert` | 错误 | 把产物的 JS 模块转成宿主能加载的形式时出错：ES 模块里的语法错误（`message` 是 esbuild 的原文），或者 H5 转出的产物缺了业务模块 `dy-web-game.js` | 照 `message` 和行号改；缺 `dy-web-game.js` 的，回到 H5 工程重新 `check`，不要手改产物 |

规则号以 CLI 的输出为准：遇到这里没有的，照它自带的 `message` 和 `fix` 改。
