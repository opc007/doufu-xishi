# 性能规则与数据

移动 H5 生成预算按 MiB 核算。Feed 常驻图像、画布和纹理目标 <32，超过 64 阻断。点击后详情目标 <64。详情返回残留目标 ≤16，超过 32 阻断。循环增长目标 ≤4，超过 8 阻断。进入详情还要点击有效选择，单独检查最高驻留，禁止同时预热多个房间。首屏不解码长音乐，短音效的 Float32 PCM 按时长 × 声道 × 采样率 × 4 计，生成目标 ≤8 MiB。后者是设计目标。

## 规则

- `check` 和 `pack` 实现的包体、配置和兼容性校验见[最终产物规则](checklist.md#最终产物)。校验失败与性能采样结果是不同信息。
- 在同步初始化时取得 Ready 回调，首屏画好且点按可用后调用；以[容器规范](container.md#首屏就绪)为准。
- 禁止每帧同尺寸重复写 `canvas.width` / `canvas.height`（`perf.canvas-same-size-reset`；在 Krypton 下会触发 `CanvasRenderingContext2DSkity::Reset` 与 `CanvasRenderBuffer build` 重建）；清空画布请改用 `ctx.clearRect()` 或 `ctx.reset()`（`h5-adapter` 已内置同尺寸去重与离屏单边 4096 封顶）。
- 高内存 3D/2D 作品须监听 `dy.onMemoryWarning(fn)`（退出场景时用同一个函数 `dy.offMemoryWarning(fn)` 取消）及 `visibilitychange` / `dy.onLifecycleChange`（`perf.raf-without-visibility-pause`），在切走缓存或低内存告警时暂停音频/定时器并释放非全局纹理与烘焙缓存（`h5-adapter` 已默认内置隐藏态 `rAF` 暂停、后台低内存自动回收非 `global` 缓存，并与业务通过 `dy` 共用同一内存告警通道）。
- **自定义 GLSL 着色器严禁对数组使用动态下标**（含 `for` 循环里的 `arr[i]`、`arr[i+1]` 与计算下标 `arr[idx]`；在 iOS AppleMetalGLRenderer 真机会触发 GPU `BIF0 page fault` `SIGABRT` 闪退）：GLSL 中所有数组读取一律使用编译期常量下标（小数组写成每支常量下标的 `if` 选择器，大数组改分批或 `DataTexture` 查表），并清零 `ios.dynamic-uniform-index`，详见 [Three.js 排雷案例 BC-18](threejs/threejs-badcases.md#bc-18)。
- 非必需场景勿开启 `preserveDrawingBuffer: true`（`perf.webgl-preserve-drawing-buffer`）；`URL.revokeObjectURL` 须在 `img.onload` / `img.onerror` 回调后释放（`perf.blob-revoke-immediate`，`h5-adapter` 亦已增加在途临时文件引用计数防竞态）。
- 禁止将 `ctx.getTransform()` 返回的 `DOMMatrix` 直接传给单参 `ctx.setTransform(matrix)`、`pattern.setTransform(matrix)` 或 `Path2D.addPath(path, matrix)`（`perf.canvas-settransform-matrix`；在 iOS Krypton 宿主会因远程 `DOMMatrix` getter 重入 `__cb.syncCall()` 覆盖命令缓冲头导致 `SIGABRT` 闪退）；请改用六参 `ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f)` 或先拷贝为普通 `{ a, b, c, d, e, f }` 对象（`h5-adapter` 已内置 `getTransform` 快照、六参降级与 `createPattern` 源对象强引用保活，同时防止 `CanvasPatternSkity` 裸指针 UAF `SIGSEGV`）。
- 静态资源内存预算静态提示（均为非阻断提醒，见[最终产物清单](checklist.md#2-check-的规则号)）：
  - `perf.decoded-image-rgba-budget`：包内图片（含 GLB 内嵌纹理）未压缩 RGBA8 像素总量 `> 40 MB` 时提醒按需加载、降分辨率与图集紧凑化。
  - `perf.large-font-asset`：单个 `.ttf` / `.otf` / `.woff2` 字体文件 `> 1 MB` 时提醒按文案做子集化裁剪，避免全量 CJK 字库长期占用常驻内存。
  - `perf.decode-audio-data-budget`：业务脚本调用 `decodeAudioData()` 且包内音频总量 `> 1 MB` 时提醒 Float32 PCM 解码约 10 倍内存膨胀风险，建议长 BGM/旁白改用流式 `new Audio()` / `dy.createInnerAudioContext()`。
  - `perf.large-video-asset`：包内 `.mp4` / `.webm` / `.mov` 总量 `> 10 MB` 时提醒降分辨率码率、分包按需加载并在离屏/后台及时 `pause()` 或 `destroy()`。
- 当前仓库未定义经确认的真机出画、呈现帧率或触摸反馈性能验收阈值。用户或平台提供目标时，记录其来源、测量口径和适用条件；没有目标时报告数据，不自行编造达标结论。

## 五阶段游戏内存管理规范

1. **加载资源阶段**：按场景/关卡按需加载，避免首屏一次性预载详情页或全部关卡资产；控制静态图解码 RGBA8 总量在 `40 MB` 内、单张贴图单边 `≤ 2048px`；中文字体按文案子集化至 `< 1 MB`；长 BGM/旁白走流式 `Audio` / `InnerAudioContext`，避免将大音频送入 `decodeAudioData` 膨胀为未压缩 Float32 PCM。
2. **游戏运行阶段**：复用画布、贴图、对象池与音频实例，避免在帧循环中重复 `new Audio()`、创建离屏画布或分配临时纹理；不再使用的临时音频应置空 `src = ''` 或调用 `destroy()` 立即释放底层解码器；避免在 2D 渲染中设置过大的 `shadowBlur` 半径（iOS 适配层已对原生 `shadowBlur` 极端值封顶至 `24px` 以抑制模糊临时缓冲暴涨）。
3. **切到后台 / Feed 滑走阶段**：监听 `visibilitychange` 与 `dy.onLifecycleChange`（`visible === false`），暂停渲染循环、定时器与音视频解码，释放当前不可见的临时缓存（`h5-adapter` 与 `dy` SDK 已默认内置隐藏态立即取消待执行原生 `rAF`、暂停活跃音视频、回收闲置音频上下文、挂起 Web Audio 并清空滤波缓存、释放已落盘 Blob 字节副本以及状态中性的 `gl.flush()`）。
4. **内存告警阶段（`onMemoryWarning`）**：通过 `dy.onMemoryWarning(fn)` 订阅系统低内存回调，在场景卸载或退出时传入同一个函数调用 `dy.offMemoryWarning(fn)` 取消（返回值为 `void`，不要用返回值取消或省略参数）。优先清理非活跃关卡纹理、音效/滤波缓存与对象池冗余条目；前台告警时仅清理不可见或可重建资源以避免当前画面/HUD 变黑，后台缓存态可更积极回收非全局资源。
5. **切关与 GPU 显存回收阶段**：仅释放 JS 对象引用无法自动释放原生 GPU 与媒体句柄——原生 WebGL 须显式调用 `gl.deleteTexture` / `gl.deleteBuffer` / `gl.deleteFramebuffer` / `gl.deleteRenderbuffer` / `gl.deleteProgram`；Three.js 须遍历调用 `geometry.dispose()` / `material.dispose()` / `texture.dispose()` / `renderTarget.dispose()`（可直接调用 `dy.disposeHierarchy`），并同步断开数组、Map、闭包与事件监听中的强引用；在切关/离场释放引用完成后，可按需调用一次 `dy.triggerGC()`。

## iOS 与 Android 内存与主动 GC 边界

- **iOS**：互动内容运行在宿主单进程内，直接受系统 Jetsam 内存上限约束。真机实测表明 `triggerGC` 仅在业务先断开引用后约 250ms 内加速 JS 堆回收，无法压低瞬时分配峰值，且频繁调用可能造成卡顿；`h5-adapter` 自动策略已在低内存告警（`onMemoryWarning`）或切后台实际驱逐对象引用后，按 5 秒冷却、90ms 延迟按需触发 `host.triggerGC()`。业务代码仅可在切关/离场并断开引用后按需调用一次 `dy.triggerGC()`，严禁逐帧、定时或在 `onMemoryWarning` 回调里重复调用主动 GC。
- **Android**：互动内容运行在独立 `:minigame` 进程中，宿主 `triggerGC` 行为可能为空实现或与 iOS 存在差异；内存控制仍主要依赖及时释放对象引用、显式销毁 GPU/媒体原生句柄以及运行时自动回收。
- **共同原则**：双端均未证实单纯调用主动 GC 可降低内存峰值或直接消除 OOM；`dy.triggerGC()` 只是向引擎发出同步回收请求，具体时机由引擎决定且可能引发短时卡顿。降低 OOM 风险的根本措施仍是压缩解码资源体量、按需加载、切后台暂停解码以及显式释放 WebGL/Three.js 与媒体原生资源。
- **跨 JS/原生堆回收原则（对标 Blink Oilpan / V8 CppGC）**：JS 引擎默认看不到 C++ 侧纹理、离屏画布与音视频解码器的真实体量；适配层与 SDK 采用弱引用集合（`WeakRef` + `WeakMap`）替代强引用根、仅在播放中临时保活（ActivePin）、通过 `FinalizationRegistry` 自动清理失活原生音频解码器、按外部原生字节增量记账并在事件循环安全边界执行增量清扫，绝不在热渲染帧内阻塞回收。

## 加载：先出画，再加载

观众刷到时，要先下载主包、再等首帧。以下做法新建和转换都适用：

1. **主包只放首屏要用的内容。** 首屏用不到的图片、音频、模型和关卡数据放进 `detail/assets/`。主包压缩后超过 2 MB 时，`check` 报 `perf.main-package-size` 并列出最大的文件。
2. **首帧不等图片、字体、存档和音频。** 第一帧先画底色、主体轮廓和可点按的按钮，画完就调用 `ready()`；图片到了再重画一次。首帧等图片时，`check` 报 `container.feed-blocked-by-image`。
3. **Feed 调用 `ready()` 后立即[预取关键 CDN 资源](dy-interactive.md#首屏与后续资源)。** 不等存档、字体或分包。空闲时预取详情分包，非关键素材按需加载。
4. **图片加载失败时保留画面。** 可选图片用底色或简单图形替代，必需图片提示重试。
5. **图片按实际显示尺寸导出。** 全屏背景不超过 1080×1920，小图标不用大图缩小显示。

Canvas 2D 用模板的 `assets.get()` 读取随包图，未就绪时返回 `null`，就绪后自动重画。

```js
const bg = assets.get('assets/bg.jpg')
if (bg) ctx.drawImage(bg, 0, 0, w, h)
else { ctx.fillStyle = '#f3d9b1'; ctx.fillRect(0, 0, w, h) }
```

## 内存：离开就释放

观众会反复进出详情。详情资源不释放，占用会一直留到退出，手机内存不够时抖音会关掉互动内容。

1. **谁创建谁释放。** 场景私有资源在 `mount` 里创建，在 `unmount` 里释放。跨场景预取的图片由共享加载器管理，切页时保留下一场景要用的图片和请求。
2. **Canvas 2D 用模板的 `asset-scope.js`。** `mount` 里 `assets = app.createAssets()`，图片用 `assets.get(src)`，离屏画布用 `assets.canvas(w, h)`，音频和监听器用 `assets.track(对象, 释放函数)`；`unmount` 里只调用一次 `assets.dispose()`。
3. **Three.js 离开详情时释放整个详情场景。** 释放几何体、材质和贴图后调用 `dy.disposePlatform({ sceneOnly: true })`；关卡进度存在共享状态里，再次进入时按进度重建。只执行 `scene.remove()` 不会释放显存。
4. **换关卡、换皮肤时释放上一套。** 新建玩法只挂载当前房间。`asset-scope.js` 在图片加载成功后尝试回落到 64 MiB，最近 5 秒的图片会保留。离场后异步回调先检查场景是否还有效，避免继续创建或登记资源。
5. **每帧不新建画布、图片、渐变和音频。** 初始化时创建，之后复用。
6. **主画布与离屏缓存层总像素均不超过 240 万。** 模板和适配层已按此限制平板、折叠屏和高 DPR 设备的清晰度。
7. **开局不要预烘全量变体副本。** 不要在 Feed 启动时一次性加载全部精灵/背景，也不要为每张图提前创建白闪、暗色等多份离屏画布副本；按当前关卡按需加载，或用有限大小的 LRU 缓存。
8. **音频上下文必须池化复用并按需销毁。** 禁止在点击、碰撞回调里无限 `new Audio()` 或 `createInnerAudioContext()`；同类音效复用固定小池（移动原生适配层活跃池上限 10、空闲自动回收并透明重建），不再使用的实例显式调用 `destroy()` / `dispose()`。
9. **切后台和离场时暂停循环并清空残留引用。** 不要让隐藏的 Feed/详情继续空跑 60 FPS；`requestIdleCallback` 里的重任务必须尊重 `deadline.timeRemaining()` 并在超预算时主动让出主线程。

CLI `check` 对加载与内存提供以下八条量化检查与分级硬门禁（超过阻断阈值直接拒绝打包/上传）：

- `perf.main-package-size`：主包压缩后 > 2 MB 提醒；> 4 MB 且主包图/音/视素材 > 2 MB 直接阻断。
- `container.feed-blocked-by-image`：图片未返回时，3 秒内没有调用 `ready()`，直接阻断。
- `container.feed-memory-high`：Feed 首屏常驻图片/离屏画布/贴图 > 32 MB 提醒，> 64 MB 阻断。
- `container.detail-resources-retained`：从详情切回 Feed 后，仍有详情资源未释放：> 16 MB 提醒，> 32 MB 阻断。
- `container.memory-leak-growth`：两次进出详情往返或停在详情持续运行期间，常驻内存仍继续增长：> 4 MB 提醒，> 8 MB 阻断。
- `container.audio-context-leak`：宿主音频上下文存活/峰值 > 24 或累计创建 ≥ 40 提醒；峰值 > 32 或累计创建 ≥ 64 阻断。
- `container.per-frame-gradient-churn`：稳态每帧新建 Canvas 渐变均值 ≥ 3/帧提醒，≥ 6/帧阻断（覆盖任意辅助函数间接调用；静态渐变预绘进 `layer-cache.js`，光晕/特效改用预烘焙离屏贴图或半透明圆叠加）。
- `container.per-frame-readback`：稳态每帧调用 `getImageData` 均值 ≥ 1/帧提醒，≥ 3/帧阻断。

`check --json` 的 `container.resources.retention` 给出 `feed_bytes`、`detail_early_bytes`、`detail_bytes`、`detail_stay_growth_bytes`、`returned_bytes`、`retained_bytes`、`cycle2_bytes`、`growth_bytes`、`audio_created`、`audio_live`、`detail_gradients_per_frame`、`detail_readbacks_per_frame`、`main_canvas_pixels` 等字段，数值按宽 × 高 × 4 字节估算，用于前后量化对比，不是真机进程内存。

以上八条规则的阻断项必须修复至 `errors == 0`，提醒项也应先修复并重跑 `check`；确实需要保留提醒时，向用户说明原因。

## 数据

CLI 的 `check --json`、`pack --json`、`preview --json` 和 `perf` 命令提供包体、运行日志与可用设备采样；字段、时钟、适用范围和缺失项见[性能数据](performance-data.md)。模拟器和真机是不同来源，Ready 回调不是屏幕实际出画，rAF 回调间隔不是屏幕呈现帧率，进程 PSS 不是作品独占内存。

H5 大图、ORM 和模型的优化流程见[离线素材优化](asset-optimization.md)。先用 `check --json` 的 `asset_budget` 找到素材，再根据视觉需求改工程副本，对比实际包体和纹理估算。

按可获取的数据独立判断是否需要优化，保留作品功能、视觉和容器约束。比较前后结果时说明设备、版本、场景、操作和采集条件；样本不足、条件不一致或指标未接入时明确说明，不能把包体变小或模拟器结果当作真机性能改善。


## A4 分引擎离屏画布设计规范（硬门禁）

- **Canvas 2D 中重度玩法（硬上限 ≤ 4 块固定复用槽，轻度玩法 0–1 块）**：
  1. **静态背景层（1 块，`layer-cache.js`）**：合并所有静态底图/多段渐变，仅切关或尺寸变化时重绘 1 次；
  2. **动态复用图集层（1 块，`≤ 2048px`）**：合并预烘小精灵/特效/发光体/按钮状态，按源矩形裁剪绘制；
  3. **临时特效隔离层（按需 1 块）**：复用做 `source-atop` 压暗或 `destination-in` 遮罩合成；
  4. **视频中转层（按需 1 块）**：仅当使用 `OffscreenVideo` 时创建；
  - HUD/文字/摇杆直接画在主屏，绝不按对象或帧循环新建离屏画布，离场统一 `width = height = 0`。

- **Three.js / WebGL 玩法（硬上限 ≤ 2 块固定复用槽）**：
  1. **HUD 离屏层（1 块）**：合并静态/低频文字、按钮、状态栏，采用 `lastHudKey` 脏检查 + `≥ 80ms` 节流；摇杆/血条等高频交互改用 3D 叠层网格（Mesh）；
  2. **静态程序化贴图图集/中转层（按需 1 块）**：同一块 `scratchCanvas` 顺序绘制后转 `THREE.DataTexture`（或直接用离线 PNG），禁止为每个建筑/物体单独新建离屏画布；
  3. **WebGL 渲染一致性**：保留默认帧缓冲清除行为，截图在渲染当帧读取。自定义 `onBeforeCompile` 着色器兼容 Three.js r160+（使用 `vMapUv` / `texture2D(map, vMapUv)`，避免未声明的 `texelColor`/`vUv`）。

- **主包静态图片解码红线（`v1.3.2`）**：
  - 主包静态 RGBA8 超过 64 MiB 阻断。长边超过 2048px 会提醒，超过 5 张或有任一张超过 4096px 则阻断。
  - 超限时优先直接运行内置脚本 `bash <skill>/scripts/optimize-images.sh` 离线压缩分辨率/转为 JPG 或 PNG、合并小图集、去除冗余大图，以及通过 `asset-scope.js` / `img.src = ''` 在切关/离场时显式释放解码内存。

- **高频反模式红线（严禁踩坑）**：
  1. **严禁将 2D HUD 合回 WebGL 主画布**：为压缩离屏画布数量时，绝不可在已绑定 `webgl`/`webgl2` 的主画布上调用 `getContext('2d')`（真机与 `cli check` 均会直接报 `container.canvas-context-mix` 并返回 `null` 导致首帧崩溃）；Three.js 合法配额包含 **1 块独立 2D HUD 离屏画布**。
  2. **严禁手写残缺 `vdom.js` 覆盖内置虚拟 DOM**：`h5-adapter` 已内置 `document.createDocumentFragment()` 及 `append / prepend / remove / replaceChildren`，无需再自行造简化版 `vdom.js`（容易漏写 `append` 导致启动 `TypeError`）；UI 仍优先直接绘制在 Canvas 2D。
