# 互动剧游制作与剧本交付

按[主入口](../../SKILL.md#入口选择)确定交付目标，再按下方规程确认素材方式。分流本身不生成素材、不调用模型。

## 先确认边界

首次回复说明「工具包不附 API Key。本地制作、已有视频剪辑和剧本撰写无需另配 Key。如需外部模型生成素材，请自行在服务商工具中配置凭据并承担相应费用，无需把密钥发给我。」
默认 local。需要外部素材时用 external，说明要发送的内容、用途、数量、可能费用和授权范围，询问「你想用现有素材、先做本地版本，还是自己生成后导入？」用户明确允许本次使用其已配置的本机工具时用 configured。只检查所选服务的可用状态，不收集凭据。使用创作者已授权的宿主工具完成约定素材并导入本地；未配置、模型不可用或报价超出范围时先提供可玩的本地版本。自行生成后导入用 confirmed，仅交付提示词和素材清单，等待用户导入。未确认或拒绝时继续可独立完成的本地工作，不上传、不计费、不代调。凭据不得出现在对话、命令、日志、项目、游戏包或测试报告。已确认的选择无需重复询问，范围变化须再确认。

## 三种起点

- scratch：必须调用 [Flash 主模块](../flash/SKILL.md)，以其详细阶段和两道确认替代下方步骤 1–4。维护 PRODUCTION.md、SCRIPT.md、UI.md 和 MEDIA.md，依次确认剧本与代表体验。明确互动剧情但没有素材时，先提一个具体冲突、玩家目标和有后果的选择。无模型时可先交付文字与 Canvas 原型，媒体不足不得标为完整 Flash。需要长篇或影像再按[生产入口](../drama/route.md)选择前置阶段。
- video：先确认可用范围，核对真实视频可读性、时长、音轨、字幕与剪辑点。按[已有视频](../drama/skills/drama-video-to-game/SKILL.md)制作。缺文件先索取或定位，不虚构镜头。复用原片，分支缺画面时经确认采用文字反馈。禁止擅自外传。
- script：只写互动剧本时优先于输入类型。按[互动稿](../drama/optional/episode-script-to-game/SKILL.md)撰写角色、场景、对白、选项、状态与结局，附故事图、路径表和素材缺口。无需多结局时允许有实际后果的汇流。逐条验证路径可达和重试点，交付剧本即停止。禁止初始化工程、索要广告位、生成视频和打包。

## 游戏交付

仅 scratch 和 video 执行下列步骤。每步交付后等待创作者确认，已明确确认的内容直接复用。沿用主入口平台约束及[交接协议](../drama/references/handoff.md)，以首章和完整剧情路径代替前两关与 15 关要求，禁止循环调用旧模板。

1. 确认目标、输入和素材方式，检查已有工程和 aigc-context.json，不覆盖源项目。
2. 确认剧情图、可见后果、玩法胜败与重试、素材预算、广告与免费路径。
3. 确认封面、字幕安全区、选择面板及视频衔接。新工程用 `node scripts/scaffold-init.mjs --name <NAME> --dir <GAME_DIR> --drama <scratch|video>`。Flash 新建写入 production_pipeline=agw-video-adaptation-flash，视频改编写入 interactive-drama-production。续作保留 game_type、game_type_label、production_pipeline、dramaInput，已有工程经确认后补齐相同标记。资料和授权记录放包外。
4. 只交付首章本地试玩，验证入口、播放暂停、选项、失败重试和回看。无视频时跳过播放项。禁止提前交付 ZIP。
5. 试玩确认后补齐约定章节、结局和存档，复验全部路径、字幕与三档视口。按真实内容更新清单，关卡栏记录章节与结局。
6. 从 DevKit 根目录执行 `python3 references/drama/release/yoola-release/scripts/build_verified.py --devkit . --dir <GAME_DIR> --out <NEW_ZIP>`（Python 3.9+）。预检失败或已有同名包即停止。交付警告与验收清单，真机和手动上传单列。视频探测及本地剪辑需要 ffprobe、ffmpeg。
