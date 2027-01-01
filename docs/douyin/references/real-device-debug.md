# 真机调试和复测

本流程不运行模拟器校验或无头自检。准备副本、上传、修复复测和清理交付只做静态校验、打包检查与真机验证，不以模拟器结果作为门禁。

用户选择真机调试后，先按[设备连接与向导路由](#设备向导)核验连接，再直接连接当前已上传版本，读取 console、查看画面或按需采样。普通调试不创建 GM 副本、不注入 SDK 或业务打点，不为此生成封面或重新打包上传。截图、输入和系统性能采集以设备实际能力为准。普通扫码预览不创建调试 Session。

用户要求修复具体问题时，先用日志、截图和已有设备输入定位、复现。只有自动复现或回归测试确实需要 GM 指令或内部状态时，才说明 GM 将用于什么操作或断言，并进入[创建并上传调试副本](#创建并上传调试副本)。修复请求本身不代表需要注入；仅缺少 GM 连接、没有内部状态或普通调试通道失败，也不触发 GM 接入。

**先跑通设备连接，再准备测试包。** 首次使用或本轮连接未核验时，只先读取入口与对应 Setup、准备连接所需环境并扫描设备。未发现目标设备、系统或连接方式未知，或出现 `unauthorized`、未信任、配对失败等状态时，立即询问用户或给出当前连接操作，并等待实际核验通过；不要先创建测试副本、接入打点、构建校验、上传测试包或生成调试入口，也不要用反复扫描、比较其他安装副本或翻查旧测试记录推迟提问。已有连接核验通过后直接继续，不要求重新配对。

## 准备随包 GameDock

使用本 Skill 的 `assets/gamedock-cli/`，需要 Node.js 22.20.0 或更高版本。将 `skill_dir` 设为本 Skill 的绝对目录，再设置本轮入口：

```sh
gamedock_bundle="$skill_dir/assets/gamedock-cli"
gamedock_entry="$gamedock_bundle/bin/gamedock-cli"
export DOUYIN_INTERACT_BRIDGE_GAMEDOCK_DIR="$gamedock_bundle"
export DOUYIN_INTERACT_BRIDGE_SKILL_DIR="$skill_dir"
workspace="${DOUYIN_INTERACT_BRIDGE_GAMEDOCK_WORKSPACE:-$HOME/.douyin-interact-bridge-cli/gamedock}"
export DOUYIN_INTERACT_BRIDGE_GAMEDOCK_WORKSPACE="$workspace"
# gamedock-path --json 返回 path 和可执行的 node；后续沿用同一份，不用系统旧 Node。
gamedock_node="$(douyin-interact-bridge-cli gamedock-path --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["node"])')"
export PATH="$(dirname "$gamedock_node"):$PATH"
"$gamedock_node" "$gamedock_entry" --version
gamedock() {
  "$gamedock_node" "$gamedock_entry" --workspace "$workspace" --json "$@"
}
```

后续业务 CLI、SDK 注入、向导和 GameDock 命令沿用这些变量。按需读取 [Setup](../assets/gamedock-cli/skills/gamedock-cli/references/setup.md) 的 Workspace、Service 和对应设备准备小节，为本轮初始化独立 Workspace，宿主使用 `game-container`，局域网／iOS 真机回连传入手机可达的电脑局域网 IPv4（`--host-ip <局域网IP>`；`127.0.0.1` 仅用于安卓 USB `adb reverse` 场景）；不要改用全局安装或旧缓存。原生文档中的 `gamedock-cli` 使用上面的随包入口与同一 Workspace。

升级 bundle 后若旧 Service 仍使用相同的开发版本号，不能仅凭版本号判断代码一致。先归档并结束本任务 Session，再按 Setup 重建本任务 Service，保留网络配置和归档；远程 Service 由维护者更新，不停止其他任务的 Service。

## 设备向导

先用同一 Workspace 的 `gamedock devices` 获取当前设备。用户已指定或本轮已选定设备时，核对该设备仍可用并沿用其系统、连接方式和 ID；未指定且只有一台当前可用、符合用户系统要求的设备时直接使用。存在多台候选或目标不可用时，再请用户选择或完成连接。历史记录用于匹配目标，实际连接以本轮检测为准。设置 `platform=android` 或 `platform=ios`，按下表核验。

| 场景 | 执行入口 |
|---|---|
| 安卓 USB | 读取并执行 [Setup 的 Android 真机环境准备](../assets/gamedock-cli/skills/gamedock-cli/references/setup.md#android)，直接核验有线设备，不打开无线向导。 |
| iPhone USB | 按 [Setup 的 iPhone 真机环境准备](../assets/gamedock-cli/skills/gamedock-cli/references/setup.md#iphone)对目标设备运行 `gamedock setup ios phone --device <UDID> --check`，读取 `ready` 和各步骤结果，并用 `gamedock device processes --device <UDID>` 核验设备可访问。就绪后直接准备调试入口；信任、开发者模式或镜像未就绪时，才打开向导补齐对应步骤。 |
| 无线（两端） | 读取并执行 [Setup 的无线调试](../assets/gamedock-cli/skills/gamedock-cli/references/setup.md#无线调试)，已有无线连接先核验，已就绪时直接使用；未就绪时按原生流程连接或配对，按需启动或复用向导，不重复配对。 |

设备连接与互动内容调试回连分别核验，设备就绪后再创建会话。USB 可用不代表互动内容到电脑的网络通道可达。向导仅用于当前任务需要的步骤，不要求 USB 用户无线配对、扫码或拔线，也不为显示 USB 按钮故意制造无线失败。

继续准备测试包前，按原生 Setup 确认目标设备、系统和连接方式，核验授权／信任、配对及对应开发环境已就绪，记录设备 ID 和 Workspace。历史连接记录、设备仅被枚举出来或用户回复“连好了”均不能代替本轮连接核验；GM、DevTool 等互动内容通道留到测试包启动后核验。

同时核验手机上实际用于调试的抖音客户端：版本须为 41.1.5 或更高，且登录与本轮创作工具授权相同的抖音账号。无法自动读取时立即请用户确认；账号不一致、版本过低或尚未确认时先处理，不继续准备测试包或尝试拉起。已有核验在设备、客户端或账号变化后重新进行，不要求用户在每轮重复确认。

挂载开发者镜像时，若错误包含向 `gs.apple.com` 请求签名失败，以及超时、证书或 `requestTicket: failed to send request` 等信息，请用户按向导提醒检查网络；正在使用 VPN 时可先断开或切换网络，再点击“重新检测”。保留错误详情，不把所有 `mount_failed` 都归因为 VPN，不自动更改用户网络设置；等待用户操作后再重试。

### 向导页面与用户告知

本节用于检测发现需要用户处理的信任、开发者模式、镜像或无线配置步骤。已确定 iPhone 时，启动 `wizard.py` 使用 `--device <UDID> --platform ios --background`，将目标设备直接带入页面并自动检测、定位到未完成步骤。安卓需要无线向导时使用 `--platform android --background`。已就绪设备直接进入调试。启动向导后，取得真实 URL、PID 和日志后让启动命令结束，向导在独立后台会话继续运行；不要依赖宿主前台命令维持一小时以上的等待。优先复用仍可访问的已有向导，使用结束后按返回的停止命令关闭。启动或复用向导后，使用当前宿主的浏览器／页面打开能力显式打开返回的真实 URL，并确认显示了设备向导。`wizard.py` 内的 `webbrowser.open()`、进程存活和 HTTP 200 都只说明已尝试打开或服务可达，不能据此声称页面已经打开。

需要用户在向导完成操作时，只给当前一步和完成条件；本轮等待用户的最终回复必须包含真实、可点击的向导链接，不能只留在中途消息或工具日志里。安卓 USB 按 Setup 准备时，直接告知当前操作及核验结果，不要求打开向导。例如（替换为本轮实际值）：

> 请打开[设备向导](<本轮实际 URL>)，在向导页按提示完成〈当前一步〉。页面显示〈本步完成条件〉后告诉我，我会检查连接结果并继续调试。
>
> 完成且调试好后，你可以告诉我：我要用**抖音小站CLI**发布到抖音。
> 我会帮你上传，并为你提供发布页面。

无法打开或核验页面时，说明真实阻塞，提供链接让用户手动打开，不声称“已打开向导”。设备就绪和真机调试验证分别以实际结果为准，不能以用户回复“连好了”代替实际连接核验。

## 选择待调试版本

设备连接核验通过后，优先沿用当前工程状态或用户提供的 `task_id` 与版本，确认待调试版本已上传且处理成功，直接进入[准备调试入口](#准备调试入口)。不因开启调试而重复校验、打包、生成封面或上传。缺少当前版本或修复实际修改了产物时，按规则 6 的真机调试上传分支执行静态校验、打包检查和上传，复用已有标题与封面，不设置 `DOUYIN_INTERACT_BRIDGE_DEBUG_COPY`。普通调试只读取启动、采集所需文档，不预先读取副本工具源码或 GM 接入教程。

## 创建并上传调试副本

仅当用户要求修复具体问题、且自动测试需要 GM 时执行本节。先说明要自动执行的操作或读取的状态为何需要 GM；已有设备输入、日志或 DevTool 足以验证时跳过本节。设备连接仍须先核验通过。

1. 定位当前作品的源码目录或 ZIP 及对应版本。优先使用可重建的源码；标准 ZIP 可用展开后的副本。只拿到远端任务时，先找对应的本地输入，找不到再请用户提供。为本轮使用独立 Workspace。
2. 用副本记录工具生成同级副本并记录原件哈希。后续直接使用返回的 `copies[].root`，恢复时沿用该账本。

   ```sh
   artifacts="$skill_dir/scripts/debug_copy_artifacts.py"
   ledger="$workspace/real-device-debug/artifacts.json"
   python3 "$artifacts" --ledger "$ledger" copy --input "$source_or_zip"
   ```

3. 按随包 [GM 接入与场景注册](../assets/gamedock-cli/skills/gamedock-cli/references/debug.md#接入与场景注册) 找到真实的互动内容启动、出首屏和问题触发位置。通过工具的 `inject`、`new-file` 或 `replace` 登记本轮所有测试代码、文件和配置。JS 打点使用 `typeof GD_DEBUG !== "undefined"` 判断接入状态，并以实际就绪、切页或触发条件为准。Godot 使用 `PMDebug` GDScript 接入并重新导出。业务修复写在测试块之外。
4. 对比副本源码，保留原玩法；按规则 6 的真机调试上传分支完成静态校验与打包检查，不运行模拟器自检。构建型项目使用副本导出得到的可上传目录。设 `test_product` 为该副本目录的绝对路径，先用 `ready` 核对打点与上传目录。

   ```sh
   python3 "$artifacts" --ledger "$ledger" ready --product "$test_product"
   DOUYIN_INTERACT_BRIDGE_DEBUG_COPY="$test_product" douyin-interact-bridge-cli check "$test_product" --json
   DOUYIN_INTERACT_BRIDGE_DEBUG_COPY="$test_product" douyin-interact-bridge-cli upload "$test_product" --new --title "$test_title" --cover "$cover" --json
   ```

   CLI 会在指定副本的打包阶段加入随 GameDock 提供的 GM 运行时，调试链接带启动参数时才加载。源码入口中由工具登记业务打点，JS 工程的 SDK 文件和加载语句由 CLI 生成，不再照搬原生 Debug 的手动复制／加载示例，也不把小游戏 SDK 直接加入待转换的 H5 入口；Godot 按原生 GDScript SDK 接入并登记账本。业务行为与 GM 通道均由真机确认。记录上传返回的测试 `task_id` 和 `version`，后续测试版只更新该独立草稿。

## 准备调试入口

对选定的已上传且处理成功版本执行 `--mode debug`；仅 GM 自动测试使用注入副本的任务与版本。业务 CLI 使用新版 GameDock `minigame prepare-scheme` 准备参数，再将参数交给平台生成完整预览链接。调试参数必须由平台封装，不要在返回的签名链接外追加 `inspect` 或 `ide_config`。

```sh
douyin-interact-bridge-cli real-device-preview "$task_id" --mode debug --platform "$platform" --json
```

CLI 先取得基础预览链接，再由原生 `prepare-scheme` 生成参数并交平台重新封装。记录返回的 `task_id`、`version`、`launch_id`、`workspace`、`gamedock_path`、`scheme_packed`（同 `preview_schema`）和有效期，两个链接字段分工如下：

| 返回字段 | 含义与用途 |
|---|---|
| `scheme_packed`（同 `preview_schema`） | 平台二次封装后的最终启动链接；外层仅携带平台 `config_id`，`inspect`／`ide_config` 等调试参数保存在平台后端配置中。**调用 `minigame open` 时传入此字段**。 |
| `native_scheme_packed` | 平台封装前由原生 `prepare-scheme` 产出的中间参考链接，仅用于查看本次提交给平台的房间端口与调试参数。 |

两端此时均尚无 Session，状态为 `ready_to_open`。debug 默认启用 DevTool；需要关闭 DevTool 时可用 `--preset verify` 准备。新版不再支持 `--phone-ip`。将本轮变量设为实际返回值。

## 打开互动内容并创建调试会话

读取并执行 [Usage 的启动、采集与控制](../assets/gamedock-cli/skills/gamedock-cli/references/usage.md#启动采集与控制)和[预生成启动链接](../assets/gamedock-cli/skills/gamedock-cli/references/usage.md#预生成启动链接)。使用上一步业务 CLI 返回的 `scheme_packed`（同 `preview_schema`）与同一 `launch_id` 调用 `gamedock minigame open`（`--mode debug` 已在准备阶段启用 DevTool，直接传入以下参数即可），记录返回的 `sessionId`，核验实际模块状态：

```sh
gamedock minigame open --device "$device_id" --scheme-packed "$scheme_packed" --launch-id "$launch_id"
```

此处只沿用业务 CLI 已准备的启动参数，不再执行原生 `prepare-scheme` 重新生成参数，也不按原生上传示例取得其他包体的链接。

业务侧补充：

- 沿用本轮已核验账号和版本的抖音客户端，拉起和采集保持同一客户端；同时安装内测版和正式版时，不默认切换到另一个客户端，也不把其中一个的账号或版本当作另一个的核验结果。
- 安卓链接以 `aweme://` 开头时，仅将前缀替换为 `snssdk1128://`，其余签名参数原样保留；iOS 保留原链接。设备连接就绪后直接拉起，无需用户再扫码。
- 网络配置和地址可达性按 Setup 排查。USB 设备连接不会自动转发互动内容调试通道；安卓无法局域网回连时见 [USB 回连排障](#安卓-usb-回连排障)。
- 若实际返回可用的调试页面链接，提供给用户；不预设未返回的页面、字段或刷新频率。用户复现后主动查询，汇报已采到与缺失的数据，不把通道就绪或错误数为零视为验收通过。

### Console 未连接时

GameDock 会话包含三条相互独立的通道，`session state` 分别报告各自状态：

| 模块 | 承载能力 | 底层通道与前提 | 排查入口 |
| --- | --- | --- | --- |
| `modules.dev-tool` | `--mode debug` 启用 DevTool 时的 console 日志、JS 异常、CPU 录制 | V8／WebKit Inspector 独立 WebSocket 调试房间（与 `perf-game.js` 及 GM 通道解耦） | `session state` 中的 `modules.dev-tool`、平台封装链接与配套 `launch_id`、调试房间端口连接 |
| `modules.game-master` | GM 指令、states、stage、event、counter，以及关闭 DevTool（`--preset verify`）时的日志转发 | 包内加载 GameDock SDK（`perf-game.js` / `PMDebug`）并连接 GM／profiler 通道 | `session state` 中的 `modules.game-master`、SDK 加载顺序、最终包内 SDK 与 [Debug](../assets/gamedock-cli/skills/gamedock-cli/references/debug.md) 接入说明 |
| `modules.process-profiler` | 设备进程与系统层采集 | 设备侧系统采集通道 | `session state` 中的 `modules.process-profiler` |

`gamedock-cli minigame game-master snapshot --logs` 是全会话统一的日志查询命令：启用 DevTool 时读取 `modules.dev-tool`（V8／WebKit Inspector）的日志流，关闭 DevTool 时读取 `modules.game-master`（游戏 SDK）转发的日志流。收不到 console 日志时，按以下顺序核对：

1. **查模块状态**：在 `session state` 中查看 `modules.dev-tool` 的实际状态与错误信息，按观测到的状态继续向下核对并据实记录。
2. **查平台封装链路**：小站的 `feed_card_preview?config_id=...` 由平台后端配置承载 `inspect`／`ide_config` 参数。核对业务 CLI 的两次预览请求，确认第二次请求已提交 `prepare-scheme` 生成的参数，且 `gamedock minigame open` 直接使用第二次返回的最终 `scheme_packed` 与对应的 `launch_id`（`--mode debug` 已在准备阶段启用 DevTool，预生成链接启动时直接传入 `--scheme-packed` 与 `--launch-id` 即可）。
3. **查 Inspector 房间端口**：Service 的 HTTP 端口与每轮 Inspector 调试房间的 WebSocket 端口相互独立。核对本轮 Inspector 房间的实际地址、端口及手机侧连接记录；重新生成启动参数或重启 Service 后，更换为新一轮配套的 `scheme_packed`（或对应二维码）和 `launch_id`，确保拉起或扫码对应当前活跃 Session。

### 拉起失败处理

1. 首次拉起失败、打开后不可用或原生命令等待超时，先保存实际错误与本轮状态，核验实际抖音客户端的账号是否与创作工具授权一致、版本是否达标，再按错误排查解锁、授权、链接有效期和网络。不能仅凭失败就断定是账号或版本问题，也不能把设备连接成功当作客户端核验通过。
2. 需要用户切换账号、更新抖音、解锁或确认授权时，立即用简明话术交付当前操作并等待，不继续自动拉起、生成新链接或创建会话。报错已明确锁屏时直接请用户解锁，不再通过反复截图确认同一问题。
3. 确认原因已修复后，仅重试一次；仍失败则停止自动拉起，说明已验证项、阻塞和下一步，并保留证据。用户随后完成新的修复或明确要求继续时，再恢复验证。状态查询沿用原生命令的超时与有限等待，不写无限轮询，不把一次超时变成反复重启。

## 复现并取证

按目标读取并执行原生指引，不另写一套命令：

| 目标 | 原生指引 |
|---|---|
| 启动异常、黑屏、GM 接入和业务状态 | [Debug](../assets/gamedock-cli/skills/gamedock-cli/references/debug.md)，Godot 接入按其中 GDScript SDK 小节 |
| Session 状态、日志查询、CPU 录制、截图及关闭归档 | [Usage 的启动、采集与控制](../assets/gamedock-cli/skills/gamedock-cli/references/usage.md#启动采集与控制)和 [Workspace 管理](../assets/gamedock-cli/skills/gamedock-cli/references/usage.md#workspace-管理) |
| 数据覆盖、业务区间、CPU 调用树和离线分析 | [Trace](../assets/gamedock-cli/skills/gamedock-cli/references/trace.md) |

普通调试优先启用 DevTool，console 来自 V8／WebKit，不依赖 GM。GM 未连接不阻塞普通调试，也不为补齐模块而注入 SDK。关闭 DevTool 时仅可使用已连接的 GameDock SDK 转发日志；没有该通道就说明限制，不默认补装 SDK。JS CPU 录制仍需启用并核验 DevTool。所需模块缺失、连接失败或没有样本时保留实际错误，不能当作无异常。

采集前记录设备与系统、测试任务与版本、场景、操作顺序和发生时间；采样时长、数据覆盖及可用指标以本轮模块和归档为准。查询和控制使用 Service 的 Session ID，离线分析使用 fetch 返回的归档 ID。

**采到真机错误后先告知用户。** 先按[宿主日志降噪](#宿主日志降噪)排除已知噪声，再说明已确认的错误、触发操作、影响和下一步；原因未知时如实说明。重复报错合并，保留关键原文和完整日志，告知后继续定位。取证结束按原生流程关闭并归档本轮 Session。

## 宿主日志降噪

真机调试时，仅忽略请求主机名精确为 `minigame.zijieapi.com` 的 `createInnerRequestTask:fail url not in domain list` 错误。主机名从该错误的 `url ==` 后解析，不做域名子串匹配；其他域名或其他错误一律按原规则处理。

该错误不主动告警、不计入失败、不触发修复；完整原始日志仍保留，实际玩法异常照常取证和报告。


## 真机操作与结果核验

对用户的回复按 SKILL.md 的“面向用户先说结果和操作”执行：将状态和取证结果转成具体玩法现象，保留已验证与待验证的区别；不要将模块、指令、采集字段和事件列表作为用户进度说明。需要用户配合时只给当前一步，不把后续整套测试清单一次发出。控制能力限制描述本轮实际情况，例如“这次还需要你在手机上实际滑动验证”，不泛化为整个系统都不支持操作。例如（仅在对应结果已验证时使用）：

> 手机已连接，方块移动、计分和结束提示已检查。实际触屏还没验证，请先在手机上点一下“←”，看看方块是否移动；告诉我结果后，我会继续检查滑动和页面切换。

设备查询与截图按 [Usage 的设备操作](../assets/gamedock-cli/skills/gamedock-cli/references/usage.md#设备操作)，仅已按需接入 GM 的修复自动测试使用 [Debug 的 GM 指令](../assets/gamedock-cli/skills/gamedock-cli/references/debug.md#gm-指令)。屏幕输入使用当前已具备的设备控制能力，安卓可使用 ADB；输入不可用时请用户试玩，Agent 采集日志和画面状态。

复用本轮连接，按截图定位后输入并核验业务反馈；场景变化后重新定位，断连时停止输入并按所选连接方式恢复。

核对待测包和版本，按待测场景、触发操作和预期现象核对真机画面、状态和日志。已按需接入 GM 时，可用 GM 调用互动内容内部处理逻辑验证对应业务路径；宿主入口、实际点按和手势、音频听感分别记录验证情况。在真机核验云档读写；遇到真机缺少宿主接口时，记录原始报错和影响，保留互动内容原有降级行为。

用户要求汇总报告时，按版本记录复现、根因、改动、证据和待验收项。附已有截图及可获取的录屏，标注真机设备、版本和操作方式。历史文档与本轮结果有差异时，核对测试任务与版本，再逐项说明变化。

### 安卓 USB 回连排障

安卓设备无法通过局域网回连，且 USB ADB 已可用时，可在 macOS 复用已实测的 USB 端口转发：

1. 创建本轮独立 Workspace，执行 `gamedock workspace init --service local --host-adapter game-container --host-ip 127.0.0.1`。将业务 CLI 的 `DOUYIN_INTERACT_BRIDGE_GAMEDOCK_WORKSPACE` 指向同一 Workspace，再生成安卓调试入口，记录 `launch_id` 和 `preview_schema`。
2. 用 `gamedock service info` 取得 Service 的 PID、HTTP 端口与内部 WebSocket 端口。用 `lsof -nP -a -p "$service_pid" -iTCP -sTCP:LISTEN` 查看该进程的监听端口，排除 HTTP 和内部 WebSocket 后，剩余的房间监听端口须唯一。对 HTTP 端口、`websocketUrl` 的端口及房间端口去重后分别执行 `adb -s "$device_id" reverse --no-rebind "tcp:$port" "tcp:$port"`。`adb -s "$device_id" reverse --list` 应列出本轮 HTTP 端口、Inspector 房间端口，以及启用 GM 时对应的 WebSocket 端口映射。
3. 按上文原生 Usage 打开本轮调试链接并查询 Session，截图确认出画，按实际日志通道取证。取证并关闭 Session 后，用 `adb -s "$device_id" reverse --remove "tcp:$port"` 移除本轮创建的各条映射。


## 清理和交付

普通调试结束后只关闭、归档本轮 Session，交付已有日志和实际验证结果；未修改产物时不生成新包。修复未注入 GM 时直接校验并交付修复包，不执行注入账本清理。

仅本轮创建了 GM 注入副本时，Agent 在复测后执行以下账本清理，保留测试块之外的业务修复。需要构建的副本先重新导出干净产物。打包时关闭调试副本注入，生成与原包、测试包分开的最终 ZIP。

```sh
python3 "$artifacts" --ledger "$ledger" clean
# 如有导出步骤，在副本内重新导出到干净目录，然后将 clean_product 指向该目录。
DOUYIN_INTERACT_BRIDGE_DEBUG_COPY= douyin-interact-bridge-cli pack "$clean_product" --out "$workspace/game-fixed.zip" --json
douyin-interact-bridge-cli check "$workspace/game-fixed.zip" --json
# 核对干净包与本轮真机复测结果，再生成交付验证记录；不运行模拟器自检。
python3 "$artifacts" --ledger "$ledger" verify --package "$workspace/game-fixed.zip" --version "$retested_version"
```

用 `verify` 确认测试 SDK、打点、加载引用和构建注入已消除，并校验原文件和最终 ZIP。若测试边界被改动或旧生成目录仍有测试代码，按报错处理后重新构建验证。交付验证通过的 ZIP 附件，附件不可用时给完整绝对路径。说明真机复测对应的测试版本，以及干净包实际完成的检查。

普通调试或修复复测交付结果时，末尾原样附上发布提醒：

> 完成且调试好后，你可以告诉我：我要用**抖音小站CLI**发布到抖音。
> 我会帮你上传，并为你提供发布页面。
