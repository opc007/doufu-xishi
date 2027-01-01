# 报错和处理

先看退出码，再看 JSON 里的 `error`、`errors`、`fail_reason` 和 `next`。把报错原样告诉用户；同一处报错改了两次还在，停下来，不要绕开它。

## 退出码

| 退出码 | 含义 | 怎么做 |
|---|---|---|
| 0 | 成功 | 按[当前请求](../SKILL.md#按当前请求选择任务)选用 `next` 中的后续步骤，目标齐备时交付结果 |
| 2 | 参数不对 | 重看 `--help-json`，对齐参数再跑 |
| 3 | 本机环境：CLI 版本过低、预览没收到报告、或当前工程不能直接出产物 | 见下面「退出码 3」 |
| 4 | 没登录或登录过期 | 按 SKILL.md 规则 8 登录，原命令重试一次 |
| 5 | 校验、运行或平台处理不通过 | 按下文区分本地校验、预览和平台处理。上传失败先看阶段，不直接重传 |
| 6 | 平台失败、等处理超时 | 把 `error` 原样告诉用户，不自己重试；等处理超时用 `status` 看。要平台同学排查时执行 `log export --json`，把 `zip` 交给用户转发 |
| 7 | 等用户在浏览器里确认（登录授权、投稿） | 把 `url` 原样给用户，接着照 `next`：登录跑 `auth wait`，投稿等用户说好了再 `status` |

遇到 `status_code: "40380"` 时，提供[邀请码申请问卷](https://wj.toutiao.com/q/v2/7714997696545046591/tq44Q4V1/414b/#/)，请用户填写并等待运营开通。用户回复“问卷已提交”时，原样回复「问卷已提交，接下来请等待运营开通。收到开通通知后告诉我，我会核验结果并继续。」，结束本轮等待，不反复轮询或重试原命令。收到开通通知后核验登录和使用资格，通过后重试原命令；提交问卷不等于已开通，已有抖音小站CLI的有效登录凭证可继续使用。

## 退出码 2

| `error` 里有 | 处理 |
|---|---|
| 里没有互动内容 | 目录指错了。H5 互动内容要有 `index.html`，互动内容产物要有 `game.js` 和 `game.json` |
| 不是空目录；template 不覆盖已有文件 | `template` 只生成参考模板：换一个新的空临时目录。用户的工程不要用 `template` 生成，照参考模板自己建；已有工程直接 `check` |
| 还没上传过，不知道是哪个作品 | `status`、`publish` 前先 `upload`；或者加 `--task <任务 id>`（`list --json` 能查到） |
| --task 和 --new 只能用一个、缺少、多了参数、只能是 | 对照 `--help-json` 改 |
| 标题要 1 到 30 个字 | 改短标题（去掉首尾空格后 1 到 30 个字），再 `upload --title …` |
| 封面 … 读不了、太大了、不是 PNG 或 JPG 图片 | 换一张不超过 10 MB 的 PNG 或 JPG 竖版图片，再 `upload --cover …` |
| 互动内容包不能放在工程里面 | `pack --out` 换到工程外面，或者不写 `--out` |
| 作品 … 已经投稿，投稿后不能再换包 | 投稿后不再更新。问用户是否作为新作品发布；是的话 `upload --new`（建一个新任务） |
| `unknown flag: --engine`、`--dimension` | 核对 CLI 版本和 `template --help`。升级后按 SKILL.md 选择引擎，`--dimension` 仅用于 LayaAir 和 Cocos |
| 没有这个命令：init、upload、publish | 装的是原型或旧版 CLI：请用户按 [install.md](install.md) 重装或升级 |

## 退出码 3

| `error` 里有 | 处理 |
|---|---|
| 版本过低、低于最低版本 | CLI 启动时会自动更新，到这里说明没更新成功（标准错误里有「自动更新没成功」的原因，常见是写不了安装目录）：请用户运行 `douyin-interact-bridge-cli upgrade`，还不行就重跑安装命令，再跑原命令（[install.md](install.md)） |
| skill … 已自动更新到 … | 不是故障：skill 已换成新版本，原命令还没有执行。按 `next` 重新读取 `SKILL.md`，再执行原命令 |
| 本机的 skill … 没能更新到最新版本 … | 冒号后面是原因，常见是写不了 skill 目录：按 `next` 重跑安装命令，重新读取 `SKILL.md` 后再执行原命令（[install.md](install.md)） |
| 环境变量 DOUYIN_INTERACT_BRIDGE_SIMULATOR 指的目录里没有 sim.html | 这个环境变量是开发 CLI 时用本地模拟器页面的；做互动内容时去掉它，用线上模拟器 |
| 30 秒内没收到运行报告 | 见下面「预览没收到报告」 |
| `selftest_blocked: true`、找不到可用的无头浏览器、无法启动无头浏览器自检 | **立即停机并按 [SKILL.md 标准阻塞上报规范](../SKILL.md#标准阻塞上报规范)上报阻塞**：严禁手写 CDP/Playwright 脚本、伪造 `window.dy` 或改用鼠标事件绕过；请用户安装 Chrome/Chromium/Edge 或通过 `--selftest-browser <路径>` 指定后重试，必要时 `log export --json` 附上日志 |
| 写不进本机（登录时，`home` 是写不进去的目录） | 照 `next`：多半是你的沙箱不让写工作区外的目录，申请越过沙箱重跑同一条命令，之后的 `login`、`auth wait` 也这样跑；越不过沙箱时，请用户在自己的终端执行 `next` 里的登录命令，登录好后重试原命令 |

### 预览没收到报告

[无头自检脚本](preview-selftest.md)负责启动 CLI 会话和无头浏览器，等待模拟器 iframe 回传运行报告。没收到报告时按顺序排查。

1. 自检页面未加载时，查看脚本输出，确认可执行的 Chrome/Chromium 能访问 CLI 的本机回环地址。超时后重跑同一场景的无头自检。
2. 缺少无头浏览器或无法访问本机端口时，报告环境原因和未验证的范围。
3. 页面加载后互动内容启动失败时，查看 `report.errors` 和控制台日志。指定了 `--site` 时，检查自检浏览器能否访问站点并下载本机产物。
4. 互动内容加载出来了还是没报告：开局卡住了。查开局是不是在等 SDK 的结果、等字体或素材全部加载完、在 `while` 里死等；照 canvas2d.md 的例子改成先画第一帧、结果回来再用。

## 退出码 4：登录

| `error` 里有 | 处理 |
|---|---|
| 还没登录、登录过期了、登录已失效 | `login --json`，把授权链接给用户，再 `auth wait --json`，授权后原命令重试一次 |
| 本机的登录凭证是别的平台地址的 | 同上，重新登录 |
| 授权链接过期了 | 用户 10 分钟内没确认：重新 `login` |
| 用户在授权页点了「取消」 | 问用户还要不要登录；要的话重新 `login` |
| 没有进行中的登录 | `auth wait` 之前要先 `login` |

不要向用户要密码、验证码，也不要把凭证写进命令行或文件。

## 退出码 5：check 不通过

`errors` 每条带 `rule`、`file`、`line`、`message`、`fix`。各规则号的意思和改法见 [checklist.md](checklist.md)。最常见的是 `h5.convert`：

| `message` 里有 | 原因 | 处理 |
|---|---|---|
| esbuild 的英文原文，比如 `Unexpected ";"`、`Expected ")" but found "{"`、`Expected identifier but found "="` | 脚本语法错误；`file`、`line` 指向你的源文件，`fix` 是空的 | 照 `message` 改那一行 |
| 转换后的脚本有语法错误 | 你的源文件单独看没问题，套上适配层以后出错（少见） | 把 `message` 原样告诉用户；先查脚本里有没有和适配层撞名的全局写法 |
| 找不到脚本里引用的模块 | `import` 的模块不在工程里，importmap 也没写 | 放进工程，或在 importmap 里写上它的路径 |
| 取不到站外脚本 | 地址打不开、版本号不存在、本机没网，或超过 8 MB | 核对地址和版本；或下载下来放进工程 |
| 站外模块地址不对 | importmap 里写的不是 http(s) 地址 | 改正 |
| 路径跳出了互动内容包 | 脚本引用了工程目录外面的文件 | 把文件拷进工程 |
| 脚本是空的 | `index.html` 引的脚本没有内容 | 写上互动内容脚本 |

`upload` 返回 `stage: "check"` 和 `errors` 时，本地校验失败，尚未上传。记录首条阻断的 `rule`、文件、行号和原文，按 `fix` 修复后先对同一工程跑 `check --json`。同一根因仅行号变化也计入两次修复上限。通过后按主 Skill 规则 6 核对上传条件。

`h5.convert`、`h5.video`、`minigame.project-config` 这几条的 `fix` 是空的，照 `message` 和 [checklist.md](checklist.md) 改。

`api.timing.*` 是运行事实确认的时序违规：查看 `api_compatibility.findings[].timing` 的对象、src 代际、阶段和轨迹，按 [SDK 调用时序](sdk-timing.md) 修复。catch、后续 ready 或截断不会消除失败，ZIP 写入前即被阻断。`api.timing-check-incomplete` 则表示必需检查缺失：确认 Node 可用并用同版本工具重跑；不要将它当作业务违规。音频直接 play 和视频预加载不要求新增等待。

## 退出码 5：preview 运行不通过

`report` 里：

| 字段 | 意思 | 处理 |
|---|---|---|
| `started: false` | 产物没跑起来 | 看 `errors`；多半是 `game.js` 一开头就抛了异常 |
| `error` 是「模拟器未捕获就绪方式或帧回调」 | 报告缺显式就绪信息和 RAF 时间 | 用当前版本的模拟器重跑。同步绘制可通过显式 Ready 上报，画面在模拟器里检查 |
| `error` 是「每次启动只应发送一次通知」 | 启动通知重复或次数异常 | 检查是否重复初始化，业务使用 dy SDK 的首屏就绪回调 |
| `screen_painted: false`，`error` 是「屏幕一直是同一种颜色（黑屏或白屏）」 | 互动内容跑起来了、帧回调也有，屏幕画布上却没画出内容。最常见的是画布尺寸按页面元素算（`clientWidth`、`getBoundingClientRect`、`ResizeObserver`）：互动内容里页面元素没有布局，尺寸是 0，`check` 会提醒 `h5.dom-size`；其次是渲染器的画布不是互动内容建的第一块画布（第一块才是屏幕），或者首帧在等素材全部加载 | 画布和相机按 `window.innerWidth`、`innerHeight` 设，窗口变化听 `resize`；让渲染器最先建画布；先画首帧、素材回来再换上。`screen_painted` 为 `null` 是模拟器判断不了，不挡通过 |
| `error` 是「模拟器未收到启动通知」 | 启动通知未发出或发送失败 | 查看启动日志。用旧版 CLI 生成的产物可用当前版本重新打包后预览。业务接入见[首屏就绪](container.md#首屏就绪) |
| `errors` | 运行时的报错原文 | 照着改。报错的行号是转换后 `game.js` 的：在原脚本里搜报错附近的代码 |
| `api_timing.has_violation: true` | 当前会话已确认时序违规，即使代码吞错仍失败 | 按 `api_timing_findings` 修复；重新运行创建新会话 |
| 缺 `api_timing` 或状态 incomplete/skipped | 未完成必需监控，不能报告验收通过 | 使用同版本模拟器重新生成预览，核对加载与事实来源 |
| `unsupported_api` | 产物（douyin-interact-bridge-sdk、适配层）访问过、模拟器没有的宿主接口 | 不挡通过。对应的 `dy` 可选接口在模拟器里没有，确认互动内容在它不存在时照常能玩。`globalThis.toy`、`globalThis.Phaser` 这类名字是互动内容或第三方脚本在找别的平台的全局，按 [convert.md](convert.md)「第三方 SDK 剔除清单」查 |

### 运行时报错

| `errors` 里有 | 原因 | 处理 |
|---|---|---|
| `tt.xxx is not a function`、`tt is not defined`、`Cannot read properties of undefined (reading '…')`（读的是 `tt` 上的接口） | 互动内容里用了宿主的 `tt`：产物入口只留了 `request`、`callGameContainerMethod`，其余都屏蔽了 | 改成浏览器写法或 `dy` 的接口（[sdk.md](sdk.md)）；`dy` 没有的能力先去掉，和用户确认 |
| `openplay is not defined` | 还在用旧的 `openplay` SDK（`check` 会提醒 `h5.legacy-sdk`） | 同上，迁到 `dy` |
| `dy.xxx is not a function` | 用了 `dy` 的可选接口，这个环境没有 | 调用前先 `typeof dy.xxx === 'function'` 判断，没有就跳过 |
| `[dy] 请通过互动内容入口加载此模块` | 产物的模块没经过 CLI 编出的入口就被加载了，产物被手改过 | 不要手改 `.douyin-interact-bridge-cli/build/` 里的产物；回到工程重新 `check` |
| `[dy] 无法初始化 dy：运行环境无法隔离宿主能力`、`[dy] 无法初始化 dy：当前运行环境不受支持` | 宿主环境的问题，不是互动内容代码的 | 把报错原样告诉用户 |

## 上传：平台处理失败、超时

| 情况 | 处理 |
|---|---|
| 退出码 5，带 `task_id`、`version` 和 `fail_reason` | 平台处理失败。保留原任务、版本和失败原文。原因不清先用 `status --task <任务 id> --json` 核对，不能凭本地通过认定平台已通过。修复并满足规则 6 后再传原任务 |
| 平台提示未识别到可达的业务逻辑 | 检查入口能否启动互动内容，并在 Web 模拟器验证首屏和操作。旧规则可能以此拦截上传，按实际 `fail_reason` 处理 |
| `package.js-module` 或 `package.js-dynamic-module` | 检查最终包内的模块引用。包内文件用 `./` 或 `../` 相对引用，缺失文件从工程补齐。动态加载改成字面量或能静态枚举的分包映射 |
| 退出码 6，等待新包处理超时 | 平台还在处理：不要重新上传，过一会儿 `status --json` 看 `task.stage_text` |
| 退出码 6，「上一个包还在…，处理完才能再传」「package is being processed」 | 上一次上传还在处理：过一会儿 `status --json`，处理完再 `upload` |
| 退出码 2，`requires_confirmation: true`，「检测到本地已有未投稿的历史草稿」 | 本地 `.douyin-interact-bridge-cli/state.json` 已记有未投稿 `task_id` 且本次传入了新标题或封面：把返回的 `task_id`、`existing_title`、`existing_version` 展示给用户，由用户明确选择复用旧草稿（显式加 `--task <task_id>`）还是作为新作品上传（显式加 `--new`），禁止静默覆盖；若仅改包迭代且不改标题/封面，直接无参 `upload` 会继续续传原草稿 |
| 退出码 6，`conflict_kind: "name_exists"`，或报错含「名称已存在」「标题已存在」 | **立即停止在同一旧任务上原地改标题盲试**：先核对是否复用了旧 `task_id`（`status --task <task_id> --json`），并执行 `log export --json` 导出含 `logid` 的日志反馈平台确认冲突字段；不要把“平台草稿残留”当作已证实根因。若用户明确选择作为新作品上传，再使用 `upload --new` |
| 退出码 6，其他平台错误 | 把 `error` 原样告诉用户（带上 `logid`）；平台的问题不是改工程能解决的。`log export --json` 导出运行日志（请求写成了 curl，带响应和 logid），把 `zip` 路径给用户转给平台同学 |
| 退出码 3，「任务 … 已经建好，但记不进工程状态」「互动内容包已交给平台，但记不进工程状态」 | 之后的 `upload`、`status`、`publish` 加 `--task <返回的 task_id>` |
| 退出码 2，「已经投稿……不能再换包」 | 见上面「退出码 2」：问用户要不要 `upload --new` |

## 投稿：publish

| 情况 | 处理 |
|---|---|
| 退出码 7，`status: "pending"`，带 `url` | 正常：发布页已打开（`opened` 为 false 时没打开，把 `url` 给用户）。把定好的标题、封面一起给用户，请用户填好并确认投稿（SKILL.md 规则 7），用户说好了再 `status --json` |
| 退出码 5，「处理失败，不能投稿」「还在处理」「还没有可以投稿的版本」 | 先 `upload`，处理成功、用户满意后再 `publish` |
| 退出码 0，`status: "submitted"` | 已经投稿过了：把 `publish_status_text` 告诉用户，审核结果在创作者中心「内容管理」 |
| `status` 里 `publish_status_text` 是「待提交」 | 发布记录建了但没交到创作者中心：请用户回到发布页重新提交；再执行一次 `publish` 会重新打开 |
| 审核没通过、作品被删 | 告诉用户到创作者中心「内容管理」看原因；这个作品不能再上传，改了要发得 `upload --new` 新建 |

## 模拟器里看起来不对

| 现象 | 原因 | 处理 |
|---|---|---|
| 白屏、黑屏，没有报错 | 画布没铺满、没设像素尺寸；画布尺寸按页面元素算成了 0（`preview --json` 报 `screen_painted: false`）；画面画在屏幕外；开局在等什么 | 画布宽高在 `resize` 里按 `innerWidth × 像素比` 设，不读页面元素的尺寸；按设计尺寸缩放、居中；第一帧不等任何结果 |
| 中文显示成方框 | 没有中文字体，或者没加载上 | 复用模板 `fonts/NotoSansSC-Subset.ttf`（~101 KB），在 `ready()` 之后用 `dy.loadFont` / `FontFace` 加载并重绘 |
| 中文正常，个别符号是方框（❮ ❯ ✦ ✳ ♜、emoji） | 参考模板带的字体是常用字子集，没有 emoji 和这类装饰符号；原来 HTML 界面里的符号靠系统字体显示 | 换成字体里有的符号（◀ ▶ ★ ● ← → ↗ ∞ × ♪），或者用画布画成图形 |
| 菜单、按钮、文字不见了 | 是 HTML 元素，互动内容里只显示画布 | 画到画布里（[convert.md](convert.md)「界面是 HTML 的互动内容」） |
| 点了没反应 | 没在画布上听 pointer 事件 | 在画布上 `addEventListener('pointerdown', …)` |
| 画面只占屏幕一角、模糊 | 没乘像素比，或没按屏幕缩放 | 见 canvas2d.md「设计尺寸和屏幕」 |
| 切回来一下掉很多东西 | 回前台没重设计时 | H5 在 `visibilitychange` 里 `document.hidden` 变回 false 时重设上一帧时间；每帧的 `dt` 截在 0.05 秒以内 |
| 没有声音 | 静音、自动播放受限、漏接音轨或接口不兼容 | 核对宿主音乐开关、Feed 播放调用和 `[adapter]` 日志。浏览器报 `NotAllowedError` 时单独验证点按重试。`h5.unused-audio` 见[离线音频转换](convert.md#离线音频与原仓库音轨转换)。旧版 `game.local` 路径或 `canplay` 前跳转异常时，升级 CLI 后重新打包。 |

## 读运行日志排查

CLI 把每次运行都记在 `~/.douyin-interact-bridge-cli/logs/<日期>.log`，一行一件事：`<日期> <时间> <级别> [<进程号>] <类别>: <内容> key=value…`，缩进的行接着上一件事（curl、响应体）。命令的输出说不清原因、怀疑是 CLI 本身的问题、或者要给平台同学排查时，读这个文件：

1. 按命令开始的时间和进程号 `[pid]` 找到那次运行（`start` 到 `end`）。
2. 先看 `error` 行（失败信息、`exit`、`next`、`logid`）和 ERROR、WARN 行，再看它前面的 `request`：第一行有 `status`、`logid`、`biz_code`、`biz_message`，下面是 curl 和响应体。
3. 平台的问题（`biz_code` 不是空、HTTP 5xx）：把 `logid` 和请求地址告诉用户，转给平台同学；不要自己反复重试。
4. CLI 的问题（`panic`、转换报错、和文档说的不一样）：`env` 里有 `version`、`commit`、设了的 `DOUYIN_INTERACT_BRIDGE_*` 环境变量；把那次运行的日志（`log export --json` 的 `zip`）交给用户转给 CLI 维护者。

## 投稿后在抖音里不对

用户在抖音里刷到作品后出的问题你看不到，请用户描述现象或截图。常见的：

| 现象 | 处理 |
|---|---|
| 刷不到互动内容卡、卡片一闪就没了 | 首屏可能未及时画出，启动过程也可能出错。查看启动日志，按[首屏就绪](container.md#首屏就绪)检查首帧出画和点按。 |
| 模拟器正常出画、真机黑屏或加载不出画面 | 记录设备、版本、场景和错误日志，检查启动异常、图形能力及资源加载。H5 适配层提供浏览器 API、`ImageData`、`measureText` 和 WebGL 兼容；内联 WASM、WebGL 同步及着色器编译可结合 `check` 的兼容提示核实。须在目标设备验证，不能凭模拟器结果判断真机性能。 |
| Three.js 工程模拟器正常，真机上模型没贴图（白模）、视角转不动、标签或视频不显示、加载器报错 | 浏览器自带的能力在真机上没有：glb 内嵌贴图要 Blob 地址、`PointerLockControls` 要指针锁定、`CSS2DRenderer` 要 HTML 元素、`VideoTexture` 要视频元素，Draco、Meshopt、KTX2 要 Worker 和 WASM，`OffscreenCanvas`、`createImageBitmap`、`TextEncoder` 只有空类型。模拟器用的是浏览器，这些能力都有，所以复现不了：看 `check --json` 的 `three.*` 错误和提醒，按 [r160 白名单](threejs/threejs-r160.md) 和 [Three.js 适配](threejs/threejs-adapt.md)由编码 agent 改源码、检查 agent 复核 |
| 按钮被点赞评论那一列、底部文字挡住 | 检查安全区快照、坐标转换和重排。缺宿主快照时核对兜底留边（[container.md](container.md)「安全区」） |
| Feed 里拖不动 | Feed 只能点按，这是宿主的规定；拖动的玩法放到详情页 |
| 没有声音（模拟器里有） | 核对音频解锁和加载错误。旧版 CLI 的 Web Audio 或 Audio 适配层可能缺少宿主兼容、误判 `game.local` 音频路径、丢失加载前播放位置或未关闭 iOS `obeyMuteSwitch`，`.ogg` 在 iOS 亦无法解码；升级 CLI 重新打包并转为 44.1 kHz MP3 后在目标环境验证。 |
| 背景音有电流声、滋滋声或沙沙底噪（模拟器里正常） | 核对 `common.runtime-audio` 命中的振荡器、噪声和实时滤波。按[离线音频转换](convert.md#离线音频与原仓库音轨转换)生成 44.1 kHz MP3，接回原触发点，再用同一真机确认声音。素材播放仍有杂音时，检查 `common.ogg-audio`、循环接缝和音量变化。 |
| 加载慢、掉帧、发热、内存增长或触摸响应慢 | 按[性能数据](performance-data.md)记录作品版本、设备、场景、操作和可用观测；区分模拟器和真机。数据不足时说明缺失项，不预设原因或固定改法。 |
| 真机画面残影或触摸区域异常 | 记录实际画面、输入和设备条件；核对容器安全区和坐标，基于复现结果判断原因。 |
| 真机矢量路径或图片显示异常 | 检查适配层版本和加载错误；H5 适配层提供 `Path2D`、`roundRect` 和图片加载状态兼容，仍须在目标环境验证。 |

## SDK 的报错

见 [sdk.md](sdk.md)「调用约定」：可选接口先判断有没有；回调式接口失败时 `fail` 收到 `errMsg`。SDK 出错不应该让互动内容崩溃或卡住。
