# 切场景与操作自检

在工程目录、互动内容产物目录或 ZIP 上运行自检。H5 工程先用 `check --json`。LayaAir 和 Cocos 源工程先用 `pack --json`，默认输出可通过工程目录预览，也可以直接指定打包得到的 ZIP。自检与可见预览使用同一份产物。自动触控自检支持 **Windows、macOS 与 Linux**，使用隔离的无头 Chrome、Chromium 或 Edge，结果输出为 JSON。**所有等级、所有阶段的自检（含采样、故障复现、补充触控和截图）都必须通过 CLI 内置无头自检执行**；无头环境不可用时按[标准阻塞上报规范](../SKILL.md#标准阻塞上报规范)立即停机上报阻塞，**严禁**手写 CDP/Playwright 替代脚本、**严禁**改用鼠标事件顶替触摸、**严禁**切换可见浏览器完成自检。

```bash
# 跨平台统一命令（Windows / macOS / Linux 均可直接运行，CLI 内置自动探测本机浏览器）
# 基础：Feed 启动和往返
douyin-interact-bridge-cli preview <目录或 ZIP> --json --no-open --port 0 --selftest-browser auto --scene feed
# 独立详情冷启动；完整验收必跑，针对性验收按影响范围选择
douyin-interact-bridge-cli preview <目录或 ZIP> --json --no-open --port 0 --selftest-browser auto --scene detail
# 完整/针对性操作验收：分别传入全套用例或受影响用例
douyin-interact-bridge-cli preview <目录或 ZIP> --json --no-open --port 0 --selftest-browser auto --actions <用例.json> --evidence <截图目录>

# macOS / Linux 也可继续通过封装脚本调用（等价于上述 CLI 命令）
bash <脚本绝对路径> selftest <目录或 ZIP> --scene feed
bash <脚本绝对路径> selftest <目录或 ZIP> --scene detail
bash <脚本绝对路径> selftest <目录或 ZIP> --actions <用例.json> --evidence <截图目录>
```

## 单变量排障顺序与严格验收口径

自检异常或超时时，必须按以下顺序**逐项隔离变量**，严禁在未确认产物版本时同时重启服务、换端口、改探测脚本：

1. **先锁产物版本（防旧 build 混排）**：先核对源码修改后是否已重新执行 `check --json` / `pack --json`（CLI 的 `detectStaleBuild` 也会拦截源码新于 `.douyin-interact-bridge-cli/build` 的旧产物），确认待测目录或 ZIP 是最新产物。
2. **再查端口与会话状态**：默认使用 `--port 0` 随机端口隔离运行，排查是否有残留预览进程或端口冲突。
3. **再查浏览器与运行环境**：确认 `--selftest-browser auto`（或 `DOUYIN_PREVIEW_HEADLESS`）能否找到本机 Chrome / Chromium / Edge；若报退出码 3 或 `selftest_blocked: true`，立即停机按 5 栏阻塞模板上报，禁止手写替代脚本。
4. **最后查操作用例与断言**：根据结构化步骤输出中的 `stage`、`error_code`、`point`、`observed` 定位是目标未找到、触控越界还是业务无响应。

**严格验收口径（防假绿）**：

- 验收只认 CLI 内置自检产出的真实 `touch` 派发结果（`selftest-report.json` 及 JSON 顶层 `ok: true`）。
- 任一 DPR 或场景只要发生降级（例如改用鼠标事件替代触摸）、跳过或未能走完真实触摸链路，该项**只能记为 `not_covered` 或 `failed`**，**严禁**合并计入通过套数（例如不得把“DPR1 触摸 + DPR2 鼠标”汇总记为双 DPR 触摸通过）。

- Feed 自检先验证启动。平台主按钮模式（含外横里竖／外横里横）点击宿主按钮。自绘模式（外竖里竖／外竖里横）必须用 `--actions` 在 Feed 里实际点击画布按钮，确认进入详情并返回；自绘模式缺少操作用例或未实际切页时，切页往返与操作均保持 `not_covered`。纯 Feed 模式（内容全放 Feed，无自定义按钮也无平台主按钮）需在 `--actions` 用例顶层显式声明 `"feed_only": true`（且仅包含 `feed` 步骤），验证 Feed 启动与交互即通过（`actions: passed`、`round_trip: not_covered`）。点击自绘入口的跨场景步骤优先使用零裁图的 `canvas_point` + `expect.scene: "detail"`（无需手截 PNG，也避免 `region_change` 跨场景截图尺寸不一致）；在 `feed-return` 阶段末尾再次点击自绘入口并断言 `expect.scene: "detail"` 时，自检会自动补跑 `reenter-detail` 二次进详情与画布出帧门禁。对每次切页记录视口、画布出帧、互动内容监听器是否被调用，并内置**视口像素防黑屏/纯色门禁**（`selftest.visuals` 输出 `non_black_ratio`、`luma_mean`、`luma_std`，并在 `selftest.webgl_errors` 捕获 WebGL 着色器编译/链接失败与 `webglcontextlost`）；Feed 首帧、Detail 切页、Feed 返回及 `--scene detail` 冷启动若持续黑屏或纯色占位（`non_black_ratio < 0.05` 或 `luma_std < 4.5`）将直接判失败，同时在传 `--evidence` 时输出对应阶段截图供人工/Agent 对照原版视觉验收。自绘模式同时核对整卡画面只有一个详情入口、相邻玩法控件正常。
- 详情冷启动单独运行，会同时执行视口像素防黑屏/纯色门禁与证据截图输出，报告不会把它计作同一局的场景往返。
- 提供 `--actions` 时，从独立的 Feed 会话分别以 DPR 1 和 2 执行同一份用例。`selftest.pixel_ratio_runs` 分别记录两次结果。JSON 的 `selftest.startup`、`selftest.round_trip` 和 `selftest.actions` 汇总为 `passed`、`failed` 或 `not_covered`。`--evidence` 写入带 `dpr-1` 或 `dpr-2` 前缀的截图。没有操作用例时，`actions` 为 `not_covered`，首帧和运行日志只证明启动情况。
- **推荐顺序**：`check` 0 error 后先执行 `pack` 落盘生成可交付 ZIP，再对产物执行无头自检（若自检发现问题并修改了源码，修完后重新 `check` + `pack`），避免反复调优自检导致未出包。

### 不同入口模式如何编写 `--actions`（先看方向，不要混淆）

| 当前入口模式 | 适用方向 | 是否要在 `actions.json` 里写“点击入口切页”步骤 | `actions.json` 应该写什么 |
| --- | --- | --- | --- |
| **平台主按钮**（`customDetailEntryButton: false`） | **全部外横**（外横里竖／外横里横），以及选用平台主按钮的外竖 | **不要写**（CLI 自动点击宿主按钮完成 Feed ↔ 详情往返） | 只写**局内玩法操作**步骤（按 `scene: "feed"` / `"detail"` / `"feed-return"` 分组）；若仅验证启动与切页往返，直接无参运行 `selftest` 即可 |
| **外竖自绘入口**（`customDetailEntryButton: true` + `dy.enterDetail()`） | 外竖里竖／外竖里横（默认） | **必须写**（宿主按钮已隐藏，CLI 不知道画布按钮坐标） | 用下方 2 步模板填入自绘按钮中心比例坐标 `canvas_point` 触发切页，并按需追加局内玩法步骤 |
| **纯 Feed**（`customDetailEntryButton: true`，无详情入口） | 外竖纯 Feed | **不要写** | 顶层显式加 `"feed_only": true`，只写 `scene: "feed"` 的局内玩法步骤 |

**仅外竖自绘模式**使用的切页最小模板（平台主按钮模式不要套用此模板）：

```json
{
  "steps": [
    {
      "id": "feed-enter-detail",
      "name": "点击自绘入口进入详情",
      "scene": "feed",
      "canvas_point": { "x": 0.5, "y": 0.82 },
      "gesture": { "type": "tap" },
      "expect": { "scene": "detail" }
    },
    {
      "id": "feed-return-reenter",
      "name": "返回 Feed 后再次点击自绘入口",
      "scene": "feed-return",
      "canvas_point": { "x": 0.5, "y": 0.82 },
      "gesture": { "type": "tap" },
      "expect": { "scene": "detail" }
    }
  ]
}
```

## 语言兼容性与结果关联

自检前校验已登记的目标语言差异，动态正则和带 catch 的降级路径保留待验证项。自检结果包含执行环境、规则版本、有限窗口稳定性及代码指纹；`--evidence` 同时保存 `selftest-report.json`。启动与往返结束各观察 1500 ms，不能把窗口外状态视为通过。对照上传代码指纹及实际包版本复用证据，见[语言兼容性与验收证据](language-compatibility.md)。

## 无头自检分级

这是 Skill 对现有 `preview --selftest-browser` 流程的编排，不是新的 CLI 开关。脚本 `selftest` 会传入无头浏览器；普通 `preview`、单独 `--no-open` 或 `--json` 都不等于自动无头自检。不要使用不存在的 `--full`、`--targeted` 参数。

| 等级 | 适用场景 | 执行与结论 |
| --- | --- | --- |
| 完整 | 首次预览/调试、新建首版、迁移验收、每次上传前 | 当前产物静态校验；全套功能用例的双 DPR 操作及往返；独立详情冷启动；按清单汇总覆盖与缺项 |
| 针对性 | 有完整验收基线后的局部修改/修复；完整验收未完成时的局部排错 | 静态校验当前产物；复现路径、修改点及相邻回归的双 DPR 操作用例；涉及初始化/详情分包时补详情冷启动。只声明该范围结果，保留基线缺项 |
| 基础 | 同产物重开、预览服务恢复、快速检查启动或切页 | 按需运行 `--scene feed` 或 `--scene detail`，不证明按钮和玩法通过，不抵扣完整/针对性验收 |

首次以互动内容、产物和运行环境下是否已有可用完整验收基线判断，不因重开窗口或重启预览进程重复执行全套。新建和迁移的开发中间轮次可针对性定位问题；首次展示/交付前须补齐完整验收。上传以[主 Skill 规则 6](../SKILL.md#6-上传带上标题和封面)为准，本次上传流程必须有当前版本的完整结果。

### 完整自检的覆盖清单

先从当前互动内容源码、界面与现有需求整理“功能/场景 → 触发操作 → 预期可见结果 → 用例/证据”。覆盖首屏和详情冷启动、真实详情入口、核心操作、结束/失败/重试，以及互动内容实际存在的帮助、设置、成绩卡等次级入口。延迟创建的 Canvas/WebGL/Audio 对象需要通过对应按钮或状态实际触发；仅启动出画不能证明这些能力可用。没有某项功能不为凑清单新增功能。

1. 用一份或多份 `--actions` 用例覆盖清单；每份都会重新启动并跑 DPR 1、2 及同实例往返。每个文件最多 12 步，超过时按独立流程拆分，保留到达目标状态的前置动作。
2. 另跑 `--scene detail`，验证不依赖 Feed 初始化的启动路径。它不能与 `--actions` 合用；当前命令只覆盖 DPR 1，不能把双 DPR Feed 用例说成双 DPR 详情冷启动。
3. 优先用 `expect.appear` 验证操作后的正确界面，可同时断言旧元素消失。只断言按钮消失可能把运行失败页误算为成功；还要检查运行错误。暂停、切页后的进度保持用可见数值或局面判断，不用“有新帧”代替。
4. 单步最多等待 14 秒。长局、复杂手势、前后台或云档异常等现有 JSON 用例无法表达的检查，用无头触控和可观察结果补证；做不到的列为未覆盖。不要写入互动内容内部状态或屏蔽报错来宣称真实流程通过。
   - **长局只补缺项。** 先在双 DPR 验证开局、核心操作和切页。结算、重开等需要多局才能到达时，沿用同一局的真实进度，按局记录证据。遇到平局加赛等无法预期结束的分支，先报告已覆盖的局数和缺项，暂停无上限的自动补测。不要为了重现随机分支从头反复打完整场。
   - 用户明确要求全程验收时按约定范围继续。未实际到达的结算、重开仍是缺项，不能据此完成交付或上传。
5. 汇总命令退出码、顶层 `ok`、`selftest.error`、`report.errors`、各 DPR/步骤及日志。报告快照可能尚未包含最新错误，不能仅凭 `report.errors: []` 或某个步骤 `passed` 判定通过。必要项未覆盖或失败时，不能宣布完整通过或继续上传。

完整是对已整理功能清单的覆盖承诺，不是穷举所有输入、随机状态、设备和性能问题。静态检查、无头操作和日志互补；真机差异、音频听感等另列验证边界。默认静音运行，无头音频初始化无错不代表听感验收。不适配/忽略项核对既有降级及报告行为，不为使测试通过放开禁用能力。

### 修改后的针对性验收

先记录本次 diff 影响的功能、共享依赖、触发阶段及选择的用例。例：只改成绩卡，执行到达成绩页、生成卡片、返回、重开；只改命中区域，验证该按钮及相邻按钮在双 DPR 下的命中与结果；改音效，触发对应事件并检查初始化、结束和切页相关错误。

- 局部修复先重跑原失败路径，再跑共用代码影响的邻近路径；若影响启动、懒加载或详情独立初始化，必须补相应启动检查。
- 公共渲染、输入/坐标、安全区、生命周期、SDK/适配器、引擎/依赖升级、打包/分包入口等改动，或无法可靠界定影响范围时，升级完整自检；不能只按改动文件数选择基础检查。
- 无完整基线或基线仍失败时，针对性检查可用于修复迭代，但未完成项继续保留；交付和上传仍须满足完整范围。必要入口阻塞后停止依赖它的后续操作，继续能独立执行的用例，避免重复撞同一错误。

### 复用与耗时控制

- 记录产物哈希、CLI/模拟器与适配策略版本（本地未提交构建记哈希）、浏览器版本、场景/DPR、用例及 PNG 指纹。直接复用同一结果须这些条件相符，不能只凭目录名或分支名。
- 只改文档或注释且确认最终 ZIP 指纹未变时，可引用同环境的有效结果。上传前仍需核对当前版本的完整覆盖，允许逐项复用通过记录。
- 局部修改后基于 diff 选择受影响用例；未变化部分引用旧基线并注明版本，不能伪装成本次全量重跑。运行环境、共享依赖或影响范围变化时重新完整验收。
- 复用已有用例和稳定 PNG 目标，界面变化只更新受影响样本，并在两个 DPR 下确认匹配。不要通过放宽断言、缩短失败等待或忽略异常节省时间。
- 完整自检的 `--actions` 已含启动和往返，不额外重复跑一份无操作的 Feed 自检；同产物的多份用例通常只需另跑一次详情冷启动。完整流程内已成功且输入未变的用例可复用；修改产物后重新评估受影响范围。
- 相关步骤在 12 步以内可合并为一个流程减少重复启动，互相污染状态或无法共同到达的分支分开。每份 `--actions` 仍跑 DPR 1、2；针对性提速来自减少无关用例和重复准备，不靠省掉 DPR。
- 记录实际命令耗时与准备耗时。首次完整验收包括建立清单和采样，通常比后续执行贵；失败提前结束的时间不代表完整成功耗时，不承诺固定秒数。

每次交付注明自检等级、覆盖项、未覆盖/阻塞项、复用基线、当前产物版本及报告路径。普通修改可以交付“基线 + 本次针对性验收”的结论，不能改写为“当前版本全量重跑通过”。

### 对固定 ZIP 复用证据

使用[取证脚本](../scripts/verify-canvas2d-report.py)对同一待验收 ZIP 重新生成清单。用例要覆盖当前功能清单，可以多次传 `--actions`。新取证目录放在工程外。

```bash
python3 "$skill_dir/scripts/verify-canvas2d-report.py" capture "$zip" \
  --actions "$actions" --out "$new_capture" --reuse-from "$old_capture"
```

默认采集 ZIP 的 CLI 校验、Canvas 2D 专项检查、双 DPR 操作和一次独立详情冷启动。按规则 6 已另行校验工程、只需复用运行态证据时加 `--selftest-only`。首次取证省略 `--reuse-from`。完整操作用例已包含 Feed 启动与往返，同一份 ZIP 只需单独检查一次详情冷启动。

`capture.json` 的 `reused` 记录来源和原执行时间。匹配 ZIP SHA-256、检查规则、环境和对应的用例及 PNG 后，只复用成功且可核对的项。缺失、失败或证据损坏的项重新执行。指定外部模拟器站点时，浏览器用例每次执行。普通上传仍按规则 6 提交工程，等待超时用 `status` 查看原任务。

## 上传证据与首屏样式审核

Feed 自检传 `--evidence` 时另保存 `dpr-1-feed-first-screen.png`（双 DPR 另有 `dpr-2-feed-first-screen.png`），仅包含 Feed 手机视口及宿主叠层。Skill 必须核对同一待上传 ZIP 的哈希和有效自检报告，亲自查看首屏后把这张图片传给 `upload --first-screen <绝对路径>`。CLI 在包处理成功后尝试完成同版本样式审核，发布页复用已受理的审核和结论。不要用封面、旧图、加载画面或模拟器整页截图送审。

没有证据可复用时，CLI 在包处理成功后自动无头启动已上传的 ZIP，等待首屏就绪并观察稳定性后采集。明确的启动异常或黑屏返回失败和已上传版本。移动端浏览器不可用、截图工具失败或图片上传失败时，`upload` 会保留上传成功的版本，发布页在 Pending 状态下补截图并送审。此采集只证明首屏可启动，不代替上述完整玩法验收。已上传版本的审核超时或查询失败时用 `style-check --task <id> --version <version> --first-screen <同版截图> --json` 继续；不要重新上传。

## 保留预览会话

生成、转换或修改完成后，对已通过校验和无头自检的同一份产物，在后台运行：

```bash
douyin-interact-bridge-cli preview <目录或 ZIP> --scene feed --no-open
```

保留这个进程，将 CLI 输出的 `模拟器：` 后面的完整地址连同验证报告交给用户。默认从 Feed 启动，用户指定详情冷启动时用 `--scene detail`。这个入口在 CLI 进程存活期间有效，误关标签页后可用同一地址重新打开，按 Ctrl-C 可结束会话。无头自检的临时地址会随自检结束关闭。常驻会话使用非 JSON 模式。

制作或转换完成后的汇报顺序见[完成交付](delivery.md)：先给进展、核心工作和本地预览，再解释 Feed 沉浸流与详情页。这里提供的是本地模拟器入口；用户明确要求手机上的真机预览或调试时，按[用户需求分流](delivery.md#用户需求分流)执行对应业务指引，当前不以本地地址代替抖音 APP 扫码体验。

## 可见预览

用户明确要求看效果、试玩、预览或调试，且目标产物已通过对应等级的无头验收时，才打开浏览器；首次须完整自检。可见浏览器仅供用户试玩或调试展示，任何阶段的自检、复现取证仍使用无头会话，不把手动试玩结果代替自检。

- 已有同一产物和启动场景的会话时，直接在预览标签页打开该入口。需要换会话且已有预览标签页，或用户指定浏览器时，用 `preview --no-open` 启动会话，在选定浏览器中打开 CLI 输出的地址并优先复用预览标签页。macOS Chrome 也可用 `bash <脚本绝对路径> debug <目录或 ZIP>` 更新它管理的标签页。
- 需要新建会话和标签页，且使用系统默认浏览器时，运行 `douyin-interact-bridge-cli preview <目录或 ZIP> --scene feed`，由 CLI 打开浏览器。需要看详情冷启动时传 `--scene detail`。
- 保留会话，并将完整地址交给用户，便于误关标签页后重新打开。改动产物后先重新自检，再更新同一标签页。

## 操作用例

从相同模拟器视口截取可见的按钮、棋盘格或场景物体和预期反馈。目标应能在截图中唯一匹配。动态背景较多时，优先裁取稳定的文字、图标或控件部分。目标截图采用单倍像素比例，每边 8–500 像素。自检将两种 DPR 的匹配截图按 CSS 像素截取，点按位置也使用 CSS 像素。PNG 路径相对于用例 JSON，支持用透明像素忽略背景。

```json
{
  "steps": [
    {
      "name": "打开局内操作页",
      "scene": "detail",
      "target": "open-menu.png",
      "gesture": { "type": "tap" },
      "expect": { "appear": "menu-title.png" }
    }
  ]
}
```

场景可选 `feed`、`detail` 或 `feed-return`，同一场景的步骤按文件顺序运行。手势可选 `tap`、`hold`、`drag`。长按和拖动指定 `duration_ms`，范围 100–4000；拖动再指定从目标中心出发的 `dx`、`dy`（浏览器逻辑像素）。Feed 用点按。

`expect.appear` 验证操作后新出现的像素特征，`expect.disappear` 验证原有特征消失，可同时提供。自检会确认操作前的状态，避免把已经显示的结果当成操作成功。进度接续可以用分数、关卡标记或棋盘局面作为前后状态。目标定位来自当时屏幕上的像素，结果也从画面读取。

### 相对画布坐标、分阶段诊断与多维断言

存量 `target` PNG 与 `expect.appear` / `expect.disappear` 继续完全兼容。遇到动态按钮、渐变底色或双 DPR 抗锯齿导致 PNG 无法唯一定位时，可为步骤补充唯一 `id` 与归一化画布坐标 `canvas_point`（`x`/`y` 严格介于 `0` 和 `1` 之间，相对于当前场景可见 `<canvas>` 区域，通过真实浏览器触控层发出手势）：

- 同时配置 `target` 与 `canvas_point` 时，优先尝试 PNG 唯一命中；无法唯一命中时自动回退到按当前场景校准的 `canvas_point`（Feed、详情与返回 Feed 各自独立校准，禁止照搬原版固定分辨率像素坐标）。
- 除 `appear` / `disappear` 外，`expect` 支持组合使用以下三类断言（同时配置多项时需全部成立，且操作前会校验 `before` 状态）：
  - `region_change`：`{x, y, width, height, min_fraction}`，测量操作前后视口比例矩形内的像素变化占比（单通道差值 `>= 24`）。**仅用于能直接代表反馈的稳定局部区域，禁止用飘动云层/常驻动画背景充当玩法、计分或胜负证据。**
  - `attribute`：`{selector, name, before, after}`，读取预览页内唯一命中元素的 `data-*` / `aria-*` 属性。
  - `state`：`{path, before, after}`，只读游戏**已自然公开**在页面上的标量属性路径（2–6 段标识符，如 `GameState.phase`，不执行游戏代码）。**严禁为通过断言而把私有内部状态强行挂载到 `window` 或修改原版逻辑。**

```json
{
  "steps": [
    {
      "id": "start-round",
      "name": "点击画布上的开始按钮",
      "scene": "feed",
      "canvas_point": { "x": 0.5, "y": 0.72 },
      "gesture": { "type": "tap" },
      "expect": {
        "region_change": { "x": 0.15, "y": 0.25, "width": 0.7, "height": 0.45, "min_fraction": 0.08 }
      }
    }
  ]
}
```

每一步自检结果均记录结构化诊断字段：`id`、`stage`（`locate` / `dispatch` / `assert` / `complete`）、`locator`（`png` / `canvas_point`）、`dispatch`（`not_sent` / `sent` / `failed`）、`sent_events`、`point`、`error_code`（`locate_not_found` / `locate_ambiguous` / `canvas_not_found` / `dispatch_out_of_bounds` / `dispatch_failed` / `assert_timeout` / `scene_changed` / `runtime_error`）与 `observed`（实测变化占比或前后状态值），便于第一时间区分“没定位到”“触控未发出”还是“发出后游戏无响应”。
