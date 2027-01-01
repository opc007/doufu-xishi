---
name: html-2-yoola
description: 将单机 HTML 小游戏或快手互动项目迁移到 Yoola，支持提供本地项目路径、续做、性能优化、验收和打包。新迁移优先复用原业务逻辑并用 Canvas2D 直接绘制界面，保留兼容场景编译。内置 SDK、滚动与 FPS 测量、按路径回放、逐点 90% 像素匹配、资源预算和成品 ZIP 原生脚本检查。全程本地验收，不自动上传。普通网页开发或只读代码分析不触发。
---

# HTML → Yoola Canvas2D 1.1.0

**写每一轮代码时都要保护流畅度。** 新迁移默认按同一路径逐点检查，截图差异上限为 10%。保留玩法、存档、核心美术、可读性和真实输入反馈。即使绝对预算尚有余量，也不得用明显的性能损失换装饰细节或像素分。只对实测过的路径报告结果。

## 先选择渲染方式

- 用户只给 HTML 路径时，按下方“只提供项目路径”初始化。新项目默认 `--renderer native`。先读[原生直绘](references/native-ui.md)，从原始 JS 或 HTML 内联脚本提取实际规则和数据，按源界面编写 `native/game.js`。由 Codex 完成每个项目的适配，初始化脚本只建立工作区。优先打通最重的一条交互，再扩到完整玩法。
- 原版已有 Canvas 绘制循环时尽量复用，避免第二套帧循环。若规则深度依赖页面、无法安全提取原始模块或已有场景编译工程，在独立目录用 `--renderer compat` 和 `compile-html.mjs`。记录具体原因和验证范围。不要在原生工作区改标记切换模式，也不要为通过验收自动降级。WebGL 或特殊框架先核对所需 API。
- 续做先看 `conversion.json` 中的 `defaults.renderer`。原生工作区为 `native-canvas2d`，兼容工作区为 `scene-canvas2d`。旧目录缺此项时，按 `native-plan.json` 和实际构建入口判断。两条路径共用平台宿主、打包、原生代码检查及画质要求。
- 原生直绘只在尺寸、布局或状态改变时更新相应内容。长列表用 `native:scroll` 计算可见行，按输入事件处理取消和惯性中断。下文的场景树、样式编译、组件烘焙和 `overlayCache`、`scrollCache` 选项仅用于兼容路径。不要把兼容引擎打入直绘包。

## 给用户真机验证

开发完成、用户反馈卡顿或性能修复后，按[帧率与重绘检测](references/frame-meter.md)提供可点击的 FPS 入口。CanvasPort 试玩工程用清单顶层 `frameMeter: "trial"` 或导出参数 `--frame-meter`。已有工程按文档使用独立副本。保留真实运行的玩法和触控。指导用户点 FPS 开始、复现操作、再点浮窗停测并截图。对比相同操作下的帧间隔、输入、重绘、布局及缓存。**修复后保留工具交给用户复测。只有用户明确说本轮已顺畅或要求移除时，才生成不带检测模块的新包。** 不主动替换线上预览或发布。再次报告卡顿时可重新开启。

## 设计和实现时持续执行

先读[通用取舍规则](references/adaptive-quality.md)，在新建、迁移、续做和每轮修复时都执行。

1. 编码前明确核心内容、可简化的装饰、最忙的连续操作和时间、内存预算。有旧版时保留实际可用的包，用同一环境重测。另记首个可运行版本的原倍率基线。两者分别用于发现相对旧版的回退和核对本轮改动收益。
2. 每次改渲染或交互，先检查每帧多做了哪些布局、解码、绘制、复制和分配，成本如何随内容量及倍率增长。先消除重复工作，按可见范围和实际变化更新。核对缓存峰值、失效和回收。高成本细节先做小范围对照。
3. 每轮用相同输入复测冷帧、持续帧间隔、输入至提交、绘制和内存。优先保住连续反馈。明显变慢就换轻量实现或撤回新增效果，再验功能与画质。成本接近再选更像的版本。证据不足时标记待测，禁止凭静态截图或改门槛判断流畅。
4. 涉及取舍时保留对照与原始报告，运行 `scripts/compare-candidates.mjs`。报告保留与简化的细节、前后成本、选择理由及未通过项。全部未达标时继续优化，禁止把候选写成已通过。

对连续滚动，先测输入到提交、相邻提交间隔和每帧重复的工作。分开定位滚动内容与底层重绘。兼容路径内置 `renderProfile.overlayCache` 按实际绘制顺序和可滚动长度复用长浮层下的稳定底图，与 `scrollCache` 相互独立。关闭内容分块后仍应验证底图复用。逐层做同条件开关对照，计入首次准备、未复用的创建、峰值内存与失效开销。每个高频操作都要单独看，不能以全局绘制 P95 下降抵消某段操作变慢。详情见[通用取舍规则](references/adaptive-quality.md)。

通用优化只能依赖内容结构、稳定性、绘制成本和设备能力。禁止按项目身份、类名、文案、坐标或固定动作触发。项目专属操作只存放在项目的回归用例中。换样本和命名后仍须验证收益。优化 Skill 本身、运行合成样本或本地诊断时不触发线上上传。

## 还原与流畅度

先读[移动端还原与性能](references/mobile-rendering.md)。新项目默认 balanced，每个检查点至少 90% 像素匹配。将 conversion.json 中的 defaults.visualProfile 和 defaults.comparison 同步到验收计划和每份回放配置，逐点 maxDiffRatio=0.10，threshold=0.12，includeAA=false，全图无掩码。文字、数值、布局可读性、点击、结算与存档仍需单独验证。达到门槛后，优先解决玩法、关键视觉和性能问题，无需为了达到 0.5% 反复微调装饰细节。performance 的逐点上限也是 10%。仅在明确指定 strict 时采用逐点 0.5%。禁止为了通过而切换既定模式。所有模式都执行上述性能约束。按实际设备密度检查，优先缓存稳定背景、规范图片键、限制无效大图和屏幕外绘制。滑动先争取稳定 30 帧，再向 60 帧优化。真机没有实测时分列本地结果与待验证项。

## 原生脚本检查

读[原生脚本与 ZIP 复验](references/native-source.md)。用当前版本从源文件重新编译并重新导出，检查所有业务模块、分包、未列出的脚本及成品 ZIP。命中后根据文件、行列和命中词定位，修正转换器或源适配层，再重放。禁止拼接禁词、跳过压缩代码、清空 SDK 检查或直接替换已验收 ZIP 中的脚本。

## 本地验收与交付

每个可运行版本在本地检查原生入口、受影响的玩法、资源预算与脚本。代码或资源变更后要重新验收。不要向第三方传输源码、游戏 ZIP、日志或存档。首次安装可下载依赖。原项目引用的远程资源按授权下载到本地。离线要求优先，资源缺失时标出影响范围。

打包工具仅在本机运行。交付游戏 ZIP、预览、验收清单、报告和 SHA-256。完成本地冻结包检查后返回 passed=true、localAcceptancePassed=true、mode=local-only、platformVerified=false。明确说明“本地验收通过，平台校验及真机待测”。创作者可登录自己的 Yoola 项目手动上传游戏 ZIP。后续根据对应 ZIP 的平台反馈定位问题，不把本地结果写成平台通过。

## 只提供项目路径

用户在本转换任务中给出本地 HTML 文件或项目目录，即按默认流程继续，不要求重复粘贴转换、验收、打包提示词，无需安装或点名其他 Skill。新聊天可用 `$html-2-yoola /项目路径` 明确选择此入口；普通代码查看或网页修改请求不因此转成迁移任务。

本包已内置平台规范与 SDK。首次使用先在本 Skill 目录执行 `node scripts/setup.mjs`，检查运行环境并初始化锁定 npm 依赖、预览浏览器及隔离的字体工具；后续用 `--check` 检查。新电脑安装方法见 [INSTALL.md](INSTALL.md)。

执行下列只读定位器，读取返回的 **instructionsFile**，按 [内置平台模块](references/platform-support.md) 应用运行、资源、接入和打包规范。默认来源是当前包内 `vendor/yoola-devkit`，不依赖另一个已安装的 Skill 或作者电脑路径；显式配置和项目锁继续优先。

```sh
node /本Skill目录/scripts/resolve-devkit.mjs --project /用户提供的HTML项目路径
```

默认保留原玩法、美术、方向和资源，在同级独立 `<项目名>-Yoola` 目录工作；覆盖原有页面与关键动作，按 DPR 1/2/3 的代表性画面、所选方案的逐点差异上限及状态/错误检查迭代，再交付本地预览、验收报告和上传 ZIP。已有明确约定或项目上下文优先，具体执行与续做规则见 [自动转换流程](references/automatic-conversion.md)。不要因上游规范的新作设计阶段重新设计已提供的游戏或重复请求已明确的制作方式、画风、输出与打包确认。

## 工作方式

1. 解析包内 Yoola SDK 或项目锁，读取实际规范入口并记录版本。用 `check-platform-update.mjs` 检查上游版本；在独立副本评估更新并回归后升级整包，不覆盖当前快照或项目锁。
2. 只读分析源 HTML、脚本、样式、资源、状态和外部服务；输出兼容项及需要项目适配的能力。确认来源目录与独立输出目录，保留用户已明确的玩法、美术、方向和验收要求。
3. 先冻结参考：相同视口、DPR、日期、种子、存储与数据。录制点击、触摸拖动、滚轮、键盘和关键状态，准备状态导出接口。详见 [验收规则](references/fidelity.md)。
4. 使用下列工具建立候选。按差异报告修复布局、字体、遮挡、热区和动态行为。每批变更都按上面的成本对照复测。复杂组件可导出透明组件贴图；动态文字、数值、点击与玩法继续实时运行。项目特有逻辑放适配器，不写入通用工具。
5. 静止截图之外，按 [动效与性能验收](references/motion-performance.md) 检查按下状态、首帧响应、连续触摸/取消、滚动转交、局部渐隐、连续动画和拖动；覆盖项目的高频输入、多目标反馈与粒子叠加等最繁忙场景，动作后确认倒计时、暂停和返回仍工作，保留源玩法时序。冷切页需区分源 RAF 几何读取的排版与绘制耗时，按文档的作用域条件优化失效。源项目有声音时，性能支持检查设置 `requireAudio:true`，同时验证真实播放与浏览器进程未静音。
6. 接入 Yoola 原生宿主。对有 CDN 图片或音频的项目，按[缓存与启动恢复](references/cdn-preflight.md#端内缓存与启动恢复)用非空映射验证用户目录写满和断网重试。检查图片、字体、音频、存档、输入、生命周期和收益回调。按当前 devkit 选择模板或引擎包路径，不能以较宽松的校验模式掩盖真实的浏览器依赖。
7. 先读 [打包前检查](references/cdn-preflight.md)，核对导出时自动生成的 `cdn-preflight.json`。旧工程先在新目录准备优化候选，变更资源后重新验收。重放原路径，逐点通过像素、状态与错误门禁，再跑宿主和资源检查。记录浏览器、无 DOM 模拟环境、平台真机分别验证到了哪一层。
8. 对照交付 ZIP 与预检报告的 SHA-256，交付工程、ZIP、报告与真机检查项。

《创作者验收清单》和交付回复不把底层编码服务写作制作工具、产品名或生成署名。上层产品名未确认时省略，不猜测或用服务名代替；「制作工具」只列实际使用且可对外披露的工具和技术。回复与 ZIP 内的八项清单一致。

## 资源轻量化

每次先按资源类型统计体积，核对图集、数量、URL 映射余量和最终 ZIP。用户有体积目标、要求轻量化或首次估算超出预算时，按[轻量化流程](references/lightweight.md)在独立副本处理。先做无损整理。用户明确允许轻量化且仍需减包时才启用选择性有损编码。不要把某一个项目的体积、画质参数或保护清单作为所有游戏的标准。

所有变更都要重新回放。用原图版追踪失败帧，保护对应逻辑贴图后从原始导出重建。验收指纹覆盖脚本、配置和 res/ 内容，检查每组的实际候选路径，最终执行 complete-conversion.mjs 验证对应的工程后冻结打包。保留失败记录和复测结果，不降低标准。

## 连续游玩和低功耗验收

按[连续互动与渲染开销](references/render-power.md)处理长时间高频玩法。默认保留重要动画时序、触摸采样和文字清晰度。帧耗超标时先简化装饰层，再对照测试分层倍率和渲染倍率上限。先测隐藏动效与静置重绘，再评估独立动态层和有上限的场景底图缓存。覆盖弹窗遮挡、恢复、重试、最忙连击与收尾状态，记录主画布和离屏绘制总量。用脚本对照同路径工作量，真机温升、续航和流畅度单独验收。

## 工具

在本 Skill 目录执行 `node scripts/setup.mjs` 初始化；它检查 package.json 中的 Node 版本要求、安装锁定 npm 依赖并准备可运行的预览浏览器。平台运行包不包含构建工具、Node.js 或 npm 依赖目录。

```sh
# 用真实路径替换示例。初始化一次后，先完成下方项目适配与验收计划。
node scripts/start-conversion.mjs "/用户的HTML项目路径" --out "/workspace/新项目"
# 直绘路径，原始逻辑提取与 native/game.js 完成后执行
node scripts/build-native.mjs --project "/workspace/新项目"
node scripts/export-engine.mjs --config "/workspace/新项目/manifest.json"
node scripts/cdn-budget.mjs --project "/workspace/新项目/yoola"
node scripts/audit-package.mjs --project "/workspace/新项目/yoola" --out "/workspace/新项目/reports/audit.json"
# 逐个倍率、路径与动态场景回放，并另测无 DOM 宿主和实时性能
node lib/fidelity/cli.mjs --config "/workspace/新项目/compare.json" --flow "/workspace/新项目/flow.json"
# 所有报告齐备后，验证并在本地生成游戏包
node scripts/complete-conversion.mjs --plan "/workspace/新项目/acceptance-plan.json" --project "/workspace/新项目/yoola" --out "/workspace/新项目/deliverables/game.zip"
```

- 开发阶段用 build-upload 生成本地开发包。已有包用 node scripts/cdn-budget.mjs --zip /path/game.zip --out /path/check.json 本地复查。最终交付用 complete-conversion，默认完成本地验收与打包。
- 直绘时区分两个计划。`native-plan.json` 记录原始模块、适配说明、素材变更与滚动场景。`acceptance-plan.json` 记录输入哈希、各倍率回放、检查点与交付引擎对应的 `native`、`performance` 证据。修改逻辑、清单或资源后重新构建、导出、验收。再次导出用 `--rebuild`。
- 兼容模式在初始化时加 `--renderer compat`，将 `manifest.template.json` 复制成 `manifest.json` 并填写。用 `node scripts/compile-html.mjs --input "/workspace/兼容项目/source/candidate/index.html" --out "/workspace/兼容项目/build"` 取代 build-native，按真实入口调整路径。其余导出和验收命令改用当前目录。
- `start-conversion` 在独立目录冻结本次入口的依赖及哈希、下载并校验远程媒体资源，建立参考/候选和能力诊断。它是工作流起点，Codex 继续处理诊断、录制路径和修复；初始化成功不代表转换完成。
- `prepare-fonts` 用隔离虚拟环境内锁定的 fontTools/Brotli/Zopfli 将原字体转为本地 TTF 子集，输出覆盖与资源映射；字体度量由真实参考浏览器在每种场景采集，不能硬编码某台机器的字体偏移。
- `trace-text-widths` 用原操作路径采集场景排版实际需要的文本，在参考浏览器原字体上离线测量冷宽度；只有 CPU 显示首次文字测量是瓶颈时使用。项目材质目录中的 `text-widths.json` 随编译入包并记录哈希，未知文本继续实时测量，详见动效文档。
- 外部 CSS 自定义属性中已下载远程图片的路径由本地化工具按来源记录归一；续做可用 `normalize-css-variables.mjs` 及原本地化报告，不能盲改原有相对变量。
- `complete-conversion` 读取预先声明的检查点矩阵及原始报告，拒绝缺点、改阈值、状态不等、错误或支持检查失败后打包。计划应覆盖已识别的全部路径，不能在失败后删除检查点。普通 `build-upload` 可优化旧工程的临时副本，不能代替游戏验收。正式交付时使用验收过的构建，核对 ZIP 旁的 `.preflight.json`。
- 诊断和正式验收分别保留；标记 diagnosticOnly / notAcceptanceEvidence 的报告不能满足门禁。
- `compile-html` 支持普通脚本的 HTML、样式子集和纯 JS 场景树；静态和动态模板编译为原生场景记录，由自有 tokenizer 直接解析，再用 Canvas 绘制。生成无 DOM 的 IIFE，不重建浏览器 HTML，也不通过动态求值启动代码。
- 编译时将三种DPR的同键材质记录交错后压缩纯JSON，保留每倍率的键顺序、全部变体及字段；仅比各表独立压缩更小时采用。主包优化不能删除画面、倍率或首页资源来绕过体积门禁。
- `bake-components` 根据真实操作路径的检查点导出组件、几何、状态和 1x/2x/3x 贴图。每个倍率分别执行。`--include` 限制场景，`--fixture` 准备同一测试数据；`--append` 追加变体并保留既有常态材质。局部透明层与缩放上下文导出见动效文档。不得用整屏截图替代动态玩法。
- `optimize-skins` 将局部材质派生到新目录，逐图确认解码 RGBA/尺寸完全相同，只有更小时改为无损 WebP；包括伪元素和 foregroundFile，输出内容哈希文件名与完整映射/报告。原图保留，不能因此跳过最终截图或首帧主包体积审计。
- `trace-startup-images` 沿已有路径记录冷入口实际绘制的图片请求，报告真实文件字节与逻辑解码体积，识别切片和图集；输出可合并到导出清单的 `engineSettings.startupImages`。这是预加载规划，不能代替验收；按动效文档核对内存、启动耗时及完整冷/热性能窗口。
- `export-engine` 的清单可省略 `devkit` 和 `devkitVersion`，工具会自动定位包内 SDK，写入 `devkit-lock.json` 并检查版本；已有清单的显式路径继续有效。它接收已经无 DOM 的引擎及显式清单，生成真实 `game.js`、官方能力封装和独立 H5 预览入口。它本身不是 HTML 转换器。
- `export-engine` 默认不导入旧的 `gameplay/platform-actions.js`。仅确有 `PlatformActions` 调用的既有项目可用清单 `platformActions: true` 保留此适配层，必须确认实际广告、分享、快捷方式与平台源码校验结果。不要把含 DOM/CSS/HTML 的预览实现塞进原生业务模块；被平台拒绝时修正实现，不改名绕过扫描。
- `export-engine` 对超过 2048 像素的 PNG、WebP 等图片解码后无损切片，公共启动器在离屏画布还原；不降低 3 倍屏纹理分辨率。
- `audit-package` 还检查上传源码中的联网调用、外链、浏览器接口/模板及 PNG/WebP/JPEG 等图片尺寸。引擎模式的文件预检不能替代这些检查；原生启动测试和真机验证仍须另做。
- `build-upload` 默认读取项目 devkit 锁，未锁定时自动定位包内 SDK；`--devkit` 仍可显式指定并检查锁定版本。它保留平台预览用的 `index.html`，将浏览器桥接代码内联到该入口，不收录独立的 `preview-host.js`。原生 `game.js` 仍只加载 Canvas 引擎和官方封装。本次实测中保留这一入口后平台部署成功，不能因为原生不依赖 HTML 就删去平台预览壳。必须清除旧联网模块，不能隐藏或转义调用来绕过检查。第三方许可保留在独立 notices 文本。
- `export-engine` 会根据 CDN 资源数和映射写入后的预计主包体积，自动无损合并可用的 PNG 和 WebP。`textureAtlases` 仍可手动指定 PNG 贴图目录，按 2048 像素页打包，RGBA 字节不缩放、不调色；公共宿主按整数坐标还原单图，缓存最多两页并共享在途加载。主包中的映射只压缩声明式 JSON。必须重新检查内存、加载及像素门禁。

完整清单、能力边界及项目接口见 [接入说明](references/adapters.md)。

## 不可省略的区别

- Canvas2D、WebGL 和 WebGL2 能否使用，以锁定的 devkit 为准。现成 WebGL 玩法应保留其后端并实现对应宿主，不强制改用本工具的 Canvas2D 宿主。
- `index.html` 仅是浏览器宿主。原生入口不得调用浏览器 DOM、网络、动态 `eval` 或 `Function`；参考页和构建、截图工具可以使用浏览器能力。
- 场景树中的节点、模板和样式描述是自有引擎数据，全部由 JS 排版、Canvas 绘制。原生引擎也要按模板的 DOM、CSS 和 HTML 规则扫描全部脚本；不得靠转义、隐藏调用或修改校验器过关。
- `0.0.20` devkit 增加 `other` 引擎包接入。只有确实使用独立引擎时适用。官方引擎预检只验证必要文件，须明确披露范围并补充检查，保留官方文件原样。
- 资源路径传包内相对路径，由平台统一处理 CDN。首页首帧资源放主包 `res/home-asset/`；按锁定版本的资源目录、扩展名及分包口径分别计算体积。
- 顶部避让只约束自定义按钮和热区；全屏玩法页保持画布原点与完整可用高度，不得把首页顶部栏的内容偏移套到开蚌、擦珠、直播等沉浸页面。分别检查返回按钮、核心操作区和底部按钮。
- 原生画布不是浏览器 EventTarget，不要假定它有 `addEventListener`。当前原生宿主通过独立 `kwaiOpenApi/kwai-touch.js` 扩展订阅平台四类触摸事件；原始 devkit 文件不变。浏览器指针监听留在 H5 桥接中。读取 SDK 实际实现，不仅根据“已适配”的文字说明判断能力。
- 动态生成的 PNG 图片由实际绘制结果解码，原生使用原样 `kwai-file.js` 与 `kwai-media.js` 的临时文件/图片能力；包内桥接限定格式、大小与尺寸并清理文件，不将任意 data URL 放入通用资源注册表。能力范围与回归要求见动效文档。
- 原生输入回归的画布必须不提供 DOM 事件、尺寸样式或页面坐标接口；通过平台触摸回调注入点击、移动、取消和多指序列。触点使用逻辑坐标，DPR 只作用于绘制；取消不能触发点击或发奖，解绑要保留原回调引用。模拟宿主通过仍需真机复测。
- 取消、失败和未配置的激励视频不发奖。真实回调后发放，保留幂等和持久化。预览模拟成功必须由用户点击 Canvas 测试遮罩确认，不能冒充真实广告。

## 验证本 Skill

```sh
node scripts/verify-scroll-reuse.mjs --out /新目录/滚动验证
node scripts/verify-generalization.mjs --out /workspace/verification
node scripts/verify-native-ui.mjs --out /workspace/native-smoke
```

verify-generalization 覆盖 DOM 与 Canvas2D 兼容输入。verify-native-ui 覆盖原生启动、业务规则复用、长列表、触摸取消、存档和三档倍率。样例仅诊断工具链。实际项目必须另跑同路径、实时性能和本地成品检查。
