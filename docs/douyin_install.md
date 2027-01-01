# 抖音小站CLI安装指南

以下步骤面向 AI Agent，依次完成 `douyin-interact-bridge-cli`（正式版）与 `douyin-interact-bridge-skill` 的安装、抖音创作者中心登录授权、skill 读取以及使用引导。登录需要用户在浏览器里确认授权配合完成。每条 CLI 命令都带 `--json`，按返回的 JSON 和退出码判断下一步。

## 给用户的回复

- 等用户授权时：「已安装。请点击『前往抖音授权』，用抖音APP扫码登录。登录后，在浏览器里点『确认授权』。完成后回复我『已授权』，我来继续。」把链接指向实际授权页。
- 等待授权的最终回复必须同时附上以下两条提示（首次安装、沿用授权链接和重新授权都适用）：
  - 「如果页面提示需要邀请码，请填写[邀请码申请问卷](https://wj.toutiao.com/q/v2/7714997696545046591/tq44Q4V1/414b/#/)。提交后，运营会处理开通。收到开通通知后，请回来告诉我，我会检查使用资格并继续。」
  - 「如果页面提示过期，则可以向我重新发送：页面提示已过期，我需要重新登录授权。」
- 授权和资格核验通过后：原样输出「已完成安装抖音小站CLI。」，下一行写「当前版本：<实际版本>，<已是最新版本／检测到更新／暂时无法确认是否最新>」，并按第 4 步展示云端作品、衔接当前任务。
- 终端命令、安装路径、环境名和退出码留在工具调用里。用户主动要求排查时，再给相关细节。

## 环境要求与约定

- 无需 Node.js、Go 或 Python，也不需要 sudo 或管理员权限。
- 能访问 `https://creator.douyin.com` 和安装包下载地址。在 Codex 等有沙箱的 Agent 里，安装、登录和连平台的命令需要联网，且会写用户目录（`~/.local/bin`、`~/.agents/skills`、`~/.claude/skills`、`~/.douyin-interact-bridge-cli`）；遇到网络或写目录权限报错（含退出码 `3`）时，申请越过沙箱或请用户在审批里允许。
- **正式版约定**：所有命令**都不要加 `--lane`**（加了会报退出码 `2`）。

## 第 1 步 安装 CLI 和 skill

### 1.1 安装或升级 CLI 与 skill

直接按操作系统执行安装脚本（不要只跑 `upgrade`：旧版 CLI 可能仍指向历史 CDN 或测试渠道，且 `upgrade` 不会更新 skill；重跑即为修复或升级，不影响登录态；**安装脚本会自动一并安装/更新 CLI 和 `douyin-interact-bridge-skill`**，无需再单独执行 skill 安装脚本）：

- macOS / Linux：
  ```shell
  curl -fsSL https://creator.douyin.com/doubridge/interact_bridge_cli/install.sh | bash
  ```
- Windows（PowerShell）：
  ```powershell
  irm https://creator.douyin.com/doubridge/interact_bridge_cli/install.ps1 | iex
  ```

注意点：

- 装完后如果当前终端仍提示找不到 `douyin-interact-bridge-cli`（macOS / Linux 的 PATH 修改在新终端生效），后续命令改用完整路径：
  - macOS / Linux：`~/.local/bin/douyin-interact-bridge-cli`
  - Windows（PowerShell）：`"$env:LOCALAPPDATA\Programs\douyin-interact-bridge-cli\douyin-interact-bridge-cli.exe"`
- 如果因沙箱或权限无法在 Agent 里执行安装脚本，把对应系统的安装命令原样发给用户，请他在自己的终端执行，完成后继续。

### 1.2 校验版本和 skill

```shell
douyin-interact-bridge-cli version --json
```

- 确认 `ok` 为 `true`，且 `channel` 为 `"release"`（版本号后面不应带「测试版」字样），同时核对 `version` 与刚安装的版本一致。**如果 `channel` 为 `"test"` 或仍是历史旧版本，先停下来告诉用户**，并检查 `PATH` 中是否有其他旧版副本或改用上面的正式版安装脚本覆盖安装。
- 确认 `skills` 数组非空且版本与刚安装的 skill 一致，记下 `skills[0].dir`（`douyin-interact-bridge-skill` 的绝对路径），第 3 步直接读取其中的 `SKILL.md`。如果 `skills` 为空或仍有旧版 skill，直接重新执行 1.1 的安装脚本（同步装齐最新 CLI 和 skill）后再查一次。

## 第 2 步 登录抖音创作者中心

首次安装脚本会打开授权页。用下面的命令读取验证结果；已有正在等待的链接时可以直接交给用户继续：

```shell
douyin-interact-bridge-cli auth status --json
```

- 返回退出码 `0` 且 `logged_in` 为 `true`：
  - 若 `access_granted` 为 `false`（`status_code` 为 `"40380"`）：已登录但尚未开通抖音小站的使用资格；提供[邀请码申请问卷](https://wj.toutiao.com/q/v2/7714997696545046591/tq44Q4V1/414b/#/)，请用户填写并等待运营开通。收到开通通知后再核验登录和使用资格，通过后继续；提交问卷本身不算开通。
  - 否则已登录有效，直接进入第 3 步。
- 返回退出码 `4` 且含 `url` 时沿用该链接，直接按下面的等待授权流程处理。没有 `url` 时才发起授权登录：

```shell
douyin-interact-bridge-cli login --json
```

处理返回结果：

- 返回退出码 `0`（`status` 为 `"authorized"`）：已登录，进入第 3 步。
- 返回退出码 `3`（本机用户目录写不进去，多半是沙箱不让写工作区外目录）：申请越过沙箱重跑（后续等待授权的命令也要越过沙箱）；越不过沙箱时，请用户在自己的终端执行 `douyin-interact-bridge-cli login --force --wait`，登录完成后再继续。
- 返回退出码 `7`（`status` 为 `"pending"`）：CLI 会尝试打开浏览器里的授权页，并在 JSON 中返回授权链接 `url`（以 `https://creator.douyin.com/` 开头）和过期时间 `expires_at`（UTC 时间，有效约 10 分钟）。
  - **用户在浏览器里确认授权**。按开头的待授权话术回复，把完整 `url` 做成「前往抖音授权」链接，有有效期时一并说明。
  - 等待和核验由 Agent 执行。授权提示只告诉用户浏览器里的操作，终端命令、泳道参数和退出码留在工具调用里。
  - 如果用户说登录后跳到了首页、没看到授权弹窗，请他在同一个浏览器里再打开一次同一个链接。沿用当前授权链接。
  - 用户没有邀请码时，提供上方邀请码申请问卷。用户回复“问卷已提交”时，原样回复「问卷已提交，接下来请等待运营开通。收到开通通知后告诉我，我会核验结果并继续。」，结束本轮等待，不反复轮询、不开始项目操作。收到开通通知后再核验登录和使用资格；授权未完成时引导用户在网页确认，链接过期时按下条重新授权，通过后继续原任务。
  - 用户已有邀请码时，按授权页提示自行填写并点击「确认授权」。收到邀请码或用户只说已填写邀请码，都不能视为授权完成。
  - 用户说「页面提示已过期，我需要重新登录授权」或明确反馈页面过期并要求重新授权时，直接执行 `douyin-interact-bridge-cli login --force --json` 获取新链接，不再沿用旧链接；按开头的待授权话术和两条提示重新引导。
  - **发出后怎么等，按你的命令工具二选一**：
    - 命令工具能把命令放到后台运行，并且后台命令结束时会自动唤醒你（两条都要满足，例如 Claude Code 等的后台命令）：先在后台启动 `douyin-interact-bridge-cli login --wait --no-open --json`（必须带 `--no-open` 避免重复弹窗），启动后不再做别的，立刻结束本轮，在最终回复里把完整链接和过期时间发给用户。用户确认、取消或链接过期（最长约 10 分钟）时命令退出，你被唤醒后按输出继续。不要在前台执行它，也不要轮询它的输出。
    - 有一条不满足：不要执行 `login --wait` 或 `auth wait`，直接结束本轮，在最终回复里把完整链接和过期时间发给用户，请他确认后回复你。用户说确认完成后，再执行 `douyin-interact-bridge-cli auth wait --json`。
    - 两种情况都一样：**授权链接只能出现在本轮的最终回复里**。一轮中途输出的说明可能被折叠或丢弃，链接会丢。
  - **等待结果判定**：
    - 返回退出码 `0`（`ok: true`，`status: "authorized"`）：登录成功，进入第 3 步。
    - 返回退出码 `7`（`status: "pending"`）：用户还没确认；说明情况并把同一个 `url` 发给用户，按上述方式继续等待（不要在前台死循环）。
    - 返回退出码 `4`：如果提示「没有进行中的登录」，先执行一次 `douyin-interact-bridge-cli auth status --json` 确认是否已在别处登录；如果是链接过期，说明原因并重新执行 `douyin-interact-bridge-cli login --json` 拿新链接；如果用户在授权页点了取消，先问用户是否还要继续登录。
    - 返回退出码 `3`：按上面的沙箱处理办法执行。
- 不要向用户索要密码、验证码或 Cookie，也不要把凭证写进命令或文件。

## 第 3 步 读取互动内容 skill

先执行 `douyin-interact-bridge-cli auth status --require-access --json`。仅当退出码为 0 且 `access_granted` 为 `true` 时进入本步；未授权或未开通资格时留在第 2 步。

不需要重启 Agent。用你的文件读取工具直接读取第 1 步返回的 `skills[0].dir` 下的 `SKILL.md`（例如 `~/.agents/skills/douyin-interact-bridge-skill/SKILL.md` 或 `~/.claude/skills/douyin-interact-bridge-skill/SKILL.md`；Windows 在 `%USERPROFILE%` 下）。之后的建工程、转换、校验、预览、上传和投稿，都按这份 skill 的规则执行。

## 第 4 步 列出已有作品并引导用户开始

读完 skill 后，先实时检查当前 CLI 版本，不要等用户再发指令：

```shell
douyin-interact-bridge-cli version --json
douyin-interact-bridge-cli upgrade --check --json
```

记录实际安装的 `version`，根据本次 `upgrade --check` 的 `latest` 和 `update_available` 判断是否有更新；`version` 中的 `latest` 只是缓存，不能用它代替实时检查。发现更新时按原升级流程处理，再核对实际安装版本。查询失败时记录“暂时无法确认是否最新”，不把缓存或安装成功当作最新版本的证据。安装结论必须展示当前版本和是否最新；查询失败时写“暂时无法确认是否最新”。

然后保留云端作品查询：

```shell
douyin-interact-bridge-cli list --json
```

按结果回复用户：

- 先用开头的完成话术告知用户安装和授权结果。
- 如果返回失败且 `status_code` 为 `"40380"`（尚未开通抖音小站的使用资格）：提供[邀请码申请问卷](https://wj.toutiao.com/q/v2/7714997696545046591/tq44Q4V1/414b/#/)，请用户填写并等待运营开通。收到开通通知后核验登录和使用资格，通过后继续原任务，不把提交问卷当作已开通。
- 如果 `ok` 为 `true` 且 `tasks` 不为空：列出最近的作品（最多 10 个）。用普通 Markdown 列表展示作品名称（没有标题写「未命名」）、处理进度和投稿状态。用户需要核对时再提供任务 ID、版本和时间。
- 如果 `ok` 为 `true` 且 `tasks` 为空：说明当前还没有已上传的作品。

**云端作品与当前对话的本地项目分别判断。** `list` 的 `tasks` 只代表已上传作品，不能用它判断当前对话有没有项目，也不能因为返回“还没有作品”就直接开始上传。

最后按用户已有意图衔接：

- **用户此前已明确要求转换或上传**：简述安装结论、展示上述云端作品后，继续已授权的原任务，不重复问“是否转换”，也不重新展示通用引导。
- **用户只要求安装**：由 Agent 结合当前对话中用户提供、创建或正在处理的项目，以及对应的本地文件，识别互动内容工程或产物。先只读核对路径、入口和引擎；不要把创作工具、SDK、模拟器源码、参考模板或其他未选中的目录当作待转换项目。
  - 当前对话已有项目时，按实际项目数量原样使用以下结构并等待用户选择（与已发布记录可对应写“已发布过抖音”，已核实从未发布写“未发布过抖音”，无法核实写“发布状态未确认”）：

```markdown
**检测到当前对话有以下项目：**

- **<项目名>项目：<已发布过抖音／未发布过抖音／发布状态未确认>**

**你想发布哪一个呢？**
```

  - 用户选定后，先沿用同一游戏已有的转换同意或已完成转换的依据；仅尚未确认过转换的非标准存量项目使用主 Skill 的「转换前确认」原话询问一次；已符合规格的抖音产物说明无需再次转换，按已有意愿校验、预览或发布。
  - 有多个候选项目但路径不可访问时，请用户明确项目或路径，不自行选择。
  - 当前没有项目时，用下面的通用引导，告知用户既可自动转换本地项目，也可从 0 到 1 创作符合规格的互动内容：

```text
抖音小站CLI可以帮你自动转换本地项目，也可以从 0 到 1 创作符合规格的互动内容。
你可以直接告诉我想做什么，例如：
- 做一个打地鼠互动内容，先在模拟器里试玩。
- 把本地项目转成抖音互动内容并预览。
- 把已有互动内容上传到抖音小站调试。
```

之后 CLI 和 skill 的使用规则以 `douyin-interact-bridge-skill` 为准，全部命令见 `douyin-interact-bridge-cli --help`。
