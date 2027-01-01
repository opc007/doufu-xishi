# HTML 迁移整合接入

## 范围与优先级

外层 Yoola 0.0.22 负责来源提问、格式检查、制作溯源和扩展清单。内置 html-2-yoola 1.1.0 负责真实转换、视觉/功能/性能验收和冻结打包，其固定 Yoola SDK 是 0.0.20。三个版本各有含义，不要改名混为同一版本。

内置目录是 `<skill_directory>/capabilities/html-2-yoola`。完整读取该目录的 `SKILL.md`，随后读取 `references/platform-support.md`、`automatic-conversion.md`、`native-ui.md`、`adaptive-quality.md`、`mobile-rendering.md` 和 `native-source.md`。项目适配、回放、性能及 CDN 检查继续按其中的渐进指引加载；不要只读标题后跳过验收。

整合约定：

- 内置文档中「八项清单」升级为外层的[扩展清单](../delivery/creator-report.md)，并在最终 ZIP 中增加 `creator-metadata.json`。
- 固定 SDK 保留原运行代码与模板，移除更新脚本和回退配置。市场安装声明和独立 Skill 发包工具不参与本版运行。逐文件哈希与排除项见 `UPSTREAM-SKILL.json`。
- 原文中的 `node scripts/<工具>.mjs`，在此整合版优先用 `node "<skill_directory>/scripts/yoola.mjs" html <工具> ...`。其余参数不变；`lib/fidelity/cli.mjs` 对应 `html fidelity`。
- 不要自行执行固定 SDK 的自动更新，也不要用外层 0.0.22 覆盖转换器的 0.0.20 SDK。必要更新另开工作副本做回归。

## 收包与识别

先取得本地目录、真实 HTML 文件或完整源码 ZIP。用户提供远程链接时按授权下载后检查，不将私人源码交第三方。只读识别不执行包内 JS、安装脚本或 npm hooks。

```sh
node "<skill_directory>/scripts/yoola.mjs" inspect --input "<来源.zip>" --out "<全新解压目录>"
node "<skill_directory>/scripts/yoola.mjs" inspect --input "<项目目录>"
```

读取返回的 kind、route、evidence、inputPath、missingScripts。ZIP 包含单层外目录时返回真实入口路径；多个作品/入口时请创作者指定，再用 `--entry` 重查。ZIP 本身不是格式，不能因为是 ZIP 就当引擎包。

含原生入口/配置或引擎特征时不会路由至 HTML；最终引擎类型仍由创作者确认，服务器独立识别。不完整的 HTML、缺素材或服务端逻辑缺失时明确影响范围，不假装能自动完整移植。

## 首次转换与续做

转换前说出主 Skill 的「转换效果需亲自试玩确认」提示；这不免除 AI 的实现、自测、修复责任。源目录只读，输出在源目录以外的独立目录，保存输入快照和哈希。

```sh
node "<skill_directory>/scripts/yoola.mjs" html setup
node "<skill_directory>/scripts/yoola.mjs" html resolve-devkit --project "<已检查的HTML入口>"
node "<skill_directory>/scripts/yoola.mjs" html check-platform-update
node "<skill_directory>/scripts/yoola.mjs" html start-conversion "<已检查的HTML入口>" --out "<独立转换工作区>" --renderer native
```

首次 setup 先准备锁定依赖和字体，再安装独立的 Chromium Headless Shell，不上传作品。默认缓存是本 Skill 的 `.cache/playwright-browsers/`；可用 `PLAYWRIGHT_BROWSERS_PATH` 指定授权的独立缓存。后续用 `html setup --check`。离线用 `start-conversion ... --offline`，仍须如实报告缺失的远程资源。

外层 setup 不执行上游的本机 Chrome 探测；画面回放、素材测量和浏览器诊断统一经过无界面限制。缺依赖、缺专用浏览器或启动失败就停止，不能回退到本机 Chrome、连接用户已有浏览器或使用个人浏览器配置。使用上面的统一入口，不直接调用内置 setup。用于用户亲自试玩的可见浏览器另行征得同意，不与自动回归混用。安装生成的缓存、node_modules 和字体虚拟环境不进入 Skill 分发包。

默认 native 是建立工作区，不是自动改完任意游戏。AI 需分析原规则，填写 `native-plan.json`、实现 `native/game.js`，保留原业务逻辑与素材；再 build-native、export-engine，采集真实路径和状态。深度 DOM 耦合才在独立目录显式采用 compat 并记录原因，不能为过检查擅自降级。

```sh
node "<skill_directory>/scripts/yoola.mjs" html build-native --project "<转换工作区>"
node "<skill_directory>/scripts/yoola.mjs" html export-engine --config "<转换工作区/manifest.json>"
```

原项目已有转换目录时先看 conversion.json、devkit-lock.json、原始报告、实际渲染模式；别再次对导出的浏览器壳转换。重新导出必须保留已有上下文；package/ 是生成物，改代码回到源文件。使用 `--rebuild` 后自动重建清单草稿，旧验收不自动沿用。

## 清单与冻结终包

export-engine 在 `<导出工程>/aigc-context.json` 创建 `creatorReport` 草稿；保留已有字段。来源通常为 HTML/port，但来源权属、改造范围、AI 工具、摘要等仍需按实际补齐，不能把初始化占位当最终报告。

按内置原流程完成 DPR 1/2/3 回放、关键状态、原生宿主、性能和资源检查。默认逐点差异上限 10%，不是人眼「90%还原」承诺；strict 只在明确要求时使用 0.5%。保持失败证据、原始阈值和当前引擎指纹，不能删除失败检查点。

```sh
node "<skill_directory>/scripts/yoola.mjs" report --dir "<导出工程>" --stage upload
node "<skill_directory>/scripts/yoola.mjs" html complete-conversion --plan "<转换工作区/acceptance-plan.json>" --project "<导出工程>" --out "<交付目录/作品.zip>"
```

complete-conversion 先检查外层完整信息，再执行原始逐点验收、审计和冻结包生成，最后回读 ZIP 根目录两个清单文件并逐字比较。不要用普通 pack 或开发阶段 build-upload 代替最终门禁，也不要事后把清单塞入已验收 ZIP。

本地通过只表示 `localAcceptancePassed=true`、`platformVerified=false`。交付试玩入口、ZIP、哈希、同源清单、已测范围、已知差异和待创作者检查项。创作者未亲自确认时保持 pending；不得使用脚本 smoke 结果替代真实游戏验收。

## 归属与分发

此内置能力来自用户指定的团队 html-2-yoola，保留原作者与使用范围；整合不改变素材或项目权属，也不授予新的第三方授权。不得把带内部信息的整包默认发布到公开市场。更新本 Skill 与发布所有人的正式版本是不同操作。
