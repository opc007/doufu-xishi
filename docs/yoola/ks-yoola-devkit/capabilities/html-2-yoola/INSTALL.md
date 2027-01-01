# 安装与使用

这是一个完整的 Codex Skill 分发包，已内置 Yoola SDK 快照；只安装 `html-2-yoola`，无需另装 `ks-yoola-devkit`。包内只有根目录一个 `SKILL.md`，SDK 规范是内部参考资源。

## 1.1.0 原生直绘与兼容转换

新项目只需给出本地 HTML 文件或目录。Codex 默认提取原始业务代码，适配界面与交互，用 Canvas2D 直绘。初始化命令只生成工作区，复杂界面仍需逐项实现和验证。现有项目按实际构建方式续做，必要时可指定兼容模式。两种模式共用本地验收与打包。升级时将旧版和另装的试验 Skill 移到扫描目录外备份，完整替换文件夹，避免残留旧文件。

```text
$html-2-yoola "/本机路径/游戏/index.html"
```

若明确要求兼容模式，可补充“用兼容场景编译”。脚本参数为 `--renderer compat`。默认逐点匹配至少 90%，仅明确指定严格模式时使用 `--visual-profile strict`。详见[原生直绘指南](references/native-ui.md)。

## 沿用的原生脚本检查与试玩工具

保留 1.0.1 对 Canvas 场景操作与试玩广告弹窗的原生打包路径的修复。执行[原生脚本检查](references/native-source.md)，在编译引擎、导出工程、生成 ZIP 和复查已有 ZIP 时检查。旧工程须从 HTML 源码重新编译和导出。直接重新压缩旧 JS 不会应用修复。

CanvasPort 试玩模板默认带可拖动的 FPS 入口。点击开始操作，再点停止查看绘制帧率、重绘请求、实际重绘、合并、完整布局、底图复用和长帧。修复后留给用户复测，明确确认后再生成无工具交付包。见[用户试玩与帧率检测](references/frame-meter.md)。

兼容路径下，长浮层按结构自动复用稳定底图，短浮层保持实时绘制，支持同条件开关对照与内存统计。原有独立项目需要重新编译才能使用新版运行时。默认使用 balanced，每个检查点要求至少 90% 像素匹配，差异上限为 10%。无需指定模式。只有明确要求 strict 时才执行 0.5% 上限。新建和迭代都从编码前开始控制性能。按[通用策略](references/adaptive-quality.md)逐项比较同条件候选的响应、绘制、连续帧间隔及已测内存，在性能接近的合格方案中选画质更好的版本。保留自动复用与本机交互统计。详见[移动端还原与性能](references/mobile-rendering.md)。

## 本地验收与交付

默认在本机完成转换、预览、验收、脚本与资源检查及游戏 ZIP 打包。无需配置平台账号或上传服务。打包工具不会上传游戏。首次安装依赖、获取项目引用的外部资源、主动检查 SDK 更新时可能需要联网。

安装时请替换整个旧目录，避免遗留旧脚本。进入 Skill 目录执行 node -p "require('./package.json').distribution" 应输出 public-local。

交付时查看游戏 ZIP 旁的 .preflight.json。complete-conversion.mjs 返回 passed=true 代表本地验收通过，platformVerified=false 代表尚未验证平台结果。创作者可自行登录 [Yoola](https://yoola.kuaishou.com/create)，在自己的项目上传生成的游戏 ZIP。不要上传 Skill 安装包。平台验收和手机试玩单独进行。

## 交给 Codex 安装

把 ZIP 放到接收者电脑，提供其本地路径并对 Codex 说：

```text
请将这个 ZIP 安装为我的个人 html-2-yoola Skill，
按包内 INSTALL.md 初始化依赖，完成后检查是否可用。
```

安装操作：让接收者的 Codex 定位它实际使用的个人 Skill 目录，将 ZIP 内完整的 `html-2-yoola` 文件夹放入其中。默认安装位置是 `~/.codex/skills/html-2-yoola`；配置了 CODEX_HOME 的环境使用其 skills 子目录。只保留一份实际生效的版本。保持整个目录结构，不要只复制 `SKILL.md` 或把 vendor 拆成第二个 Skill。

在安装目录运行：

```sh
node scripts/setup.mjs
node scripts/setup.mjs --check
```

初始化会检查 Node 版本、包内 SDK 校验值，按锁文件安装 npm 依赖；检查 Python 3.9+ 并在 `.venv-fonts` 安装锁定的 fontTools、Brotli、Zopfli，供 WOFF/WOFF2 到 TTF 的子集转换，不修改系统 Python；能启动本机 Chrome 或已缓存的 Playwright Chromium 时直接复用，否则下载 Chromium。首次初始化需要网络。Node 需满足 `^20.19.0 || ^22.13.0 || >=24`，要求也记录在 package.json；若机器缺 Node、网络受限或浏览器运行库缺失，Codex 应说明实际缺项并协助处理，不能把初始化失败标成已就绪。跨电脑分发不包含平台相关的 node_modules、Python 虚拟环境或浏览器二进制；这些均由 setup 在接收者电脑创建。`--skip-fonts` 只用于已确认无外部字体的诊断，完整转换默认不跳过字体依赖。

更新时先把旧版本备份到 Skill 扫描目录以外，再替换整个文件夹并重新运行 setup；项目里的 SDK 版本锁继续保留。Codex 未刷新列表时重启应用。

## 使用

在新聊天中选择“HTML 转 Yoola”，或发送：

```text
$html-2-yoola /本机/HTML游戏项目路径
```

在已有转换任务中，直接提供 HTML 文件或项目目录路径即可。Codex 会按默认规则完成分析、适配、同路径截图与性能检查，交付独立工程、本地预览、报告和上传 ZIP。复杂项目仍需逐项适配并以实际门禁为准。浏览器、模拟宿主与真机结果分别记录，平台上传和发布由创作者自行操作。

内部平台来源、固定版本和原文件校验值见 `vendor/yoola-devkit/UPSTREAM.json`。SDK 更新采用独立检查、评估后升级整包的方式，避免自动替换正在验收的规范。

分发锁文件使用公开 registry.npmjs.org 的固定 tarball 和 integrity，不依赖作者的企业 npm 地址。setup 默认使用该公开源；确有镜像环境时可显式设置 HTML_TO_YOOLA_NPM_REGISTRY，锁定版本和完整性仍保持。无损贴图优化使用已锁定的 Sharp，不额外要求系统图像压缩程序。

## 0.8.0 端内缓存与打包检查

仅在 HTML 缺少显式 html、head 或 body 节点时，编译器会用锁定的 parse5 补齐文档结构。该依赖随 setup 自动安装，只用于编译。

新转换的 Canvas2D 游戏自动复用有效缓存，新增 CDN 图片和音频使用快手临时文件。启动下载失败时可点按重试。临时资源在下次冷启动时可能重新下载。无需清除用户数据。

安装新版后，已有 ZIP 保持原样。对旧工程执行 `node scripts/prepare-upload.mjs --project "/旧导出目录" --out "/新候选目录"`，仅在新副本升级可识别的旧版标准宿主。自定义代码保留原样。按 references/cdn-preflight.md 验证新候选后再打包。

导出时自动估算 CDN 清单，资源过多或预计超预算时尝试无损合图。可直接检查已有游戏 ZIP，命令为 `node scripts/cdn-budget.mjs --zip "/游戏包路径.zip"`。数量和网址长度为可调的本地假设，详细说明见 references/cdn-preflight.md。沿用包内锁定的 Sharp 与 fflate，无新增系统工具。

## 0.9.0 连续游玩优化

新增隐藏无限动效休眠、按项目声明的静态底图缓存、绘制计数对照和同路径验收指南。缓存配置需要验证绘制顺序和真机效果，默认关闭场景分层。详见 references/render-power.md。升级后可用 node -p 'require("./package.json").version' 检查安装目录中的版本。

## 1.0.0 按体积目标减包

只提供本地项目路径也可以。默认会检查资源预算并优先无损合图。如有包体目标，可以在路径后加一句「尽量控制在 60 MB 以内，允许压缩图片，保留原画面门禁」。Codex 会在新目录尝试压缩、回放、按需保护关键贴图并重建。效果取决于原素材和游戏实现。未通过的候选不能标成验收通过。

轻量化复用锁定的 sharp、Playwright 和内置 SDK，没有新增需要单独安装的 Skill。旧版本已安装时，先在技能目录外备份，更新后执行安装检查并新开会话。旧验收记录缺少资源指纹时需重跑。详见 references/lightweight.md。
