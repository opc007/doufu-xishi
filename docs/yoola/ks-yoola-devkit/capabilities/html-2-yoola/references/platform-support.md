# 内置 Yoola 平台模块

对外只有 `html-to-yoola` 一个 Skill。`vendor/yoola-devkit` 是随 ZIP 交付的平台规范、原生封装、模板、校验器和官方打包工具，不是另一个需要安装/发现的 Skill。

内置快照由 `UPSTREAM.json` 标明上游 ZIP、版本接口及逐文件 SHA256。当前保留文件的内容与上游一致；仅将主入口文件名从 SKILL.md 映射为 PLATFORM.md，省略历史版本和机器更新缓存，防止 Codex 扫描出额外 Skill。内置第三方文件保留上游归属及使用条款，这一封装不增加授权。

## 在本转换流程中应用

`resolve-devkit.mjs` 默认只选择包内 SDK；显式 devkit 路径或已有项目锁优先。读取返回的 `instructionsFile`，并按需要读取以下规范：

- `vendor/yoola-devkit/references/kwai-minigame-spec.md`：无 DOM 运行时、Canvas、资源和平台约束。
- `vendor/yoola-devkit/references/engine-package-guide.md`：独立引擎的快手接入与文件校验。
- `vendor/yoola-devkit/references/performance-budget.md`：忙碌场景与测试环境的性能记录。
- 其他资源、激励点或安全区规范按实际适配范围继续读取。

上游 PLATFORM.md 同时描述独立 Skill 的新作设计阶段及更新/回退入口。本整合版负责已有 HTML 迁移：保留用户的原玩法、美术和已有选择，按根 Skill 的自动流程继续。独立 Skill 的注册、历史版本发现以及会修改 SDK 目录的更新命令不用于本内置快照。

## 更新与可复现性

每个新转换任务用 `node scripts/check-platform-update.mjs` 查询官方版本元信息。离线或接口失败时保留完整性已验证的固定版，明确记录“未检查远端更新”，不称它为最新版。`--offline` 可只验证内置快照。

检测到新版后在单独目录评估新规范和封装，重跑转换、验收与打包检查，再发布新的 html-to-yoola 分发包；保留旧分发包和项目锁用于复现。检查器不会自行覆盖 vendor。无需首次使用时从作者电脑或另一个 Skill 下载 SDK。

`devkit-lock.json` 的 `kind=bundled` 与 `bundleRelativeRoot` 标识内置模块。导出/打包会在当前安装位置解析该相对位置并核对版本与规范指纹，因此同版本 Skill 和工程换目录仍可继续打包。升级后若 SDK 版本不符，先评估并重建项目锁，不能静默替换。旧版显式外部 SDK 锁仍按原路径校验；迁移它时选择同版本/同规范的内置模块后重新记录。
