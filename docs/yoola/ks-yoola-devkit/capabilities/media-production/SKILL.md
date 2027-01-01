---
name: media-production
description: Internal reusable media-production capability for game Media Directors that need reviewed images, videos, speech, lip sync, or final compositions.
---

# Shared Media Production Capability

本 capability 只供游戏 Skill 的 Media Director 内部加载。Media Director 理解剧情、角色、商品、UI 安全区和交付目标，并显式选择一条或多条 `recipes/*.md`；本 capability 不包含 Router，不推断题材，也不修改剧本。

## 读取方式

1. 完整读取 `references/artifact-contract.md`。
2. 只读取当前任务实际选择的 recipe，不加载未选择的 recipe。
3. 按 recipe 顺序调用随包 `tools/` 原子能力。
4. 把产物和审核结论交还调用方；调用方维护项目状态。

Recipe 接收绝对路径。图片、视频、音频与审核证据写入调用方指定目录；异步视频和 lip-sync 任务把恢复文件写入 `<RUN_DIR>/.cache/media-jobs/`。

## 边界

- Recipe 规定多工具顺序、前置条件、审核门、输出和局部恢复。
- Media Director 负责创作判断、身份判断、语义审核和项目状态登记。
- `tools/` 负责明确的原子操作、Provider 适配、任务 checkpoint 和确定性处理。
- Recipe 不读取或更新 `MEDIA.md`、故事图、审批文件或其他工作流状态。
- 未通过上游审核门时，不得进入后续付费生成。
- 不静默切换 Provider，不把缓存当成交付物。

## 可选 Recipe

- `recipes/reference-to-video.md`
- `recipes/character-node-video.md`
- `recipes/product-multishot-video.md`
- `recipes/digital-human-lipsync.md`
- `recipes/multishot-final-compose.md`
