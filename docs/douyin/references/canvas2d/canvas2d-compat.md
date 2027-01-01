# Canvas 2D 宿主能力矩阵

## 如何使用能力证据

对实际调用登记 `接收对象 → API／属性 → 参数或重载 → 必保玩法 → 目标路径／替代路径 → 证据`。例如 `Canvas → 2D context → drawImage(包内图片, 9 参数)` 与使用普通离屏画布或视频作同一方法的源分别登记。将结果合并到 `feature-list.json`，同时记录以下三处依据。

| 证据 | 能确认的内容 | 核对位置 |
|---|---|---|
| `dy` SDK 与产物 H5 适配器 | 公共接口、参数与对象类型，以及最终构建实际启用的 shim 和兜底。对缺失或只转发的实现标记条件。 | 检查候选 ZIP 中的实际启动和调用路径。 |
| Web 模拟器策略 | 入口映射及全局访问，再核对返回对象、回调和 Promise 的成员。浏览器实现、预览兼容项和忽略项分别记录。 | 本文结论整理自 `codex/web-sdk-policy-headless-selftest@2630ac2`，策略版本 1。验收记录实际加载版本。 |
| 抖音容器历史样例 | 指定系统、App、场景和适配路径下曾观察到的出画、像素、触控、播放或回调。 | 调研基线《Canvas 2D 抖音容器支持矩阵与静态检查方案》覆盖 Android 抖音 41.5.0 详情页，样例通过 39 个 2D 方法，其中 2 个有 H5 同名兜底证据；4 个不可用，2 个未测。样例的设备运行包哈希未核实，Feed、iOS 及其他重载的表现按现有证据记录。 |

能力状态按实际调用分别记录直连、适配、受限、不可用或待验证。Canvas 2D 转换使用 SDK 合同、候选产物及无头模拟器结果，历史样例作为风险线索。分支替代记录选择条件，在模拟器实际触发可达分支并核对结果。当前 ZIP 的端内表现保持未验证。

## 能力处置分类

| 能力 | 已知边界 | 处置 |
|---|---|---|
| 基础矩形、常用路径、变换、渐变和绘图 | 安卓样例通过常用矩形、普通路径、六参数变换、线性与径向渐变、文本宽度及小块像素等。 | 同签名、同输入来源可沿用，再用目标玩法的画面验收。 |
| `clip`、`isPointInPath`、`isPointInStroke` | 安卓详情样例通过，Web 策略过滤。 | Web 必验路径改成 Canvas 源区域裁切、离屏遮罩或几何命中。 |
| `lineDashOffset`、`drawFocusIfNeeded` | Web 过滤。安卓样例没有独立结论。 | 依赖虚线相位时按路径分段，聚焦效果由互动内容绘制。 |
| `createConicGradient`、`getContextAttributes`、`isContextLost` | Web 合同登记，安卓详情样例不可用。 | 改用渐变素材、实际参数记录或可观察故障触发恢复。 |
| `reset`、`roundRect`、`createImageData`、`Path2D`、空格 `rgb()`、`TextDecoder('ascii'/'latin1')` | 原生宿主缺失或存在差异，新版 CLI 的 `h5-adapter` 已内置兜底或归一化。 | 用新版 CLI 重新 `check`/`pack` 并确认兜底可达，大块 `putImageData` 已自动按 ≤ 256 KiB 独立条带提交。 |
| `filter`、`letterSpacing` | Web 有属性合同，安卓详情样例不可用（CLI 静态检查与 `container-probe` 会告警）。 | 预处理素材或在互动内容里实现并核对目标效果。 |
| `globalCompositeOperation` | 11 种基础合成模式（含 `lighter`）可直接使用。移动端不支持 15 种高级混合模式（含 `lighten`），部分真机会回退为 `source-over`。 | 检出不支持的绘制时阻断打包。按 [C2D-16](canvas2d-badcases.md#c2d-16) 选择替代画法，重新校验并在真机复核。 |
| `getLineDash`、`Path2D` 的变种、精确文本边界、大块和脏矩形写回 | 现有样例未覆盖所有调用。 | 补目标证据，再选择业务适配。 |
| `OffscreenCanvas`、`createImageBitmap`、`VideoFrame`、`MediaRecorder` 等浏览器接口 | 指定 Web 策略过滤。安卓按实际接口记录，其中普通临时画布和包内图片样例通过。 | 换成普通离屏画布、包内图片或已验证的 `dy` 媒体路径。 |
| `Worker` | Web 策略过滤，当前转换交付不使用 Worker。 | 计算改为主线程分帧或构建期离线处理，实测替代路径的玩法结果。 |
| 合成及效果音频 | Web 合同中的节点与安卓 H5 表现均有边界。 | 在构建前离线渲染成包内 44.1 kHz MP3。播放和静态音轨分析单验。 |

能力矩阵的单一事实源位于 `cli/internal/canvas2dcompat/capabilities.json`（CLI `check --json` 原生内建扫描），通过 `go run ./tools/canvas2dcompat` 同步输出到[机器可读能力表](../../scripts/canvas2d-capabilities.json)供专项脚本读取。默认使用 `web-policy-v1`，与安卓详情实测档匹配时可追加 `android-detail-41.5.0-sample`。维护者可用 `assets/canvas2d-selftest/cases.js` 配合 `skills/scripts/three-device/canvas2d-selftest-read.js` 在双端真机复测并更新事实源。具体代码见[六模块配方](canvas2d-recipes.md)。
