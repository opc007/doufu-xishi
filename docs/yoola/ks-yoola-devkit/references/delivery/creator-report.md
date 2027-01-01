# 创作者信息与上传清单 v2

## 目的

看清「这是什么、怎么玩、怎么做出来、谁还没验收」，既供创作者阅读，也供后续按字段统计。不要再用一个模型名称或一句话玩法代替制作信息。上报指随作品包交付元数据；没有新增远端收集服务或自动发送动作。

## 游戏摘要 / Game Summary

独立自然段建议 100–300 字，最低 80 个非空字符是信息密度检查，不是事实正确性证明。至少说清：作品类型 → 核心机制 → 玩家操作 → 目标 → 成功/失败条件 → 递进方式 → 实际存在的奖励。

下面只演示写法，不能抄入其他作品；这些内容只适用于确实实现了对应机制的方块玩法：

> 这是一款经典方块消除益智游戏，玩家操控不同形状的下落方块，通过左右移动和旋转调整摆放位置，横向填满整行后即可消除并累计分数。随着得分增加，方块下落速度逐步加快，需要提前规划落点，避免方块堆叠至屏幕顶端。本作采用持续挑战模式，不设独立关卡，以刷新本机最高分为目标；没有道具、金币或通关奖励。

用户提供的方块描述可以作为语气和完整程度参考，但只有项目真实实现了关卡、道具、解锁与奖励时才能写这些内容。经营、剧情、互动工具等按实际机制组织；不是所有作品都有胜负，无胜负时明确说明体验目标和结束方式。

## 同源数据

来源是 `aigc-context.json.creatorReport`，结构模板为 `config/creator-report.template.json`。由 `yoola.mjs report` 同时生成：

- ZIP 根目录 `creator-checklist.txt`：完整摘要、短表、AI 工具、点位、四层验收与差异。
- ZIP 根目录 `creator-metadata.json`：schemaVersion=2，可机器解析；只输出白名单业务字段，不打包全部项目上下文。

原有 creationMode、gameplaySummary、gameName、levelCount 可作为旧工程初始迁移依据，不能把旧一句话默认为完整摘要。旧上下文的自定义字段保留，不能整体替换。

## 必需信息与填写口径

| 分组 | 字段与要求 |
| --- | --- |
| 基本信息 | name、version、tagline、summary、genre、orientation、levelCount；无关卡填 0，progression 说明持续/自由模式 |
| 玩法机制 | coreMechanics、controls、objective、winCondition、loseCondition、progression、rewards；无奖励明确写无，不虚构 |
| 制作方式 | production.method：from-scratch / port / remix / unknown；methodNote 说明历史不明的原因；保留 originalCreationMode |
| 迁移来源 | source.name、format、origin、rights、changes；记录原平台/项目/取得方式、真实格式、改造范围；不填个人绝对路径、私有凭据或签名下载地址 |
| AI 主工具与模型 | ai.tool、ai.model。模型未核实可留空，显示未确认。明确未使用时填未使用 AI，模型留空。 |

| 素材 | assets.sources 与 rights：自制、授权、开源、AI 辅助等实际来源；待核实具体说明 |
| 广告点 | ads.count 与 placements 数量一致，逐点 location、trigger、reward、skippable；未接入填 0，status 明确说明 |
| 平台能力 | share、shortcut、storage、network：实际接入范围/未接入；H5 模拟不写成真实广告 |
| 验收 | acceptance.local / platform / device / creator 各自 status、evidence；pending / passed / failed / not-applicable |
| 依据与差异 | evidence 至少一个 field/source；用包内代码位置、测试报告或创作者明确确认作依据。knownLimitations 列已知差异与待办 |



Agent 先从项目整理事实，然后将缺失的工具、来源、权属等汇成一次短问询。明确回复「没使用 AI」才记录 未使用 AI；沉默不是没用。本轮信息未知会阻断正式打包，草稿不会阻断创作。

## 生成与更新

1. 旧工程首次执行 `report --dir "<工程>" --init`；新模板/HTML 导出会自动创建草稿。
2. 编辑 creatorReport 的真实字段；重要结论与实现/创作者说明核对，禁止为了满足字数填充不真实机制。
3. 试玩用默认 draft，待填项和未测项清晰披露；上传前执行 `report --stage upload`。
4. 运行 `report --stage upload --check` 只读核对。内容、源包指纹或清单不一致时重生成后再打包。
5. 严格校验和打包都要求两份清单齐全、一致。新 ZIP 返回哈希；打开 ZIP 比较根目录两份清单与本次工程。

人工制作或新增外部引擎包也适用上述清单；不能用 engine 参数绕过。旧工程缺最初制作记录可注明真实原因继续，但完整玩法和本轮制作工具须补齐。

## 交付怎么说

先给试玩或 ZIP，随后直接展示「游戏摘要 / Game Summary」与生成的完整短表。制作工具、制作方式、广告点、四层验收不省略；回复与包内同一份数据，不能回复说待验收而 ZIP 写已通过。

迁移首次和交付都提示需要本人试玩。没有创作者明确反馈时 creator=pending；本地自动测试不能把它改成 passed。没有真机则 device=pending；有失败则说明待修复，不能因可压缩出 ZIP 就称最终完成。

自动检查只证明字段结构、字数、清单一致性及指纹。玩法和 AI 使用是否真实仍须核对证据；不以占位数据让门禁变绿。
