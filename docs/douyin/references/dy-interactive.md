# dy 分包与本地验证

## 三级分包

首次摸底必须输出三行清单，逐级写明包名、压缩大小、主要资源、加载时机和失败后的行为。读取移动端 `check --json` 的 `package.loading_stages`。空阶段标“无”，尚未产生产物的标“待测”，打包后回填实测值。L0 记录实际首包大小，Godot 另列校验值。自定义包按实际加载时机核对。

| 阶段 | 随包内容 | 加载时机 |
| --- | --- | --- |
| L0 首屏主包和启动分包 | 首帧画面、最小交互、子集字体 | 画面可操作后立即上报 Ready |
| L1 `feedEnhancements` 声明的增强包及共享包 | 点击音效、波纹或粒子等可选效果 | Ready 后异步加载，失败不影响点按和计分 |
| L2 `detail` 和关卡分包 | 完整玩法、后续关卡、背景音乐、长视频 | 空闲预取，进入详情时接续进度。详情直达只加载必需内容 |

移动端 H5 首包超限时按需拆分音频，已有分包和声明的 CDN 素材保留原位。若首次交互依赖音频，可在 `slim` 中设置 `"autoDeferAudio": false`。在 `openplay.json` 中用 `"assetPackages": {"feed-ext":["assets/fx/**"],"detail":["music/*.mp3","levels/**"]}` 指定纯资源分包，不需要写空脚本。显式规则优先。用 `Image`、`Audio`、`fetch`、`FontFace` 访问包内原路径时自动加载分包。直接调用宿主接口前需确认文件已下载且路径正确。原生引擎按自己的导出规则拆包。

## 选择构建入口

- 普通 H5 互动内容用 `douyin-interact-bridge-cli check <源码目录>` 在 `.douyin-interact-bridge-cli/build/` 生成互动内容产物。启用详情分包时，在 `openplay.json` 声明动态导入的 `detailEntry`，详情专属素材放在 `detail/assets/`。Canvas 模板已配置。验收时检查包内文件和 `game.json`。
- H5 详情内还可以按需加载并列分包。在 `openplay.json` 保留 `detailEntry`，在 `subPackages` 里声明 `{"name":"later","entry":"scenes/later.js"}`。分包名对应产物根目录，包内素材放 `later/assets/`，从详情用 `import('./later.js')` 触发加载。Feed 启动素材优先留在主包目录，额外分包的素材在对应分包加载完成后读取。详情首屏可操作后再预取，玩家进入后续区域时再挂载，捕获加载失败后允许重试。每个分包入口用字面量动态导入，首屏用到的依赖留主包，只有分包使用的共享模块由前置分包提供。
- 已有原生互动内容工程可以在源码中声明 `game.json` 的 `subPackages`，将详情专属代码与资源放入 `detail/`。CLI 对原生互动内容保留现有包路径，注入 `dy` 并屏蔽互动内容模块的 `tt`。需要分包加载等宿主能力时，核对入口是否已提供对应能力。
- 自定义分包产物通过 CLI 入口安装一次 SDK。画布、字体、触摸、音频和首屏就绪使用 `dy`。云存档用 `dy.loadArchive()`、`dy.saveArchive()`，首次成功读档后再启用保存，单份最多 25KB。切后台、回前台和切页用 `dy.onLifecycleChange`；分包加载、同步本地存储和窗口信息可由启动层按需转接。使用详情分包时检查首屏依赖和详情入口的实际归属。

## 首屏与后续资源

**首次接入 CDN** 前先跑 `check --platform mobile --json`。仅当完整 ZIP 超过整包上限（默认 50 MiB）、达到拆包门槛且 CLI 在 `fix` 或 `next` 明确建议使用 CDN（确认当前账号已开通）时，才向用户推荐；权限未确认时联网登录复查，保留原配置，不主动接入。

- **改造前确认**：首次接入 CDN 前，说明改动范围、预期收益和联网等待风险，征得用户同意；需要首次转换确认时放在固定话术前一并确认（已明确授权或原样重打不另问）。确认接入时问：「建议首屏资源随包，后续素材从 CDN 按需加载，减少首次下载量。弱网下可能需要等待。是否继续？」（与首次转换一并确认时省略末尾问句）。

首屏画面、按钮和首次交互素材优先随包，Ready 不等 CDN。Feed 可交互后立即预取首次可玩所需的 CDN 素材，不等增强包和详情包。仅声明 `remoteAssets` 不会自动预取。

当前内容可交互后，按场景、关卡、剧情或操作进度，只预取下一步确定要用的素材。分支未定时只预取共用资源，选定后再加载分支专属素材。切换后保留共享资源，释放不用的图片和纹理。控制并发和解码内存，切后台暂停新的预加载。

| 场景 | 加载策略 |
| --- | --- |
| 普通游戏 | 优先加载关键图片和短音频。 |
| 重型 3D | 优先加载关键贴图与首屏必需几何。Feed 首屏初始化只执行首帧必需计算（重型碰撞、寻路结构等延后到详情页或就绪后分帧构建）；初始化耗时较长时先呈现基础画面或加载态，避免长时间黑屏。 |
| **互动影游** | 保留原片，先展示包内封面，首帧出画后再切换。只预取已确定的下一段，避免同时解码多个片段。 |

- **模板** Canvas 2D 和 Three.js 在 `level-image.js` 的 `levelImages` 中按关卡分组，留空不预取。每组只列 `detail/assets/` 下的关键图，首图作背景。默认只预取首图，进入详情时补齐其余关键图。
- **分支** 只配置初始组。详情可交互后用 `prefetchNextImages(shared)` 预取共用图。选定后调用 `enterImageGroup(selected)`，再用 `loadBackground()` 刷新背景。目标组需包含仍要用的共用图。
- **图片** 详情用 `loadLevelImages()` 接续整组请求，普通图用到时再调 `loadLevelImage(path)`。Three.js 外置贴图用预取时的同一 `detail/assets/` 路径。
- **分包顺序** `dy.resolveAssetPath()` 只解析路径。分包素材未拆到 CDN 时，预取或设置 `src` 前也要等所属分包加载完成。Feed 开场音乐优先放主包。
- **图片预取** 模板并发上限为两张，本组关键图加载结束且画面可操作后再预取下一组。返回 Feed 只保留本组图片。
- **音视频** 由游戏按进度控制，及时停止并销毁不用的播放器。
- **切换** 在原加载器按路径复用进行中的请求和已加载的对象。预取失败时按需重试。等待时保留画面或封面，提示加载进度，失败可点按重试。
- **配置**在 `openplay.json` 的 `remoteAssets` 中声明 `detail/assets/` 下的文件或目录，目录以 `/` 结尾。仅图片、音频和视频可拆，模型、BIN、字体和配置随包。CLI 生成清单，上传完整 ZIP 后由服务端[拆包](checklist.md#最终产物)。
- **加载**用 `dy.createImage()`、`dy.createInnerAudioContext()`、`dy.createVideo()` 或 `dy.createOffscreenVideo()`。先绑回调，再将 `dy.resolveAssetPath(path)` 赋给 `src`。图片在 `onload` 后绘制，音视频在 `onCanplay` 后播放，离屏视频在赋 `src` 或 `onCanplay` 后调用 `play()` 启动解码并在 `onCandraw` 后绘制；大视频使用 H.264 faststart MP4 支持渐进式边下边播，建议监听 `video.onWaiting()` 展示轻量缓冲提示，收到推进的 `onTimeUpdate` 后隐藏。SDK 负责获取凭证和换域，游戏不拼地址、不用 `request` 或 `downloadFile`，不配 `preloadAssets`。

## 首帧和详情时序

1. 同步调用 `dy.deferFeedReady()` 取得回调。Feed 首屏画好、点按可用时调用。模板并行加载首组远程图片和增强包，空闲时预取详情分包。详情冷启动直接加载分包，详情画好且可操作后再上报首屏。
2. 用 `dy.onLifecycleChange(fn)` 回调里的 `scene` 处理 Feed 和详情。当前场景为详情且分包资源已加载时挂载玩法。退出时用 `dy.offLifecycleChange(fn)` 取消。详情入口按[主入口规则](container.md#32-按钮与主入口)执行，Feed 竖屏可自绘，Feed 横屏须常驻平台主按钮。见[容器事件](container.md#容器事件)。
3. 同时触发的加载请求复用同一个分包加载任务。加载失败可重试，重复的就绪通知只挂载一次。切换时复用画布和进度，清理上一场景的输入状态。如果需求包含返回 Feed，另测回切和进度保留。

### 预加载与懒加载

- 首屏只等待出画和首次操作所需的资源。就绪后根据操作或剧情进度，空闲时只**预加载**下一步最可能用到的分包。
- 首屏必需资源与后续资源应隔离分包，避免首屏被大体积非首屏分包拖慢。H5 默认评估首屏图片和模型分包；遇到 `perf.startup-packages` 时按 `package.startup_requests` 和 `fix` 调整分包后再上传（首屏实际加载量上限及是否阻断上传以服务端下发配置为准），并真机复测冷启和首次进详情。
- Feed BGM 预取默认仅提示，按需在 `openplay.json` 设 `slim.optimizeStartup=true`，重打后核对 `prefetched_packages`。
- 发现 `package.startup_requests.blocking_images` 时，核对首屏依赖，后续贴图在首屏就绪后分批加载。真机冷启时提前切换，验证等待时保留原画面、失败后可重试。
- 大模型先绘制完整主体和必要贴图，内饰、远景等按需加载。对比主体和细节出画时间，补齐细节时保持可操作。标题和占位图不算出画。
- 其他场景的大图、模型、音视频采用**懒加载**，进入场景或选定分支时再加载。限制并发下载，错开图片解码和模型解析，优先保证当前交互。
- 加载慢时保留当前画面和操作，资源就绪后再切换。可选增强失败时跳过，必需资源允许重试，避免黑屏和白模。

## 自动拆包

- **移动端 H5** 首包超过服务端限额（默认 4 MiB）才自动拆包。先拆音频和非首屏模型及专用资源，再按需将完整视频、其余模型、大图和异步脚本移入分包。仍超限则阻止上传。
- **路径动态拼接时**，先核对首屏实际请求。后续模型仍在主包时，用 `assetPackages` 指定模型和专用资源，首屏共用贴图留在主包。复测首屏和首次进场，确认贴图完整。
- **通用原生工程** 首包超限时只拆 SDK 加载的图片和音视频。
- **视频** 保留原片，不压缩。需走 CDN 时，在 `remoteAssets` 中声明原片，由 SDK 按需点播。旧分片项目建议用原片重新打包。

自动分包放在 `packages/` 下，按素材或模块命名，仍用原路径访问。H5 在 `openplay.json` 中用 `assetPackages` 指定资源归属。代码包按 `subPackages[].name` 加载，`root` 可用多级路径，只声明叶子目录。Feed 就绪后按需加载 `feedEnhancements` 列出的各包，`[]` 表示无增强，省略时兼容 `feed-ext`。

[超限](checklist.md#最终产物)时，按 `check` 或 `pack` 的 `errors[].fix`、`warnings[].fix` 或 `next` 处理。远程素材默认不限单文件大小，文件数和包体上限以 CLI 当前配置为准。

- **首包**查 `package.startup.largest_files`，移出非首屏资源。
- **单个分包**查 `package.subpackages[].largest_files`，按加载时机拆分。单文件超限时优先调整素材。
- **轻包**先精简随包文件。CLI 建议移出素材时，先核对 CDN 剩余额度。
- **CDN 总量**查 `package.remote_assets_total_bytes`，按原文件大小核对 `remoteAssets`，优先排查重复素材和误选目录。
- **未拆整包**超限时先去重、精简素材，仅调整分包不能减小整包。满足[推荐条件](#首屏与后续资源)时才建议 CDN。
- **完整上传 ZIP** 在拆包前校验。查 `package.duplicate_resources` 去重，清理前核对动态引用。旧 ZIP 无报告时解压副本排查。
- **随包素材**可做[体积优化](asset-optimization.md)。降低画质或音质前先征得同意。
- **拆包后超限**：仅在原包的整包、首包和各分包均复检通过时，提示「拆包后超限，原包仍符合要求，建议保留随包方案。」
- **上传时 CDN 不可用**：只给可行方案，不提泳道、开关或白名单，不建议等待开通。若调整普通分包即可解决且需确认，只问「可以按加载时机调整普通分包，复检通过后继续上传吗？」

在工程外运行 `douyin-interact-bridge-cli pack <工程副本或旧包.zip> --platform mobile --out new.zip --json`，再用 `douyin-interact-bridge-cli check new.zip --platform mobile --json` 复检。没有首包和分包超限告警后按规则 4 验收。仍超限时遵守规则 5 的重试上限，说明已试方案、剩余大文件和下一步。

## 本地验收和交付

- 核对 `dy-asset-manifest.json`。用真实轻包分别测立即点击和停留后点击，记录 Feed 首帧可交互、点进详情到可玩的耗时。区分资源加载和场景初始化，实际操作确认生效。
- 核对预取流量和[图片解码内存估算](performance.md#内存离开就释放)，检查重复下载、划走后继续发请求、回前台黑屏。弱网下验证加载提示和失败重试。
- 连续切换内容，确认只预取确定的下一步、共享资源未重复加载、旧资源已释放。分支选定前只下载共用素材。
- 检查最终目录的 `game.json`、`subPackages`、详情文件以及主包是否含详情专属代码。分包目录应有实际入口，详情玩法在宿主就绪后挂载。
- 按[规则 4](../SKILL.md#4-每写完一版就校验跑模拟器)取得产物，再运行 [Feed 和详情冷启动无头自检](preview-selftest.md)。仓库内的本地 Web 模拟器用 `npm ci` 安装依赖，再执行 `npm run build -w douyin-interact-bridge-simulator`。默认构建目录为 `simulator/web/dist/`，CLI 本地站点监听 `127.0.0.1:8784`。
- 对已内置自定义启动层的最终产物，无头自检直接使用产物目录或 ZIP。
- 按[首屏就绪验收](container.md#首屏就绪验收)核对自检报告，用无头操作用例确认画布切到详情、接续进度并能操作。模拟测试还应覆盖资源先到、事件先到、重复事件和失败重试。用户明确要求看效果时按[可见预览](preview-selftest.md#可见预览)复用标签页。
- 在抖音 IDE 导入含 `game.js`、`game.json` 和 `project.config.json` 的整包根目录。用户明确要求打开 IDE 时，可用 `douyinide open-project-window -c Codex --path "<产物绝对目录>" --type microgame` 打开。普通的抖音开发者工具可能缺少互动内容宿主事件，分别记录 IDE 编译与 Feed 显示、Web 宿主切页和真机结果。真机使用有权限的实际 AppID。
