---
name: agw-video-adaptation-flash
description: 新建互动剧游默认生产入口。执行 Flash 完整角色分工、剧本和代表体验确认、媒体与工程检查。
workflow:
  depends_on:
    - docs/scaffold.md
---

# AGW 剧游 Flash

剧游是以人物驱动、角色扮演、剧情选择和关系变化为核心体验的 9:16 互动剧情游戏。玩家通过对话、观察、选择和情境化交互推动故事；UI、媒体与角色演出共同承担叙事表达。

本 Skill 用一个入口、七个短生命周期 Subagent、四份 Markdown 和四个检查与处理脚本完成本地可试玩交付。输入成熟度只决定内部 Subagent 的执行范围，不改变顶层 Skill 路由。

## 路径与交付物

- `<SKILL_DIR>`：本文件所在目录。
- `<WORKFLOW_ROOT>`：`<SKILL_DIR>` 向上两级。
- `<RUN_DIR>`：用户指定的项目目录；未指定时在用户工作区新建独立项目目录。
- `<GAME_OUTPUT_DIR>`：小游戏工程目录；统一为 `<RUN_DIR>/package`，复用 DevKit 脚手架 产物。

```text
<RUN_DIR>/
├── PRODUCTION.md
├── SCRIPT.md
├── UI.md
├── MEDIA.md
├── input/
└── package/
    ├── res/
    └── gameplay/
```

实现前必须完整读取 `<RUN_DIR>/docs/scaffold.md`。不得新建 `<RUN_DIR>/game/`；根适配文件和 `<GAME_OUTPUT_DIR>/kwaiOpenApi/` 只读，业务代码只能写入 `<GAME_OUTPUT_DIR>/gameplay/`。
不得新增面向用户的 JSON/YAML 状态、schema、manifest、profile 或报告。底层异步 Tool 可把任务 ID 写入 `<RUN_DIR>/.cache/`；不得把缓存读入上下文或当成交付物。

## 对外制作前置

先读 [主入口](../../SKILL.md) 的核心约束和 [素材方式](../flows/drama-flow.md)。不提供、不询问、不保存密钥。默认 local。configured 仅使用用户已明确授权的宿主能力，不能把外部工具视为随包提供。缺失时交付提示词并等待素材；允许先测试交互，缺媒体不得标为完整 Flash 验收通过。每个远端任务保留可恢复的非敏感任务编号。
从 DevKit 根目录执行 `node scripts/scaffold-init.mjs --name <作品名> --dir <RUN_DIR> --drama scratch`。续作读取已有上下文，禁止覆盖工程。先读 docs/game-privacy.md 和 docs/scaffold.md。缺失时分别从 references/flash/references/game-privacy.md 和 references/flash/references/scaffold.md 补齐。两份文件都是制作约束。
本模块按原 Flash 两道确认门执行。每个角色的职责、读写权限和交接顺序照常生效。宿主不支持子代理时顺序执行各角色规程，单独记录审查证据。脚本使用 Python 3.9+、Pillow、ffmpeg、ffprobe。路径均以 DevKit 根目录为基准。阶段 5 后返回 [公共验收](../flows/drama-flow.md#游戏交付) 第 5、6 步，禁止跳过创作者确认和平台预检。

## 动态入口

先加载 `agents/intake-producer.md`，只把用户输入、现有文件清单和 `PRODUCTION.md` 交给它。判断：

```text
剧本：缺失 / 草稿 / 完整
UI：缺失 / 草稿 / 完整
媒体：缺失 / 部分 / 完整
游戏：缺失 / 已有工程
```

已有内容先短检查再复用，只补缺口。UI 或游戏实现前必须确认 `<GAME_OUTPUT_DIR>` 含 scaffold 关键文件且 `docs/scaffold.md` 存在；否则停止并返回 DevKit 脚手架。接入完成后按 `PRODUCTION.md` 中第一个未勾选阶段继续。

## Markdown 约定

### PRODUCTION.md

只记录目标、输入、成熟度、执行路线、审核和最近一个未解决问题，控制在约 150 行内：

```md
# 剧游制作单

## 项目

名称：晋升危机
目标：9:16 人物驱动互动剧游

## 当前成熟度

- 剧本：草稿
- UI：缺失
- 媒体：部分
- 游戏：缺失

## 执行路线

- [x] 输入确认
- [ ] 剧本整理
- [ ] 视觉提案
- [ ] 代表体验
- [ ] 媒体批量制作
- [ ] 游戏构建
- [ ] 本地试玩

当前阶段：剧本整理
最近问题：无
```

### SCRIPT.md

固定使用“入口、节点、类型、内容、选择、状态变化、跳转”字段。节点 ID 只用小写字母、数字和连字符；结局不写跳转；选择必须造成后续可见差异。

### UI.md

UI.md 是 UI Proposer 与 UI Designer 的共享权威契约，分为两层：

- **基础 UI**：设计域、安全区、L3 拟物材质、字体、色彩、对话、字幕、选择、章节、暂停、加载、错误、结局、重玩、组件状态及反馈。
- **剧情专属 UI**：关键节点的情绪目标、玩家身份、角色表演区、信息显隐、选择形式、关系变化表达、节点转场、道具交互、结局仪式和媒体构图要求。

只记录当前项目真正使用的规则，不复述完整剧本。关键组件至少包含底材、阴影、高光、描边和纹理/装饰五层；L3 拟物必须服从角色与世界观材质，不统一套用同一种风格。

`references/ui-guideline.md` 是快手小游戏 Canvas + ES5 的实现与验收基线。它不替代 UI.md：UI.md 决定当前项目用什么，reference 规定采用后怎样在 scaffold 运行时做到可演示、可触屏、无遮挡和状态完整。

### MEDIA.md

默认策略为 `hybrid`。先记录角色身份并坚持 Master 不可覆盖，再登记版本化 `approved Anchor` 与身份约束；随后为全部节点同时选择视觉形式 `static-image | animated-image | video | ui` 和音频层 `BGM | ambient | foley | native-video-audio`。普通对话优先动态图片，人物登场、关键动作、关系转折与高潮优先视频，不得自由退化成全图片。

动态图片必须是 720×1280、4 秒、至少 24 帧的循环 WebP，并保留 PNG fallback；只做身份安全的镜头/环境微动。视频必须先审首帧，动作落点或节点衔接需要时再审尾帧，生成后检查 `0% / 25% / 50% / 75% / 100%` 采样帧。代表段落固定覆盖“动态人物对话 → 玩家选择 → 视频化人物反应”及连续音频。

```md
## 素材：opening-video

类型：视频
用途：opening 节点
首帧：package/res/Image/opening-start.png
尾帧要求：是
尾帧：package/res/Image/opening-end.png
文件：package/res/Video/opening.mp4
采样帧检查：待检查
音频策略：native-video-audio + BGM duck
状态：待制作
```

音频条目还要填写 `人声检测：通过/不适用`；拟音同时填写 `来源`。视觉条目的音频策略允许明确写 `无`，但不得留空。

只有 `状态：完成` 的条目进入技术检查；不要记录 API 响应、轮询日志或调试过程。

## 执行阶段

### 1. 剧本

加载 `agents/script-director.md`，只传用户原始输入、`PRODUCTION.md` 和已有 `SCRIPT.md`。补到可制作状态后运行：

```bash
python3 <SKILL_DIR>/scripts/validate_script.py <RUN_DIR>/SCRIPT.md
```

校验通过后展示核心体验、人物关系、节点数、选择和结局，请求剧本确认。确认前不进入视觉与付费媒体阶段。

### 2. 视觉提案

加载 `agents/ui-proposer.md`，只传 `PRODUCTION.md`、`SCRIPT.md`、已有 `UI.md`、已有 `MEDIA.md` 和现有文件名。它在 `UI.md` 中建立基础 UI、识别需要剧情专属 UI 的关键节点、选定一个代表节点，并给 UI 与媒体写可验证的同一份视觉命题。

UI Proposer 不实现界面或生成素材。提案完成后进入内部视觉循环，不单独请求用户确认。

### 3. 代表体验循环

先由 Media Director 完成“媒体策略与 Anchor”，再让 UI Designer 实现代表界面；这样构图、安全区和拟物容器从一开始就面对真实角色，而不是后置替换占位图。

```text
UI Proposer
    ↓
Media Director（媒体策略与 Anchor）
    ↓
UI Designer ↔ Media Director（代表素材）
    ↓
代表节点集成到 <GAME_OUTPUT_DIR>/gameplay/
    ↓
UI Critic 复用真实截图、DOM 几何，必要时单次抽样
    ↓
UI Proposer 接收独立诊断并分派
    ├─ UI 问题 → UI Designer 局部修正
    ├─ 媒体问题 → Media Director 局部修正
    └─ 适配问题 → 两者按同一修改单修正
```

1. 加载 `agents/media-director.md`；它读取共享 `capabilities/media-production/` 并自行选择所需 recipe，再检查参考图、保护 Master、批准版本化 approved Anchor 并完成全节点 hybrid 与音频分配；不逐角色增加用户审核门。
2. 加载 `agents/ui-designer.md`；让它完整读取 `references/ui-guideline.md` 与 `docs/scaffold.md`，按 `UI.md` 和 approved Anchor 在 `<GAME_OUTPUT_DIR>/gameplay/` 中实现真实文案、完整组件状态与代表界面，禁止另建 Web 外壳。
3. 再由 Media Director 制作包含动态图片、关键帧视频与连续音频的代表段落，遵守角色表演区、字幕安全区、镜头连续性和 UI 叠加要求，并放入同一预览。
4. 加载 `agents/ui-critic.md`，先让它复用 Designer/Media Director 留下的标准/窄屏截图、状态截图和 DOM 几何独立诊断。证据足够则默认不打开游戏；不足时整轮最多启动一次真实浏览器，只抽样首屏、一个字幕/选项压力状态、一个关键表演/选择节点和一个结局，不得从头到尾试玩或遍历所有节点；不得让它修改文件。
5. 再加载 `agents/ui-proposer.md`，把 Critic 最多 3–5 个高价值问题按 UI / 媒体 / 适配分类写回 `UI.md` 并分派。不要输出长清单，也不要为了凑数硬找问题。
6. 默认迭代预算：2 轮。第一轮通过可提前结束；两轮后仍未通过则把最高优先级问题写入 `PRODUCTION.md`，未经用户同意不得开始第三轮。通过“读得清、点得到、不遮戏、像一个作品”四条原则后，请求一次“代表剧游体验确认”。

### 4. 媒体批量制作

代表剧游体验确认后，Media Director 才批量制作剩余媒体。只调用 `宿主生图工具`、`宿主视频工具`、`宿主音频工具`、`tools/inspect_audio/wav.py`、`已授权的宿主语音工具`、`tools/process_image/` 和 `tools/process_video/`。

完成后运行：

```bash
python3 <SKILL_DIR>/scripts/check_media.py <RUN_DIR>/MEDIA.md --run-dir <RUN_DIR>
python3 <SKILL_DIR>/scripts/compress_videos.py <RUN_DIR>/MEDIA.md --run-dir <RUN_DIR> \
  --report <RUN_DIR>/.cache/video-compression-report.json
python3 <SKILL_DIR>/scripts/check_media.py <RUN_DIR>/MEDIA.md --run-dir <RUN_DIR>
```

压缩只处理超过 8 MB 或码率超过 2 Mbps 的已完成 MP4；小视频原样保留。原件备份到 `<RUN_DIR>/.cache/video-originals/`，报告写入 `<RUN_DIR>/.cache/video-compression-report.json`。压缩或复检失败时停止，不进入游戏构建；成功后仍沿用 DevKit 自测 已有的首屏保留、后续分包和 CDN 流程。

参考图先运行 `inspect_reference.py`，低清工作副本用 `deterministic_upscale.py`；视频审核帧用 `extract_review_frames.py`，再以 `inspect_identity_continuity.py` 辅助人工对照 approved Anchor。连续性工具只提示漂移，不自动批准角色身份。

### 5. 游戏

加载 `agents/game-builder.md`，传四份 Markdown、`docs/scaffold.md`、`<GAME_OUTPUT_DIR>/res/` 最终文件清单和现有 scaffold 工程。实现对话/视频播放、选择跳转、状态条件、关系变化、结局、静音和重玩。

```bash
python3 <SKILL_DIR>/scripts/verify_game.py <GAME_OUTPUT_DIR>
```

再启动本地服务，在真实浏览器走通至少一条主路径，抽查其他结局、控制台、资源请求、窄屏、触控区、字幕可读性、素材裁切和关键表演遮挡。

## 审核与恢复

只设置两个用户审核门：

```text
剧本确认 → 代表剧游体验确认
```

- 代表体验必须同时包含 approved Anchor、动态人物对话、真实字幕与选择、视频化人物反应、一次关系或情绪反馈、一个剧情专属交互和连续音频。
- 已完成且文件存在的阶段默认不重跑。
- `SCRIPT.md` 变化时只使受影响的 UI、媒体和游戏任务失效。
- 基础 UI 变化使相关界面与集成截图失效；剧情专属 UI 变化只使对应节点失效。
- 单个媒体失败只恢复该素材；异步任务复用 `.cache/` 中的远端任务 ID。
- 失败只在 `PRODUCTION.md` 保留最近一个未解决问题，成功后替换为一句结论。

## 完成条件

- 剧本：人物目标与关系清楚；唯一入口；至少一个可达结局；无悬空跳转、孤立节点、无出口循环或伪选择。
- UI：基础 UI 完整；关键节点有剧情专属 UI；L3 拟物成立；真实文案和所有状态可用；无遮挡、截断或越界。
- 媒体：主要角色拥有 approved Anchor；全节点视觉与音频层已分配；动态图片含合格 WebP 与 PNG fallback；视频关键帧和全时段采样通过；连续音频成立；完成条目路径有效且技术检查通过。
- 游戏：无阻塞控制台错误；主路径走通；其他结局抽查；关系/情绪反馈与剧情专属交互实际可感知。

## 禁止膨胀

- 不新增 production profile、story graph、UI schema 或媒体 manifest。
- UI Proposer 只提案与分派，不代替 UI Critic 自我验收，也不实现 UI、不生成素材、不修改剧情后果。
- UI Critic 只在真实运行画面中诊断，不直接修改 UI、媒体、代码或流程文档。
- 不让 UI Designer 或 Media Director 越界重写剧本。
- 不把终端日志复制进 Markdown，不为完整输入重新生成全套内容。
- 不把组织脚本扩展成素材引擎；新增媒体能力必须进入 `tools/`。
