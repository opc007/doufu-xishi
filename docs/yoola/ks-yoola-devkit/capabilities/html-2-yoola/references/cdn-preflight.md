# CDN 映射与自动合图

默认工作流只需要用户提供 HTML 路径。Codex 在导出前按实际冷入口收集 `homeAssets` 和各视口的 `engineSettings.startupImages`，在生成候选后读工程根目录的 `cdn-preflight.json`。该文件与 `cdn-policy.json`、`atlas-proof.json` 属于构建数据，留在 package 外。

## 读懂报告

- `before` 和 `after` 对比压缩索引前后的资源数量、映射字节和预计余量。按内置 SDK 0.0.20 的白名单、分包、媒体目录及扩展名计量，保留首屏资源，剔除平台素材。预览脚本按内联后的大小计入。分包入口、重叠目录、`parallelPreloadSubpackages` 的名称须与声明一致。
- `mainBytes` 是本地可测主包字节数。`estimate` 按每个 CDN 资源的 UTF-8 路径、JSON 标点和假设的平均 URL 长度估算映射写入空对象后的大小。默认每条 120 字节，同时列出 80 至 200 字节的场景。服务端 URL 长度、处理方式和其他附加开销可能不同，网页预览的映射可为空。
- 默认 CDN 资源超过 2000 个或预计主包/总包超预算，触发自动合图。2000 是本地预警值，超出只提醒。预计超预算会停止出包，保留诊断，先尝试精简路径、去重或拆分。仅在有依据时根据项目调整模型。可在导出清单中设置 `"cdnPolicy": {"urlBytes": 120, "maxCdnFiles": 2000, "autoAtlas": true}`。修改选项后重新生成候选。关闭自动合图仍执行预估和校验。
- 自动合图只处理本 Skill 导出的、支持区域解码的引擎中已登记的静态 8 位 PNG/WebP，按目录分批。跳过主页资源、预加载清单、切片、原图集页、分包、动画图和需旋转的图片。自定义加载器直接读物理文件的项目应先改用公共图片接口，或关闭自动合图。显式 `textureAtlases` 独立于自动模式。
- 自动页边长至多 1536 像素，逐区验证解码后每个 RGBA 字节。原始素材保留在项目来源目录，候选使用压缩 JSON 坐标表。看 `packedTextures`、`addedPages` 和 `rgbaVerified`。合图可能增大上传 ZIP 和解码峰值，仍需核验体积、真实冷启动、音效、连续触摸、动效及 10% 截图门禁。

## 旧工程与单独检查

```sh
node scripts/cdn-budget.mjs --zip "/path/game.zip" --out "/path/budget.json"
node scripts/cdn-budget.mjs --project "/path/export" --url-bytes 160
node scripts/prepare-upload.mjs --project "/path/export" --out "/path/new-export"
```

前两条只读，支持 `--url-bytes` 与 `--max-cdn-files`，超预算或配置错误退出码为 1。ZIP 检查使用目录和 game.json，完整性检查另做。第三条只接受带导出元数据的 Skill 工程，生成独立新工程。只有 ZIP 时可先诊断，保留原包并从源项目重新导出。勿直接合并未知引擎的图片。

## 正式交付

1. 确认 `after.passed`，用最终候选重放相同路径。更改合图或资源后重新验收。
2. `audit-package` 会重算预算。`complete-conversion` 核对画面证据与交付引擎指纹，冻结资源布局，再调用打包脚本。遇到旧项目预计超限时先用 `prepare-upload`，将路径指向新候选并重跑验收。
3. 单独调用 `build-upload` 可自动优化临时副本用于诊断。若报告 `requiresReacceptance` 为 true，需重新生成并验收候选。打包后读取实际 ZIP 条目，核对主包、分包和 CDN 计数与字节数。报告保存在 `<上传包>.preflight.json`。平台 DEBUG 和真机状态分别记录，本地估算不能代替平台校验。

## 端内缓存与启动恢复

[快手文件系统](https://ks-game-docs.kuaishou.com/minigame/guide/basic-function/filesystem.html)将本地用户文件限制为 200 MB。出现 `directory reach max writable size` 时先核对完整错误、目标文件和实际 CDN 响应。用户目录配额、主包预算、CDN 清单字节数分别检查。不要用上传 ZIP 大小推断手机上已占用的空间，保留存档和业务文件。

### 转换及续做

- 新导出默认使用 `assets/yoola-host.js` 和 `kwai-audio-voices.js`。只对平台映射表中的图片、背景音乐和音效走会话下载。命中可读缓存时复用，缺失时通过官方 KwaiNetwork 调用[临时文件下载](https://ks-game-docs.kuaishou.com/minigame/api/base/network/download/ks.downloadFile.html)，不指定 `filePath`。仅接受 HTTP 200 和有效的 `tempFilePath`，不跨启动保存临时路径。每次会话最多并发 6 个下载，同一资源键共享请求。保留包内资源、浏览器相对路径及锁定 SDK。
- 读取 `cdn-preflight.json` 的 `after.mediaHost` 和最终 `.preflight.json` 的 `archive.mediaHost`。只读命令 `cdn-budget.mjs` 把结果放在 `mediaHost`。它比较宿主、音效、触摸模块的文件指纹。下表说明如何处理。

| status | 处理 |
|---|---|
| `session-template` | 与当前模板一致。检查项目自定义代码是否绕开公共加载入口。 |
| `legacy-persistent` | 识别出 0.7.0 标准模板。含 CDN 图片或声音时提示 `PERSISTENT_MEDIA_CACHE`。用上文的 `prepare-upload` 在新目录升级，检查 `mediaUpgrade.changed` 和 `mediaUpgrade.files`，回放原操作路径，重新验收。 |
| `custom` 或 `unknown` | 内容有定制或缺少标准宿主。只读检查，保留原代码。复现实际下载路径后再决定是否移植。 |

- `build-upload` 不替换已验收的宿主。旧 ZIP 无导出元数据时保留原件，从源工程续做。启动图、图集、切片都应经过宿主。视频、手动文件写入、动态生成 PNG、项目自定义下载和存档配额另测，按项目需求适配。不要在失败时清空用户目录。
- 图片解码失败时从临时文件重新下载一次。启动关键图仍失败或 15 秒超时，保留一个可点按的重试入口。控件重试前不进入游戏，成功后解绑，再交给游戏输入。运行中加载失败保留已有交互。音频加载失败或取消后释放对应声道。可查看 `__yoolaHost.assetStats` 的临时下载、命中、重试及启动等待计数。

### 验证实际项目

1. 检查已导出的真实 `game.js`，记录构建指纹。模拟器中注入非空平台映射，禁止将映射文件直接从包内打开，令带目标路径的下载失败并返回上述目录错误，让临时下载成功。保留原存档，检查冷启动、首个输入、主玩法、退出重开和声音。核对新增媒体未写用户目录，临时路径没有进入存档。
2. 正常缓存命中和损坏图片分别测。模拟断网、HTTP 异常、缺失临时路径及挂起，检查用户可重试、取消无效、重试不触发游戏点击、触摸只绑定一次。检查后台期间未播放迟到的音效。对定制加载器另追踪实际资源路径。
3. 同路径截图继续用项目原门禁。浏览器、模拟 SDK 和快手真机的结果分列。真机保留旧缓存，分别测首次打开、完全退出再打开、背景恢复和核心操作。临时文件可能随会话结束被回收，记录冷启动时间与下载量。未取得真机结果时明确说明。
