## 调试与日志

当创作者提出想看运行日志、排查问题或反馈某个操作异常时：

- 告知创作者可以自己在 `package/gameplay/` 相关位置手动添加日志，也可以直接让 AI 代为补充；添加时使用标准 `console` API，在初始化、关卡切换、关键交互、异常处加带模块前缀的日志（如 `console.log('[Level] 进入关卡', levelId)`、`console.error('[Game] 操作失败', error)`），不要在每帧渲染或频繁循环中大量打印，不要输出 token、登录凭证等敏感信息。
- 告知其在 Yoola 平台上传游戏包体扫码预览或快手小游戏开发者工具发起真机预览时勾选 vConsole 选项后扫码预览，即可在手机上开启调试面板查看运行日志。
- 引导其重新执行出问题的操作，把 vConsole 面板中对应的日志或截图发回，用于定位原因。
- 面板入口位置以真机实际显示为准；vConsole 仅在开发预览中开启，审核版本和正式发布版本不会开启。若反馈看不到面板，先确认发起预览时是否勾选了 vConsole、客户端版本是否支持，不要直接判断是 `console.log` 写错了。

## 版本兼容与迁移

- `scaffold-init.mjs` 检测到 `<GAME_DIR>/package/` 已存在时会拒绝执行。基于外部包新建 Yoola 工程时，应选不含 `package/` 和待保留 `aigc-context.json` 的独立目标目录，再迁移确认可复用的内容；不得覆盖来源包。
- 旧项目继续在当前 Skill 下开发玩法代码，`package/project.config.json` 的 `aigc_skill_version` 保留项目初始化时写入的版本号。
- Skill 通过 `template-manifest-history.json` 的 `fileHashAllowlist` 维护模板文件可接受的 SHA-256 列表；本地校验按文件 hash 是否命中允许列表判断，未命中或清单缺失时，该文件不做豁免，转为全量静态扫描。`aigc_skill_version` 保留为项目初始化版本信息，不用于选择 hash 清单。
- `aigc-context.json` 的 schema 后续新增字段时，只按版本说明补齐新增字段，不覆盖已有 `gameName`、`features`、`subpackages`、`currentStep` 和项目自定义内容。
