# Canvas 2D 四阶段适配与验收

以[转换与产物总览](canvas2d.md)为入口。按原版基线、六模块改写、独立检查和限定返工处理。玩法和宿主事实写入 `feature-list.json`，逐文件改造写入 `progress.md`，验收报告写入 `check-result.json`。沿用模板的四阶段分工，逐文件核对和门禁使用本子 Skill 的 Canvas 2D 检查器。

## 原版基线

1. 为原版源码、构建或 ZIP 记录路径及版本标识。保存可复跑入口、构建或启动参数、视口、方向和运行环境。需要构建或解包时在单独目录产出可运行版本，保留原始输入和可用基线。
2. 运行原版并记录开局、关键操作、主线和失败分支、结算、重开、媒体效果及进度。记录可比较的截图、操作步骤和结果。原版只在交互过程出现的关键界面和特效，也应纳入清单。
3. 在可识别的原版 Web 构建目录、导出目录或 ZIP 上运行 `douyin-interact-bridge-cli check <原版可运行输入> --json`，或复用匹配同一输入的原始报告。目录检查可能生成构建文件，对需要保护的基线使用副本。保存 JSON、退出码和诊断。原始引擎源码无法直接检查时，优先使用其原版导出产物；没有适用输入时记录原因，用运行和源码证据补足能够验证的部分。
4. 将 CLI 诊断、实际 API 调用位置和原版运行行为关联到玩法 ID。兼容诊断用于定位转换风险；原版观察失败时写明阻塞在哪条玩法及缺什么证据。

`feature-list.json` 顶层记录原版输入标识、启动方式、环境、检查报告路径，以及目标 CLI／SDK／容器版本、Feed 和详情方向、接续与冷启动方案。每条玩法记录稳定 ID、必保标记、场景、原版操作和预期结果、证据路径、原 API 与调用位置、目标实现、适用条件、可行性结论和验收断言。为关键素材记录原版路径或程序化生成位置、转换后路径和必要的格式处理。对用户确认的替代方案记录决定及受影响的断言。每条断言明确触发步骤、可观察结果和需要的运行环境。

画面基线按[视觉保真与验收](canvas2d-visual.md#先确定原版视觉依据)关联到实际页面和状态，包含素材引用、图层、主体与 UI；不能只登记素材目录或一张首屏截图。

## 动工前的可行性判断

| 结论 | 何时使用 | 下一步 |
|---|---|---|
| 可直接适配 | Canvas 2D 绘制或目标 `dy` 能力能覆盖现有行为 | 记录目标调用、场景和验证条件。 |
| 可等效实现 | 用 Canvas 2D、触摸映射、包内资源或离线素材可复现必要行为 | 写清原版对照标准和可见差异。 |
| 需用户确认 | 替代会影响规则、操作、关键表现或必保范围 | 记录影响和可选方案，回传 `needs_user_decision`。 |
| 缺少可行实现 | 已核实目标有能力缺口，必保玩法无等效路径 | 回传 `needs_user_decision`，由用户决定交付范围。 |
| 环境或证据缺失 | 缺运行环境、可运行输入、素材或核验条件，必保项无法下结论 | 记录缺口和恢复条件，回传 `environment_blocked`。 |

- **分别核实 Feed 和详情。** 按作品实际方向分别声明 Feed（`feedOrientation`）与详情（`deviceOrientation`），按[主入口规则](../container.md#32-按钮与主入口)接入详情（外竖里竖／外竖里横默认使用自绘按钮，也允许纯 Feed 模式或用 `dy.setBtnVisibility(show)` 控制平台主按钮；外横里竖／外横里横必须常驻平台主按钮，禁止自绘与 `setBtnVisibility`）。记录各自的视口、手势、返回方式、接续状态、详情直达初始状态，以及画面延展、玩法区域和关键控件的布局依据。需要改变核心交互时回传 `needs_user_decision`。
- **核对宿主能力和适用条件。** 逐项验证容器提供的画布、事件、安全区、媒体、存档等。遇到外部网络依赖，评估包内素材、离线数据或 `dy` 存档。Worker 任务改为主线程分帧或构建期离线处理。原有自由文本交互评估预设选项等替代方案。实时 3D 或着色器计算先还原其玩法作用，再评估替代。替代影响必保玩法时回传 `needs_user_decision`。只在浏览器观察到的能力记为浏览器证据。
- **确定通过条件。** 必保玩法需有原版证据、可执行方案与可观察断言。本流程使用静态检查和无头模拟器。SDK 合同或历史端内样例可用于判断风险，目标 iOS／Android 的运行表现记为未验证。用户确认替代方案后同步更新交付范围和断言。

## 逐文件核对

1. 用专项脚本的 `files[]` 取得可确认的 API 与行号，结合 `scanned_files` 和实际启动链定位附加调用，尤其是跨文件传对象、动态分包和框架封装。原版基线保存首次结果，候选每轮更新。
2. 打开每个使用 API 的文件，按 [API 索引](canvas2d-api.md)辨明对象、参数、重载与场景，再按[能力矩阵](canvas2d-compat.md)和[改写配方](canvas2d-recipes.md)决定实现和验证方式。所有已识别调用都要入记录。排障时查[问题库](canvas2d-badcases.md)。
3. 在 `progress.md` 的 `## API 逐文件核对` 段落中为每个命中文件写一行。文件名采用扫描报告的相对路径。API 名用反引号包起来并与 `files[].uses` 一致，补充实际参数、替代、所需环境和验收证据。

```markdown
## API 逐文件核对

| 文件 | API | 目标结论 | 改动与证据 |
|---|---|---|---|
| view.js | `Canvas.getContext(2d)`、`CanvasRenderingContext2D.setTransform`、`CanvasRenderingContext2D.drawImage` | Web 实测通过，普通离屏画布缓存 | 九参数恢复局部背景，关联拖动用例及两档 DPR 截图 |
```

独立验收时用 `--progress "$artifact_dir/progress.md"` 核对每个命中文件都有唯一一条记录、API 齐全且结论与证据栏已填写。证据有效性、未识别调用和像素结果由独立审阅核实。无已知命中的报告仍需核对真实入口和覆盖范围。

## 静态检查方案

CLI `douyin-interact-bridge-cli check <工程> --json` 已原生内置 Canvas 2D 能力矩阵与业务策略检查（输出 `canvas2d` 字段与 `canvas2d.*` 规则）、Canvas 2D 移动端性能静态告警（`perf.canvas2d-*`）、大图预算（`asset_budget.packages[].oversized_images`）、Node 容器探针 2D 边界仿真（`container.canvas2d-*` 与 `draw_2d_calls`）以及多引擎 `--harness-dir` 落盘审计（自动生成与 `check-canvas2d.py --progress` 兼容的 `## API 逐文件核对` 4 列表格）。

需要离线复核源码或 ZIP 的精细词法追踪和 `verify-canvas2d-report.py` 严格报告核验时，配合执行子 Skill 的 [Canvas 2D 专项脚本](../../scripts/check-canvas2d.py)（基于同源能力表 [canvas2d-capabilities.json](../../scripts/canvas2d-capabilities.json)）。退出码 `0` 表示脚本未检出阻塞项，`1` 表示有静态阻塞，`2` 表示输入或入口无效。CLI 与专项原始报告分别保留，在 `check-result.json` 汇总。

### 检查顺序和范围

1. **源码定位。** 从候选入口、Feed、详情和运行时分包加载点追踪可达业务代码，识别画布来源与 `getContext('2d')`、变量别名、可确定的模块导入、返回值及解构。检查点支持 `ctx.method()`、字面量方括号和可静态求值的常量方法名；进一步追踪 `Canvas → Context → Gradient／Pattern／ImageData／TextMetrics`、`AudioContext → 节点 → AudioParam` 等实际使用的对象链。记录使用的重载、绘图源或属性及关联玩法。区分纯探测、带等效替代的调用和缺少可执行替代的调用。
2. **交付 ZIP 复核。** 从 `game.js` 追踪配置声明、动态入口及可执行分包，核对捆绑依赖中的实际调用、适配模块是否加载、运行入口能否到达兜底，以及 Feed 和详情的最终出画路径。适配模块必须覆盖实际缺失的成员和所用参数；只有同名函数、配置注释或 SDK 类型声明时继续核实。按候选本身检查，源码和产物重复项合并定位，产物独有项保留包内路径。
3. **裁决与留证。** 逐项对照[目标能力证据](canvas2d-compat.md#如何使用能力证据)，记录 `玩法 ID、场景、API／参数、源码文件行、产物路径、Web 策略、H5 适配、目标宿主、触发或缺口、建议修复`。区分阻塞、待验证和已有替代。遇到动态派发、压缩或模块解析限制造成的未知调用，沿可达路径补无头场景证据，模拟器无法观察的宿主行为标为未验证。

脚本跟随 HTML 脚本、互动内容入口、声明的分包入口和可解析的模块引用，再用词法扫描识别能够确认的对象与成员。源码构建入口不同可用 `--entry` 显式指定，多个入口重复传参。动态模块、复杂别名、传参、对象属性存储、解构、模板插值或混淆代码需要补人工追踪。脚本可确认简单的 `typeof` 判断加 `else` 替代路径，仍需验收替代结果。检查只随可解析的业务模块展开，另查实际运行依赖和生成产物。对函数内调用需结合实际可达场景，构建期工具可以保留在业务入口之外。

- 在源码和 ZIP 上核对 `canvas2d.review-text-decoder` 与 `canvas2d.review-rgb-syntax`。新版 CLI 的 `h5-adapter` 已内置 UTF-8 / ASCII / Latin-1 解码与空格分隔 `rgb()/rgba()` 归一化兜底；其他非 UTF-8 编码需核实数据与包内解码路径，Canvas 颜色仍建议改用逗号分隔或十六进制。遇到业务捕获并只输出 warning 的初始化错误，运行用例须断言核心资源和首屏画面已出现。按[赛道初始化与颜色故障](canvas2d-badcases.md#c2d-04)用原数据和候选 ZIP 复测，保留两端实际出画证据。
- 核对 `canvas2d.review-destination-in-bounds`、`canvas2d.review-gradient-fill-opacity` 以及容器探针的 `container.canvas2d-destination-in-bounds`、`container.canvas2d-gradient-alpha-bleed`、`container.canvas2d-oversized-canvas`、`container.canvas2d-unsupported-prop`。参考[圆形遮罩越界](canvas2d-badcases.md#c2d-05)和[渐变继承前次填充的透明度](canvas2d-badcases.md#c2d-06)中的复现步骤，在无头模拟器检查同一状态下的圈外像素与宝石内部填色。
- 遇到 `canvas2d.unsupported-advanced-blend-mode` 错误时，按 [C2D-16](canvas2d-badcases.md#c2d-16) 替换对应的混合效果，重新运行 `check`，通过后再打包。动态切换的效果可能在启动后才出现，需进入对应场景对照浏览器和真机上的人物明暗、透明边缘和背景细节。
- 遇到离屏 Canvas 分配提示时，按 [C2D-17](canvas2d-badcases.md#c2d-17) 区分初始化缓存与持续分配。静态扫描无法确认连续帧数，进入对应场景运行无头自检。

### 六个模块的检查点

| 模块 | 现有 CLI 线索 | 专项静态检查及后续取证 |
|---|---|---|
| 入口与宿主 | `h5.webgpu`、`h5.canvases`、入口与分包依赖检查 | 确认可达上屏入口是 2D，追踪延迟初始化、旧引擎和真实 DOM 依赖。2D 字样或离屏画布只能作为线索。 |
| 画布与渲染 | 通用语法、依赖和最终产物校验 | 对照实际方法、属性与签名；特别复核裁剪／命中、渐变、`Path2D`、文字度量、像素写回和实例的来源。宿主与 Web 有分歧时分别记录所需的运行证据。 |
| 尺寸与触控 | `h5.canvas-input-coordinates`、`h5.dom-size` | 统一核对 `clientX/Y` 与 `canvas.getBoundingClientRect()` 显示矩形配对（严禁读非契约字段 `event.canvasX/Y`），检查 resize、安全区重排与监听清理。双 DPR 实测目标与相邻热区、拖动终点和取消。 |
| 场景与生命周期 | `h5.orientation`、`package.feed-ready-missing`、`container.custom-detail-button-forbidden`、`package.legacy-detail-request` | 分别核对 Feed 和详情页的方向配置、入口模式、分包路径和 Ready。按对应主入口模式验证同实例往返（纯 Feed 模式验证 Feed 内闭环），用独立详情冷启动核对入口和初始化。 |
| 资源与媒体 | `common.ogg-audio`、`h5.unused-audio`、`common.runtime-audio`、`common.native-audio-param` | 核对包内路径、延迟加载、绘图源、受控音视频 API、`AudioParam` 来源和替代路径。音频初始化、播放进度、合成与实际声音效果分别判定。 |
| 扩展 API | `h5.runtime-network`、`h5.socket`、`h5.worker` | 确认业务代码只读取包内资源，检查外部请求和存档路径。确认交付运行链路已移除 Worker，实测存档错误处理和替代计算的玩法结果。 |

CLI 线索以该版本实际返回为准，现有规则的严重性保留原始输出。专项报告的主要结论如下。

| 审阅标签 | 何时判定 |
|---|---|
| `canvas2d.unsupported-member` / `host.unavailable-api` | 可执行模块出现目标档已知不可用的直接调用或成员访问，脚本报错。核实实际路径后替换，或确认保护条件及能保留体验的替代。 |
| `canvas2d.verify-fallback` / `canvas2d.unverified-method` / `canvas2d.unresolved-call` | 保护分支、待验证成员或无法解出的动态名称由脚本提示。`roundRect`、`createImageData` 等需要的兜底要核实 ZIP 可达路径及实测结果。 |
| `audio.runtime-synthesis` / `audio.review-pcm-write` / `audio.review-synthesis-call` | 确认的振荡器等运行时合成报错。PCM 写入和合成库线索需追踪数据来源及播放路径，确认为运行时合成就转成包内静态资源。 |
| `canvas2d.drag-full-clear` / `canvas2d.review-renderer` | 指出拖动模块里疑似整屏清除、其他渲染后端或尚未辨明的画布上下文。分别通过拖动采样和最终出画路径核实。 |
| `canvas2d.progress-incomplete` | 提供 `--progress` 后发现已识别文件、API 或记录字段缺失，独立验收暂缓。 |

### 网络、包内资源与存档

- 对源码和交付 ZIP 的 Feed、详情及可达依赖核对业务调用。直接调用 `request`、发起外部网络访问、引用非包内资源或使用其他持久化 API 存档均为阻塞项。专项脚本可定位的违规分别记为 `canvas2d.business-network`、`canvas2d.package-resource` 或 `canvas2d.archive-only`。CLI 原始报告中的网络警告也需要逐条裁决。
- 对 `canvas2d.review-resource-path` 提示的动态路径、请求方法和 `.src` 缺失文件，以及第三方封装、样式与配置中的资源引用，补查实际加载路径。核实缺失文件所在分支是否可达，确认正常及失败分支只读当前场景可访问的包内文件，且文件确实在目标 ZIP 中。必验路径未查明前，静态验收保持待核实。
- 核对存档入口、自动保存、读取失败和回退分支，确认业务持久化只经过 `dy.loadArchive()` 和 `dy.saveArchive()`。保留官方 SDK 和 Web 模拟器内部实现的归属证据。把审核结论、行号或产物路径写入 `check-result.json`。

## 固定候选产物

以 `feature-list.json`、原版证据和候选产物为输入独立验收。将候选源码视为只读；需要隔离 CLI 生成文件时，在同内容的检查副本运行。固定候选版本与产物 SHA-256，报告和截图放在互动内容打包目录外。

完整交付按[快速直通轨 Step 5](fast-track.md#full-verification)调用验收脚本。它复用下文的 ZIP 命令，保存实际退出码及原始报告，并按同一 ZIP 的 SHA-256 校验无头和原版对照证据。下列独立命令仍可用于诊断。

使用已安装的 `douyin-interact-bridge-cli`。以 `--help-json` 核实命令能力，用 `auth status --require-access --json` 核实授权。需要用户授权时回传具体条件。Windows/macOS/Linux 统一优先用 CLI 内置无头自检（`douyin-interact-bridge-cli preview ... --json --no-open --port 0 --selftest-browser auto`；macOS/Linux 亦可用 [web-preview.sh](../../scripts/web-preview.sh)）。`skill_dir` 是 `douyin-interact-bridge-skill/` 根目录的绝对路径，`candidate` 是候选工程目录，`artifact_dir` 是已创建的工程外记录目录，`actions` 指向操作用例。

```bash
douyin-interact-bridge-cli check "$candidate" --json > "$artifact_dir/check-source.json"
python3 "$skill_dir/scripts/check-canvas2d.py" "$candidate" \
  --progress "$artifact_dir/progress.md" > "$artifact_dir/static-source.json"
douyin-interact-bridge-cli pack "$candidate" --out "$artifact_dir/candidate.zip" --json > "$artifact_dir/pack.json"
```

从成功的 `pack.json` 读取 `zip` 和 `sha256`，将 `zip` 设为下列命令的输入。每步记录退出码和原始 JSON，前一步成功后才执行依赖它的步骤。保留各场景的诊断，以便一次汇总能独立执行的失败项。

```bash
douyin-interact-bridge-cli check "$zip" --json > "$artifact_dir/check-zip.json"
python3 "$skill_dir/scripts/check-canvas2d.py" "$zip" > "$artifact_dir/static-zip.json"
# Windows/macOS/Linux 通用（macOS/Linux 亦可用 bash "$skill_dir/scripts/web-preview.sh" selftest "$zip" ...）：
douyin-interact-bridge-cli preview "$zip" --json --no-open --port 0 --selftest-browser auto \
  --actions "$actions" \
  --evidence "$artifact_dir/feed" > "$artifact_dir/feed-selftest.json"
douyin-interact-bridge-cli preview "$zip" --json --no-open --port 0 --selftest-browser auto --scene detail \
  --evidence "$artifact_dir/detail" > "$artifact_dir/detail-selftest.json"
```

上例为完整自检。多份 `--actions` 用例分别运行，使用各自的报告和截图目录。同一产物单独跑一次详情冷启动。`--actions` 覆盖 DPR 1、2 的 Feed 启动、操作、纯等待推进与同实例往返。`--scene detail` 覆盖 DPR 1 的独立详情冷启动；常规转换不要求自写独立 Playwright 脚本，DPR 2 独立详情冷启动等未覆盖窄项在报告中登记 `not_covered` 即可。

专项脚本默认使用 `web-policy-v1`。需要对照历史 Android 详情问题时，可用 `--target web-policy-v1 --target android-detail-41.5.0-sample` 追加静态参考档，报告仍按实际 Web 运行环境记录。

### 准备操作用例

每个 JSON 文件用 `steps` 写 1–12 步。阶段名为 `feed`、`detail` 或 `feed-return`。**优先使用零裁图的 `id` + `canvas_point: { "x", "y" }`（0–1 相对画布坐标）+ `expect.region_change`**，避免手截按钮 PNG 模板；Feed 和返回 Feed 支持 `tap` 与 `wait`，详情支持 `tap`、`hold`（100–4000ms）、`drag`（100–4000ms，附 `dx`/`dy`）与 `wait`（100–10000ms 纯等待，无需 `target`/`canvas_point`，仅需唯一 `id`）。`target` 以及 `expect.appear`/`disappear`（PNG 模板）仅作为可选精确匹配方式。框架按钮模式由模拟器点击宿主按钮切到详情；自绘入口模式在 `feed` 阶段末尾增加一步点击自绘入口，使用 `canvas_point` + `expect.scene: "detail"`（无需裁图，且避免跨场景 `region_change` 尺寸不一致），并可在 `feed-return` 阶段末尾再点击一次以覆盖二次进详情回归。

```json
{
  "steps": [
    {
      "id": "detail-wait-progress",
      "name": "纯等待验证动态画面或视频推进",
      "scene": "detail",
      "gesture": { "type": "wait", "duration_ms": 1800 },
      "expect": { "region_change": { "x": 0.1, "y": 0.15, "width": 0.8, "height": 0.65, "min_fraction": 0.02 } }
    },
    {
      "id": "detail-drag",
      "name": "详情页拖动核心元素",
      "scene": "detail",
      "canvas_point": { "x": 0.5, "y": 0.65 },
      "gesture": { "type": "drag", "duration_ms": 480, "dx": 75, "dy": 40 },
      "expect": { "region_change": { "x": 0.1, "y": 0.2, "width": 0.8, "height": 0.6, "min_fraction": 0.02 } }
    }
  ]
}
```

该例说明数据格式。实际目标和区域断言按当前互动内容画布比例配置；`--actions` 从 Feed 启动并同实例往返，**禁止自起 `http.server` 或自写 Playwright 预览套壳脚本**。

有详情开始按钮时，在同一次往返回放中编排 `detail` 和 `feed-return` 两步。详情点开始应出现局内状态；需要验证连续帧推进或等待自然结算时，直接追加 `gesture: { "type": "wait", "duration_ms": 1500–10000 }` + `expect.region_change`，无需另写独立无头脚本。

## 通过条件

| 检查 | 需要的证据 |
|---|---|
| 产物与配置 | 工程 `check`、`pack` 和 ZIP `check` 均成功，逐项核对警告的实际影响。检查入口、包体、主包和详情分包。确认 Feed 和详情页的实际显示方向分别符合配置，详情主入口配置正确，交付运行链路已移除 Worker。清零静态专项阻塞。 |
| 网络、资源与存档 | 源码与 ZIP 都通过[专项检查和人工追踪](#网络包内资源与存档)。业务调用无 `request` 和外部网络依赖，静态素材均可从包内读到，业务存档只用两个 `dy` 存档 API。 |
| 上屏绘制 | 核对 ZIP 中 `game.js` 及可执行分包的可达渲染入口，结合运行证据确认 Feed 和详情均由原生 Canvas 2D 出画。只有检测到 2D 上下文或只看到首帧，覆盖还不足；需要验证实际出画路径。 |
| 全屏与安全区 | [分别检查](#全屏与安全区验收)两场景的背景覆盖、关键元素避让及触控命中，保存整容器截图和布局证据。 |
| 视觉保真 | 按[状态成对验收](canvas2d-visual.md#按状态成对验收)分别核对素材、覆盖、图层、主体与 UI。必要适配有具体依据，视觉失败或未覆盖不能被运行通过抵消。 |
| Feed 点击热区 | 按 720 宽设计坐标核对每个可点按的业务热区不小于 88×88。留存热区尺寸和换算依据，在 DPR 1、2 实测中心、边缘和邻近宿主热区，核对命中及可见反馈。 |
| 业务自由文本 | 检查 Feed 和详情的业务输入控件与事件，实际触发原版存在的命名、作答等流程，确认无自由文本录入、粘贴或自绘键盘。记录经用户确认的替代交互及实际结果。 |
| Feed 显式 Ready | 同步初始化取得 `dy.deferFeedReady()` 回调，首屏实际出画且首个点按操作可用后调用。执行首个操作并保存反馈，核对 `report.first_playable_frame_ms`、`report.scene_7001_mode: explicit` 和 `report.scene_7001_count: 1`。 |
| 首屏加载 | Feed 和详情冷启动均检查最小可用画面及首次操作。核对主包只承担首屏必需的加载，详情和非首屏重资源按需加载。记录首次有效出画耗时、Feed Ready 和操作反馈证据。 |
| Feed 启动和往返 | 用同一份 ZIP 经对应主入口（自绘按钮或平台主按钮）进入详情，实际触发局内开始或首个关键操作，再关闭详情返回 Feed。核对接续状态，点按后验证玩法变化和所需的连续出画，记录 DPR 1、2 的结果（纯 Feed 模式验证 Feed 内交互闭环）。联调真机时另记录 iOS／Android 实际收到的 `type`、`visible` 和 `scene`，按现象区分输入、玩法状态、游戏循环与出画。 |
| 双端字体 | 对最终 ZIP 核对字体文件、实际注册名、字形覆盖和回退，检查同状态下标题、按钮和数字 HUD 的字号、宽度与裁切。Web 与 iOS／Android 实际显示各自记录。 |
| Feed 手势限制 | 从交付 ZIP 的 Feed 事件处理源码追踪到业务动作，确认没有双击、拖动或快速连击规则，并用 `selftest --actions` 的独立 `tap` 验证核心操作。 |
| 详情直达 | 用 `selftest --scene detail` 检查 DPR 1 的冷启动和可见输出；CLI 未覆盖的 DPR 2 详情冷启动在报告记录 `not_covered`，常规转换不自写 Playwright 脚本。 |
| 框架与业务反馈 | 按[宿主通用约束](canvas2d-recipes.md#宿主通用约束)验证唯一详情入口、框架返回与边缘手势。实际触发原版存在的帮助、失败、结算及重试等反馈，检查两场景的反馈在互动内容内容区内呈现。分别核对可见控件、真实调用和场景事件。原版支持重开时，用交付 ZIP 从结算触发重开，按[原版触发时机](canvas2d-recipes.md#3-尺寸与触控)核对事件映射，断言新一局已初始化且核心操作仍可用。 |
| 原版素材与玩法 | 对照原版核对关键画面和音频素材、触发关系、玩法规则、关卡、计分、胜负和重开。记录因宿主变化而调整的输入方式，并用原版预期结果验收相同玩法。素材替换或玩法变动须有用户确认记录。 |
| 核心影片 | 影片承担核心画面时，用同一份最终 ZIP 完成[核心影片验收](#核心影片验收)，记录媒体首帧、连续播放、原有跳章和往返恢复。 |
| 宿主行为与环境 | 每条必验断言记录输入、可见结果、原版对照和覆盖环境。模拟器结果按实际覆盖记录，iOS／Android 端内表现记为未验证。 |
| 音频格式与离线处理 | 核对最终 ZIP 的播放文件为包内 44.1 kHz MP3，记录合成及效果链路到离线文件的映射，确认最终产物无 `common.runtime-audio` 阻断。验证播放、暂停、切页及重播的触发和进度。原版无音频时记录静音。 |
| 拖动与局部重绘 | 局部拖动时静态层保持缓存，更新区域随前后状态正确合成。核对最终触点、取消和 DPR 1、2 的画面。 |
| 拖动中结算与重开 | 适用于支持拖动和重开、且拖动中可结算的作品。用最终 ZIP 保持拖动触点按下并通过玩法触发结算，再松手、重开，用不同标识的新触点拖动。记录触点和拖动前后的反馈，断言被操控对象按预期移动。用例未执行则记为未覆盖。 |
| 优化 | 适用时附同一 `dy` 环境下转换版与优化版的采样和比较；约定指标达成，受影响的必保玩法通过。缺少可比条件时写明证据缺口。 |

无头命令退出成功且 JSON `ok: true` 后，继续核对 `selftest` 的 `startup`、`round_trip`、`actions`、各 DPR 和步骤结果，结合 `selftest.error`、`report.errors` 与日志判断。对详情主入口、开始、结算、重开及真实存在的次级入口，尽量编排进单份 `--actions`（可配合 `wait` 步骤）验收；确有无法覆盖项直接按清单登记 `not_covered`，严禁自造 Playwright 套壳或克隆改难度副本刷终局截图。

**核对 Web 兼容报告。** 在含双层策略的模拟器读 `report.compatibility` 的 `api/status/reason` 和 `report.unsupported_api`，同时保留日志。`filtered` 需要定位调用是否让必验断言失败，或有已执行且结果等效的替代；业务捕获异常后仍需检查相关记录。`ignored` 查依赖该副作用的玩法，`limited` 核对模拟器可观察范围并记录缺口。报告可能去重、截断或晚于某条操作返回，空列表只作为已有采样的证据。缺少这些字段时核实实际使用的模拟器版本并标记覆盖缺口。

### 无头自检分级与证据复用

按[主 Skill 的无头自检分级](../preview-selftest.md#无头自检分级)执行。首次预览或调试、首次迁移交付和本次上传前验收，跑完整无头自检。已有完整基线后的局部返工，重跑原失败断言、改动点和相邻回归的双 DPR 用例。涉及 SDK、公共绘制、输入、安全区、生命周期、打包分包或影响范围不明确时，升级完整自检。同一产物重开和服务恢复可做基础自检。迁移中途的针对性排错保留基线缺项，首次交付前补齐完整验收。

直接复用证据时核对 ZIP 哈希、CLI／模拟器构建和策略版本、浏览器、场景、DPR 和用例素材。局部修改后按影响补验，报告注明旧基线、复用范围和本次实际执行项。用例采样、失败复现、补测和截图均在无头环境运行。

`check-result.json` 记录 ZIP 路径与 SHA-256、CLI／SDK／容器版本、模拟器构建与策略版本、浏览器环境、原始检查报告路径、警告结论、静态专项结果及 `progress_audit`、Web 兼容诊断，以及每条断言的 ID、场景、结果（通过、失败、未覆盖）和证据。必验项均有通过记录才进入用户复核。非必验项的缺口随报告交付。缺证据且受已确认的环境条件阻塞时回传 `environment_blocked`。实际产品问题进入返工。

### 核心影片验收

对同一份最终 ZIP，在无头 Web 模拟器用 `douyin-interact-bridge-cli preview "$zip" --json --no-open --port 0 --selftest-browser auto --actions ...`（macOS/Linux 亦可用 `web-preview.sh selftest --actions`，结合 `wait` + `region_change` 断言连续帧推进与跳章切幕）及 `--scene detail` 跑下列用例。Feed 启动和往返沿用 DPR 1、2，详情独立冷启动沿用[固定候选产物](#固定候选产物)的覆盖方式；严禁自起 `http.server` 或手写盲拍 Playwright 脚本。原版存在跳章、循环或重播时实际触发相应操作。

| 用例 | 观察结果 |
|---|---|
| Feed 冷启动 | 在独立会话确认首屏出画、控件可用和显式 Ready。按原版触发方式核对应在 Feed 播放的内容。 |
| 详情冷启动 | 从详情入口独立打开，确认首屏和首次操作。详情有影片时，核对初始播放位置并采样媒体首帧与后续画面。 |
| 连续播放与跳章 | 在应播放的场景采样同一段落的多个时点，核对实际画面随原版时序推进。跳章后校验目标段落的画面和后续推进。播放事件和时间可辅助定位，截图或画布采样用于确认实际出画。 |
| Feed → 详情 → Feed | 按对应主入口模式（外竖自绘入口或外横平台主按钮）同实例往返，核对各场景的播放位置及暂停／继续行为符合原版。若交付包内实装了媒体兜底，触发对应失败分支并确认画面与输入能恢复。 |

在 `check-result.json` 关联当前 ZIP 的 SHA-256、媒体路线、主包及 ZIP 体积、场景、DPR、浏览器版本和证据。

- **时间。** 分别记录场景加载至首次有效画面、Feed `report.first_playable_frame_ms`，以及播放触发至首个实际绘制的影片画面。注明计时起点。`onCandraw` 作为绘制就绪线索，媒体首帧以画布实际出画为准。
- **内存。** 用同一浏览器、场景、DPR 和采样口径记录加载前、连续播放期间、退出或释放后的样本及差值。只采到 JS 堆时明确写作 JS 堆，播放解码或图形占用等不可见项记为未采集。无法获取可比样本时记录原因，按可用的包体、首帧及播放证据选择路线。

### 全屏与安全区验收

用同一份 ZIP 复核以下场景。Feed 首屏和同实例往返覆盖 DPR 1、2，独立详情冷启动按[自检覆盖范围](#固定候选产物)单列。每个场景保存含宿主框架的整容器截图，记录容器逻辑尺寸、画布显示和位图尺寸、背景绘制范围、当前 `safeArea`／`avoidAreas` 快照，以及关键元素的绘制边界、操作命中区和实际触点。几何比较使用同一套容器逻辑坐标。

- **画面完整。** 在整容器截图中检查背景与可延展画面覆盖四边，核心玩法、操作反馈与关键文字在框架覆盖后仍完整可读，同时核对互动内容画面与宿主控件的对比度。发现沿安全区或避让区边界的暗带时，对照互动内容画布和整容器截图确认绘制来源，清理业务画布上由安全区坐标生成的装饰。画布尺寸和 DPR 用于确认画布覆盖，实际出画用截图和绘制证据确认。
- **视觉保真。** 按[视觉参考](canvas2d-visual.md)成对检查对应状态的原版、完整互动内容画布、整容器截图与绘制来源。检查实际背景覆盖，包含锚点偏移后露出的兜底底色；分别核对图层、素材、主体和 UI 的变化。各项单独记录通过、失败或未覆盖，不再用“未见新增遮罩”作为画面专项的整体通过依据。
- **操作合理。** 关键文字、按钮及必须完整操作的区域在安全区内，绘制边界与命中区均避开宿主占位和手势热区。实际验证主操作是否容易找到并完成，点击控件边缘和相邻热区时是否命中预期对象。随场景调整位置的控件记录切页前后坐标及各自的触控结果。快照缺失时记录兜底布局和待验范围。

| 场景 | 操作与通过条件 |
|---|---|
| Feed 首屏 | Ready 后取全屏截图，核对顶部、右侧互动列、底部与详情入口。实际点按主要控件及其边缘，确认命中与可见反馈一致。避让区域内的手势保留给宿主。 |
| 详情冷启动 | 独立进入详情，确认背景覆盖详情视口，关键元素按详情快照重新定位。实际触发首个可玩操作，核对边缘命中。有拖动的玩法验证末端、取消及靠近避让区时的行为。 |
| Feed → 详情 → Feed | 通过真实入口往返，确认背景随各场景尺寸铺满，关键元素随着安全区变化重排，返回后可点按且应接续的玩法状态正确。 |

## 保留用户复核入口

本地验收通过后，将 `douyin-interact-bridge-cli preview "$zip" --scene feed --no-open` 作为常驻会话运行，交付 CLI 输出的完整模拟器 URL，并保留进程。用户明确要求看效果、试玩、预览或调试时，按[可见预览](../preview-selftest.md#可见预览)打开，优先复用现有会话。指定查看已验收的详情冷启动时用 `--scene detail`。若会话失效，用同一份已验收 ZIP 重新启动并更新入口。

回传 `ready_for_user_review` 时附 ZIP、SHA-256、完整 URL、验收等级、覆盖范围、报告和复核步骤。用户复核绑定该 SHA-256。候选变更后按分级复测并交付对应报告。用户已明确要求上传时，由调用方按[主 Skill 上传规则](../../SKILL.md#6-上传带上标题和封面)接续，按待上传版本和本次上传流程核对完整验收。投稿按主 Skill 规则 7 接续。

## 问题记录与复测

在 `check-result.json` 随断言维护问题清单，每项记录稳定问题 ID、关联玩法和失败断言、预期与实际、复现步骤、环境、日志或截图、候选 SHA-256、已尝试的改动及复测结果。一个根因对应多个失败时合在同一问题下。已知问题在候选更新和用户复核期间沿用原 ID 与次数。

1. 依据复现定位源文件和 API，小步修复。完成一次针对该问题的代码改动并复测后计一次。授权、浏览器、设备或其他验证环境故障单独处理；无法复测时记录阻塞条件，恢复后再确认本轮结果。
2. 更新 ZIP 并重新静态校验，按[无头自检分级](#无头自检分级与证据复用)复跑原失败断言、受影响链路和相邻回归。符合完整自检条件时升级验收。出现回归时保留证据和最近可用基线。
3. 同一问题两次修复并复测仍未通过时，回传 `manual_triage`。附最小复现、两轮变更、两轮证据和最近可用基线。已复验的共性问题在 `progress.md` 标记适用条件和可复用的检查点，后续据此更新宿主映射、检查规则或回归用例。
