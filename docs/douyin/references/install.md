# 抖音小站CLI的安装和升级

两样东西：抖音小站CLI（命令行 `douyin-interact-bridge-cli`），和这个 skill 本身。抖音小站是提供下载及投稿发布入口的平台，抖音小站CLI用于制作互动内容。**两者的安装脚本会自动联动，装任一方都会一并装好（或升级）另一方**。发现缺少命令行时，主动提示用户安装抖音小站CLI（征得用户同意后可直接运行安装脚本；受沙箱或权限限制时，把对应命令发给用户在终端里执行，Claude Code 里可输入 `! <命令>`）。

安装完成后会打开抖音登录授权页。用户确认授权后，先核验使用资格，再开始互动内容工作。

给用户发送授权链接时，同一条最终回复必须附上以下提示：

- 「如果页面提示需要邀请码，请填写[邀请码申请问卷](https://wj.toutiao.com/q/v2/7714997696545046591/tq44Q4V1/414b/#/)。提交后，运营会处理开通。收到开通通知后，请回来告诉我，我会检查使用资格并继续。」
- 「如果页面提示过期，则可以向我重新发送：页面提示已过期，我需要重新登录授权。」

用户没有邀请码或尚未开通资格时，提供上方邀请码申请问卷。用户回复“问卷已提交”时，原样回复「问卷已提交，接下来请等待运营开通。收到开通通知后告诉我，我会核验结果并继续。」，结束本轮等待，不反复轮询、不开始项目操作。收到开通通知后核验登录和使用资格，通过后继续原任务。用户已有邀请码时仍按授权页提示自行填写并点击「确认授权」，不能据此判定授权完成。用户反馈页面过期并要求重新授权时，执行 `login --force --json` 获取新链接，保持当前平台环境和命令参数，再按上述话术重新引导；确认后按 SKILL.md 规则 8 核验。

## 安装完成后的衔接

仅在本次发生 CLI 或 Skill 安装、升级引导时执行本节；日常任务中的授权核验通过后继续原任务，不反复展示安装结论或查询云端作品。先确认登录和使用资格有效，再按以下顺序处理。

1. **实时检查版本**。执行 `douyin-interact-bridge-cli version --json` 和 `douyin-interact-bridge-cli upgrade --check --json`，记录实际安装版本、本次查询的 `latest` 和 `update_available`。`version` 的 `latest` 只是缓存，不能代替实时检查；查询失败时记录“暂时无法确认是否最新”。发现更新时沿用原升级流程，再核对实际安装版本。安装结论必须展示实际版本和是否最新；查询失败时明确写“暂时无法确认是否最新”。
2. **保留云端作品查询**。执行 `list --json`，保持当前平台环境和命令参数。按 CLI 安装指南第 4 步展示最近的作品（最多 10 个）：作品名称、处理进度和投稿状态；没有已上传作品时如实说明。失败按返回结果处理，不把查询失败当作空列表。
3. **简述安装结论**。原样输出「已完成安装抖音小站CLI。」下一行写「当前版本：<实际版本>，<已是最新版本／检测到更新／暂时无法确认是否最新>」。云端作品查询结果与安装结论一起交付。`list` 的 `tasks` 只代表云端已上传作品，不代表当前对话有没有本地项目。
4. **衔接当前对话**。按主 Skill 的[当前请求分流](../SKILL.md#按当前请求选择任务)接回正在等待安装的任务；尚未确认过转换且未经 CLI 转换的存量非标准输入，按[转换前确认](../SKILL.md#转换前确认)询问一次（任务请求和登录授权不能代替首次同意）；**同一个游戏已经确认过转换或有可核实的已完成 CLI 转换记录时直接沿用，无需再次确认**，也不重新展示通用引导。进入转换或从 0 到 1 制作时，按[移动端制作与转换范围](publishing-target.md)执行；真机预览和真机调试按现有指引执行，不展示被划掉的性能优化能力。用户只要求安装时，按下面的项目识别和引导规则处理。

**项目识别由 Agent 完成。** 根据当前对话中用户提供、创建或正在处理的项目，只读核对对应本地路径、入口文件和引擎，例如 `index.html`、`project.godot`、Cocos 工程配置、`.laya` 文件，或互动内容产物的 `game.js`、`game.json`、`project.config.json`。不要把创作工具、SDK、模拟器源码、参考模板或其他未选中的目录当作待转换项目，也不要根据云端作品名称猜测本地路径。多个候选项目或对应文件不可访问时，请用户明确项目或路径。

有当前对话中的项目时，按实际项目数量原样使用以下结构，再等待用户选择。项目与已发布记录可对应时写“已发布过抖音”，已核实从未发布时写“未发布过抖音”，无法核实时写“发布状态未确认”，不能把查询失败当作未发布。

```markdown
**检测到当前对话有以下项目：**

- **<项目名>项目：<已发布过抖音／未发布过抖音／发布状态未确认>**

**你想发布哪一个呢？**
```

选定后，尚未确认过转换的非标准存量项目按原流程完成准入和首次 `check` 摸底，再使用主 Skill 的[转换前确认](../SKILL.md#转换前确认)原话询问一次；已经确认过转换的同一游戏无需再次确认；已符合规格的抖音产物说明无需再次转换，按已有意愿校验、预览或发布。

- 当前没有项目时，使用以下通用引导：

```text
抖音小站CLI可以帮你自动转换本地项目，也可以从 0 到 1 创作符合规格的互动内容。
你可以直接告诉我想做什么，例如：
- 做一个打地鼠互动内容，先在模拟器里试玩。
- 把本地项目转成抖音互动内容并预览。
- 把已有互动内容上传到抖音小站调试。
```

## 发布失败后的修复衔接

用户要求排查上传解析或发布校验失败时，修复指引保留本轮报错，并附上以下复核要求：

> 除此之外，根据本项目的上下文，review自己发布前，是否真正使用抖音小站CLI进行转换。
> 如果没有，则必须使用抖音小站CLI进行转换。

先核对已有转换证据；尚未确认过转换且未经 CLI 转换的非标准输入，按原流程完成准入和首次 `check` 摸底，再按主 Skill 的[转换前确认](../SKILL.md#转换前确认)原话询问一次并等待（不把修复请求推断为首次同意转换）；已经确认过转换的同一游戏直接继续，无需再次确认。标准抖音产物沿用直通例外。

仅在命令不存在、版本过早或缺少当前功能时，按本文件检查安装和最新版本，向用户说明：

> 先检查电脑上是否已安装最新版抖音小站CLI。
> 如果没有安装或与最新版本不一致，则执行安装命令<当前系统对应的真实安装命令>。
> 然后使用最新版的抖音小站CLI 进行转换和修复。

输出时用下文对应系统、当前发布通道的真实命令替换占位符。已经安装且版本一致时直接沿用，不默认重装；修复话术不能代替真实的转换、校验和当前版本核验。

## 抖音小站CLI（命令行）

### 看装没装

```bash
douyin-interact-bridge-cli version --json
```

返回 `version`（CLI 版本）、`latest`（已知的最新版本）、`sdk_version`（自带的 SDK 版本）和本机装的 skill（`skills`）。终端里找不到这个命令（也检查 `~/.local/bin/douyin-interact-bridge-cli`，Windows 为 `"$env:LOCALAPPDATA\Programs\douyin-interact-bridge-cli\douyin-interact-bridge-cli.exe"`），或者其他命令返回退出码 3、说版本过低，就要安装或升级。

这个 skill 按「有 `upload`、`publish`、`upgrade`，`template` 生成参考模板」的 CLI 写。生成的参考模板应含 `cloud-progress.js`。模板缺少此文件时升级 CLI 并重新生成。拿不准时看 `douyin-interact-bridge-cli --help-json`：没有 `upload`、`publish`，或者有 `init` 的，是原型或旧版 CLI，请用户升级或重装。

### 安装

安装脚本托管在 `https://creator.douyin.com/doubridge/interact_bridge_cli`。**执行下面任一条命令都会同步安装 CLI 和 `douyin-interact-bridge-skill`**：

```bash
# macOS、Linux
curl -fsSL https://creator.douyin.com/doubridge/interact_bridge_cli/install.sh | bash
```

```powershell
# Windows PowerShell
irm https://creator.douyin.com/doubridge/interact_bridge_cli/install.ps1 | iex
```

安装脚本按系统和架构下载可执行文件，校验 SHA-256，放好并加进 PATH，同时自动安装/更新 `douyin-interact-bridge-skill`：

| 系统 | 位置 | PATH |
|---|---|---|
| macOS、Linux | `~/.local/bin/douyin-interact-bridge-cli` | 写进当前 shell 的配置文件（`.zshrc`、`.bash_profile` 等），新开的终端生效 |
| Windows | `%LOCALAPPDATA%\Programs\douyin-interact-bridge-cli\` | 加进用户的 PATH，当前窗口也立即可用 |

- 环境变量：`VERSION` 指定 CLI 版本；`BIN_DIR` 换安装目录；`NO_MODIFY_PATH=1` 不改 PATH，只提示怎么加。
- 装完还找不到命令：请用户新开一个终端；或者先用完整路径 `~/.local/bin/douyin-interact-bridge-cli`。

### 升级

CLI 每次启动会自动更新：可执行文件的 SHA-256 和 CDN 上最新版本的不一样就下载替换，再用新版本执行原命令；写不了安装目录时提示一句、接着用现在的版本。手动升级请用户运行 `douyin-interact-bridge-cli upgrade`（CLI 和 skill 一起升）：有新版本才下载，校验 SHA-256 后原地替换，替换后跑不起来会换回旧的；`upgrade --check` 只查有没有新版本。CLI 低于要求的最低版本时，其他命令都返回退出码 3，先升级再做别的。`upgrade` 本身失败时（比如没有权限写安装目录），重跑上面的安装命令，同样会装上最新版本。

### 需要什么

- 不用装 Node、Python，也不用装引擎：转换、校验、打包都在 CLI 里。
- 要能联网：`check` 会下载 importmap 里写的站外脚本；预览站默认由 CLI 在本机提供，指定 `--site` 时需要能访问目标站点；`upload`、`publish`、`status` 要连平台。
- [无头自检](preview-selftest.md)需要能访问本机回环地址的 Chrome 或 Chromium。任何阶段的自检都无头执行；可见浏览器仅用于用户明确要求的试玩或调试展示。
- `upload`、`publish`、`status`、`list` 要先登录：浏览器里用抖音账号确认授权（SKILL.md 规则 8）。凭证连续 30 天不用才过期，过期了重新登录。

### 会写哪些文件

| 位置 | 内容 |
|---|---|
| `<工程>/.douyin-interact-bridge-cli/build/` | check 转出的互动内容产物；不要手改，每次 check 都会重新生成 |
| `<工程>/.douyin-interact-bridge-cli/state.json` | 上传到的作品（`task_id`）、玩法平台的 `app_id`、最近一次上传；之后的 `upload`、`status`、`publish` 不加 `--task` 时用它 |
| `<工程>/.douyin-interact-bridge-cli/douyin-interact-content.zip` | pack 打出的互动内容包 |
| `~/.douyin-interact-bridge-cli/` | 登录凭证（`session.json`，只有本人可读）、版本检查等缓存 |

参考模板里的 `.gitignore` 忽略了 `.douyin-interact-bridge-cli/`，建工程时拷过去。

## 这个 skill

### 安装

skill 包和命令行放在同一个托管地址 `https://creator.douyin.com/doubridge/interact_bridge_cli` 下（skill 在 `skill/` 里）。**执行 skill 安装脚本也会自动同步安装命令行 `douyin-interact-bridge-cli`**：

```bash
# macOS、Linux
curl -fsSL https://creator.douyin.com/doubridge/interact_bridge_cli/skill/install.sh | sh
```

```powershell
# Windows PowerShell
irm https://creator.douyin.com/doubridge/interact_bridge_cli/skill/install.ps1 | iex
```

安装脚本下载 skill 包、校验 SHA-256，整个目录替换进 skill 目录，随后自动同步安装/升级命令行 `douyin-interact-bridge-cli`：

| Agent | 位置 |
|---|---|
| Codex 等读 `~/.agents/skills` 的 | `~/.agents/skills/douyin-interact-bridge-skill`（总是装） |
| Claude Code | `~/.claude/skills/douyin-interact-bridge-skill`（有 `~/.claude` 时装） |
| 豆包工作 / 豆包桌面端 / 豆包 CLI | 对应 `agent_mode/workspace/.user_skills/douyin-interact-bridge-skill`（检测到已有 `workspace` 时自动同步装，确保技能元数据自动注入上下文召回） |

Windows 在 `%USERPROFILE%` 下同样的位置。环境变量：`VERSION` 指定 skill 版本；`SKILL_DIR` 只装到这一个目录（比如别的 Agent 的 skill 目录，目录名必须是 `douyin-interact-bridge-skill`）。

新会话会按 skill 的说明自动加载。不会自动发现 skill 的 Agent，用门户站给的那句 user prompt，里面写明了 `SKILL.md` 的路径。

### 版本和升级

skill 根目录的 `VERSION` 文件是 skill 的版本号。CLI 执行业务命令前会和线上最新版本比，旧了就自动换掉：整个目录会被替换，所以不要在 skill 目录里放自己的文件。

- 返回退出码 3、`error` 是「skill … 已自动更新到 …」：更新已经完成，原命令还没有执行。按 `next` 重新读取 `SKILL.md` 和当前任务用到的 references，再执行原命令，不用重装，也不用问用户。
- 返回退出码 3、`error` 是「本机的 skill … 没能更新到最新版本 …」：冒号后面是原因，常见是沙箱里写不了 skill 目录。按 `next` 越过沙箱重跑安装命令，或请用户在自己的终端里执行；更新好之前业务命令都不会执行。

`douyin-interact-bridge-cli version --json` 的 `skills` 列出本机装了哪些、各是什么版本。
