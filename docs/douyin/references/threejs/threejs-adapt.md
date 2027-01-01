# Three.js 适配（固定 r160）

> 本文件是 [Three.js 转换子 Skill](SKILL.md) 的详细实施规范，在[存量转换流程](../convert.md#转换工程整体策略)的转换工程环节按需加载。

## 规定

- **用了 Three.js 就必须用 r160（three@0.160.1）**。新做的从 Three.js 模板开始（`template --engine threejs`，已带 r160）；转换存量工程先把 Three.js 换成 r160，再做容器改写。r160 是主流大模型预训练和后训练都覆盖的版本，互动内容列表里用到的导出和扩展模块它都有。
- **文件放在工程里，不允许链接引用**。从参考工程 [`assets/threejs-r160-selftest/vendor/three`](../../assets/threejs-r160-selftest/) 复制 `build/three.module.js` 和用到的扩展（缺的扩展从 npm 包 `three@0.160.1` 的同路径取），importmap、`import` 指向工程里的本地路径。用全局 `THREE` 的经典脚本，放 `three@0.160.1` 的 `build/three.min.js`（r160 是最后一个带 UMD 构建的版本）。npm/Vite 工程把依赖改成 `three@0.160.1`。运行时不能联网。
- **API 只能从 [r160 白名单](threejs-r160.md) 里挑**。「原样可用」的直接用；「要改写」「不支持」「不生效」「效果降级」的按改法改，做法见 [threejs-recipes.md](threejs-recipes.md)（含[烘焙](threejs-recipes.md#baking)与[节流](threejs-recipes.md#throttling)规范）。白名单里没有的扩展模块不能用，见[白名单之外](#白名单之外)。
- **照参考工程写**。[`assets/threejs-r160-selftest`](../../assets/threejs-r160-selftest/) 是一个完整的互动内容：52 组用例在 iPhone 真机（抖音）上全部通过。`recipes.js` 是常见改写参考，`cases.js` 是每组 API 跑通的用法，`index.html` 是只引用本地文件的 importmap。
- **单点排障查 Badcase 库**。遇到真机黑屏、切页贴图消失、存档读取失效、HUD 裁切、点击双触发、摇杆掉帧等单点问题，直接对照 [threejs-badcases.md](threejs-badcases.md) 逐条排查和避坑；2D HUD 与背景层的视觉保真要求同步遵循 [视觉保真规范](../canvas2d/canvas2d-visual.md)。

用这个 skill 不需要连真机：白名单的结论已经在真机上验证过。模拟器用的是浏览器，比真机多了 Worker、OffscreenCanvas、`createImageBitmap`、完整 HTML DOM 等能力，模拟器能跑不等于真机能跑，以白名单和 `container-probe` 结果为准。

## 逐个文件核对（必做）

`check` 能查出版本、链接、导出和扩展模块在不在，但方法、属性、构造参数是不是 r160 的写法（比如 `batched.addInstance()`、`scene.environmentIntensity`、`new CapsuleGeometry(r, height)` 按 r160 的 `length` 理解）只能逐行看。所以用了 Three.js，就必须逐个文件核对：

1. 跑 `check --json`，`three.files` 列出每个用到 Three.js 的文件和它用到的导出、扩展模块（`uses`）。这就是要核对的文件清单，一个都不能少；`check` 认不出、但你读代码时发现在用 Three.js 对象的文件（比如只接收别处传来的 `mesh`、`renderer` 参数）也要加进来。
2. 打开每个文件，逐处看 Three.js 调用：`new` 的类和构造参数、调用的方法、读写的属性、静态方法、常量、`import` 的扩展模块。每一处在 [r160 API 索引](threejs-r160-api.md) 里找到（类的成员沿 `extends` 往上找）；找不到的，r160 里没有，按[换成 r160](#换成-r160) 改。
3. 再对照 [r160 白名单](threejs-r160.md)：「原样可用」之外的按改法改，白名单之外的扩展模块不能用。
4. 逐文件记录在 `<harness-dir>/progress.md` 中，每个文件一行，同时列出本文件落实的烘焙与节流改造：

```
文件｜用到的 Three.js（类、方法、属性、扩展）｜r160 有没有｜白名单状态｜改了什么（含烘焙与节流）
src/world.js｜Scene.environment、MeshStandardMaterial.envMapIntensity、BatchedMesh.addGeometry/setMatrixAt｜都有｜原样可用｜environmentIntensity 改成材质的 envMapIntensity；addInstance 去掉；静态背景用 freezeStaticHierarchy 冻结，PMREM 用 bakeEnvMap 一次性烘焙
```

检查 agent 拿 `progress.md` 和 `three.files` 逐项对：缺文件、某个文件只写「没问题」不列调用、列出的调用在 API 索引里找不到、或遗漏必要的烘焙与节流处理，都不通过。

## check 怎么查

工程用了 Three.js 时，`check` 全工程扫 Three.js：`index.html` 的 importmap 和脚本，所有 `.js`、`.mjs`、`.cjs`、`.jsx`、`.ts`、`.tsx`、`.vue`、`.svelte` 源码（`node_modules` 除外）。工程里的 Three.js 文件和内联进页面的 Three.js 当库本身，只读版本不扫写法。

| 规则 | 级别 | 含义 |
|---|---|---|
| `three.version` | 错误 | 版本不是 r160（含读不出版本、预构建包里打的是别的版本） |
| `three.remote` | 错误 | 用链接引用 Three.js（importmap、`<script src>`、`import` 写了网络地址） |
| `three.api` | 错误 | 用到的导出（`import { X } from 'three'`、`THREE.X`）或扩展模块 r160 里没有 |
| `three.migrate` | 错误或提醒 | r160 里没有的写法是错误；r160 已弃用的写法是提醒（见[换成 r160](#换成-r160)） |
| `three.unlisted` | 错误 | 白名单里没有的扩展模块 |
| `three.unsupported` | 错误 | 白名单里真机会失败的 API |
| `three.replace`、`three.inert`、`three.degraded` | 提醒 | 要改写、不生效、效果降级的写法 |
| `three.gltf-extension` | 提醒 | 模型用了真机解不了的 glTF 扩展 |
| `container.runtime-error`、`container.webgl2-misdetected`、`container.network-blocked`、`container.unsupported-api`、`container.wasm-inline` | 错误 | 抖音小游戏容器沙箱探针（对标 iOS 高性能+ / TMG / Krypton）冷启动 Feed 与详情页时捕获的真实运行异常、WebGL2 构造器混淆误判、运行时联网或不支持 API |
| `container.float-fbo-incomplete`、`container.missing-asset`、`container.feed-ready-unfired`、`container.probe-timeout` | 提醒 | 抖音容器探针检出的 RGBA32F FBO 不完整（36054）、运行时缺失包内素材、冷启动未触发 7001 或首帧同步计算超时 |

`check --json` 在转换生成产物后，会自动在抖音小游戏容器沙箱（精简 `GameGlobal`、混淆 Krypton 构造器名、`putImageData` 1 MiB 缓冲上限、iPhone 14 WebGL2 扩展集、禁外链/Worker/OffscreenCanvas/内存 WASM）里冷启动运行 `game.js` 与 `detail` 分包，把运行结果写进 `container` 字段；任何 `container.*` 错误都会直接阻断校验。

`check --json` 的 `three` 报告列出版本（`revision`、`verified` 表示是不是 r160）、版本从哪读到（`source`）、预构建包（`prebuilt`）和用到的每组 API 在白名单里的状态（`apis[]`，带 `fix` 和 `recipe`）。TypeScript 里 `THREE.X` 只当类型用时不算，`new THREE.X`、`THREE.X(`、`THREE.X.` 才算。

`prebuilt` 不为空时，工程是把业务和 Three.js 打在一起的预构建包：要拿到源码换成 r160 重新构建，没有源码就如实告诉用户换不了。

## 换成 r160

先换文件（见[规定](#规定)），再按 `check` 的 `three.api`、`three.migrate` 逐条改。高版本降到 r160：

| 原来的写法 | r160 的写法 |
|---|---|
| `GroundedSkybox`（r161 起） | `objects/GroundProjectedSkybox.js` |
| 渲染目标 `{ count: N }`（多渲染目标，r162 起） | `WebGLMultipleRenderTargets` |
| `scene.backgroundRotation`、`environmentRotation`（r162 起） | 没有：去掉，或自己旋转环境贴图 |
| `TextGeometry` 的 `depth`（r163 起） | `height` |
| `scene.environmentIntensity`（r163 起） | 每个材质的 `envMapIntensity` |
| `copyTextureToTexture(src, dst, srcRegion, dstPosition, level)`（r165 起） | `copyTextureToTexture(position, srcTexture, dstTexture, level)` |
| `BatchedMesh` 的 `addGeometry` + `addInstance`（r166 起） | `addGeometry` 返回的 id 直接 `setMatrixAt`（一个几何体一个实例）；要多实例用 `InstancedMesh` |
| `reverseDepthBuffer`、`reversedDepthBuffer`、`camera.reversedDepth`（r167 起） | 没有：去掉 |
| `DragControls.connect/disconnect`（r168 起） | `activate/deactivate` |
| `PointerLockControls.object`（r168 起） | `getObject()`；指针锁定本来就不支持，改拖动转视角 |
| `TransformControls.getHelper()`（r169 起） | 控件本身就是 Object3D：`scene.add(controls)` |
| `three/webgpu`、`three/tsl`、`WebGPURenderer`、节点材质（r171 起） | 不支持：`WebGLRenderer` 和普通材质、`ShaderMaterial` |
| 从 `three` 导入 `Timer`（r179 起） | `three/addons/misc/Timer.js` |
| `HDRLoader`（r180 起） | `loaders/RGBELoader.js` 的 `RGBELoader` |
| `Object3D.dispose()`（r186 起） | 没有：别调用 |
| `TextureSource`（r186 起） | `Source` |

外观差别：r181 起粗糙 PBR 材质偏亮、r182 起 `PCFShadowMap` 变软、r183 起 RoomEnvironment 和 Sky 外观变了、r187 起 PMREM 换了实现。降到 r160 后按需微调光照强度，阴影要软用 `PCFSoftShadowMap`。

低版本升到 r160：

- r152 起颜色管理：彩色贴图设 `texture.colorSpace = THREE.SRGBColorSpace`（替代 `encoding = sRGBEncoding`），`renderer.outputColorSpace` 默认 sRGB。旧写法 r160 里还能用但会打警告（`three.migrate` 提醒），改成新写法。
- r155 起物理正确光照：点光、聚光的强度单位变了（默认 decay 2），画面会变暗，按需调强度。不要依赖已弃用的 `useLegacyLights`。
- r151 起 `mergeBufferGeometries` 改名 `mergeGeometries`。
- r125 起没有 `Geometry`，只有 `BufferGeometry`。

## 打包层与运行时垫片（DouyinGamePlatform）

打包链与运行时适配层已参考 `three-platformize` 的 `PlatformManager` / `DouyinGamePlatform` 分层架构做共性能力下沉，业务代码不需要在每个互动内容里手写重复垫片：

- **打包层**：开启 Three.js Tree-Shaking 裁剪未用导出，自动注入 WebGL 扩展 `getExtension(...) || null` 安全归一化补丁，`.hdr` 自动改存 `.bin` 并保留原加载路径。
- **运行时垫片（`DouyinGamePlatform`，源码在仓库 `h5-adapter/src/platform/`）**：
  - `Blob`（含 `image/jpg → image/jpeg` 归一化）与 `URL.createObjectURL` / `revokeObjectURL`（临时文件/base64 兜底、内容指纹去重与自动回收），常规图片与 GLB 内嵌 PNG/JPG 贴图可直接加载（大体积或多图模型仍建议外置贴图以减少内存峰值）；
  - 完整 UTF-8 `TextEncoder` / `TextDecoder`；
  - 轻量 XML/SVG `DOMParser`（支持 `documentElement`、`childNodes`、`getAttribute`、`getElementsByTagName`、`style` 代理），标准 `SVGLoader`、`ColladaLoader`、`3MFLoader` 的基础 XML 可直接解析（复杂 SVG 仍建议构建前烘焙成 Shape JSON 省运行时解析耗时）；
  - 触控指针转发对齐字节端边界：`touchend` 空 `changedTouches` 兜底、补发 `pointerout`、`setPointerCapture` / `releasePointerCapture` / `hasPointerCapture`、`getRootNode`，以及高频 `touchmove` / `pointermove` 同帧合并节流（`OrbitControls` 等控制器开箱即用，无需手写触摸转指针补丁）；
  - 内置烘焙与节流工具：`dy.platform.freezeStaticHierarchy`、`bakeEnvMap`、`bakeShadowMap`、`rebakeShadowMap`、`bakeCanvasTexture`、`createDirtyUpdater`、`createThrottledLoop`、`disposeHierarchy` 与切页清理钩子 `dy.disposePlatform({ sceneOnly: true })`。
- **仍不支持、必须源码改写的边界**：运行时联网、Worker、`OffscreenCanvas`、`createImageBitmap`、完整 HTML DOM（`CSS2DRenderer`/`LottieLoader`）、指针锁定、物理键盘、文件下载/导出、`new Worker(blobUrl)`、内存实例化 WASM。

## 真机确认过的容器事实

iPhone 14（抖音），r160 参考工程 52/52：

- 只显示屏幕画布：页面 DOM（HTML 文字、按钮、CSS 叠层）不显示，UI 画在画布上（Canvas 2D 贴图、Sprite、平面网格）。
- 帧回调返回时才提交画面：渲染在 `requestAnimationFrame`、`setAnimationLoop` 回调里同步做完；不要在 Promise、`await` 之后、`setTimeout` 里渲染。首屏就绪也在帧回调里画完第一帧后报（模板的写法）。
- 宿主原生能力边界：常规图片/GLB `Blob` URL、`TextEncoder`/`TextDecoder`、轻量 XML `DOMParser` 与触控指针捕获已由 `DouyinGamePlatform` 垫片补齐；但网络、Worker、`OffscreenCanvas`、`createImageBitmap`、复杂 HTML DOM、指针锁定、物理键盘、文件下载与内存 WASM 仍不支持。Feed 只能点按，详情页可以触摸拖动。
- 平台处理包时会删掉 `.hdr`（还有 `.webp`）：本 CLI 的 `check` 会把 `.hdr` 改成 `.bin` 并保留原路径，自己改成 `.bin` 也行。`.bin`、`.txt`、`.json`、`.gltf`、`.png`、`.jpg`、`.mp3`、`.obj`、`.mtl` 都在。小体积 `.glb` 内嵌贴图可借助垫片加载，大体积或多图模型仍建议外置贴图。
- GPU：WebGL 2，有 `EXT_color_buffer_half_float`，没有 `EXT_color_buffer_float`、`OES_texture_float_linear`：浮点渲染目标改 `HalfFloatType`（`FloatType` / `RGBA32F` FBO 实测返回 `36054 FRAMEBUFFER_INCOMPLETE_ATTACHMENT`），浮点数据贴图用 `NearestFilter`。
- iOS 高性能+（Krypton）宿主边界：宿主把 `WebGL2RenderingContext` 等构造器名混淆为短名（如 `hi`）且不挂在 `GameGlobal`、`GameGlobal.queueMicrotask` 未绑定 `Window`、`putImageData` 单次共享缓冲上限 `< 1 MiB`。CLI 适配层（仓库 `h5-adapter/`，打包成 `browser-env.js` 内联进 `game.js`）已自动做构造器名归一化、256 KiB 分条提交与安全异常上报，并由 `check` 的抖音容器探针（`container-probe`）在每次校验时强验回归。

## 角色

| 角色 | 由谁担任 | 做什么 | 不做什么 |
|---|---|---|---|
| 主 agent | 你 | 跑第 1 步 `check --json --harness-dir <目录>` 生成 `feature_list.json`、拆任务、派编码 agent 和检查 agent、控制最多 2 轮收敛、对用户交付 | 编码 agent 工作期间不改它们负责的文件 |
| 编码 agent | 子 agent，按领域分，可以并行 | 换成 r160、按白名单及烘焙/节流配方改源码、填写 `progress.md`，保留玩法和画面 | 不跑 `pack`、`upload`，不改分给别人的文件，不删玩法 |
| 检查 agent | 子 agent，一个（只读复核） | 跑 `check --json --harness-dir <目录>`（首轮带 `--round 1`，次轮省略自动累加为 2 或显式传 `--round 2`）生成 `check-result.json`、核对 `progress.md` 覆盖率与 `feature_list.json` `all_cleared`、做 Feed 和详情双场景自检与视觉截图对照，交回结构化结论 | 不改任何文件，问题交回主 agent |

子 agent 不一定加载了这个 skill，任务说明里要写全工程路径、`harness-dir` 路径、白名单（`references/threejs/threejs-r160.md`）、做法（`references/threejs/threejs-recipes.md`）、参考工程（`assets/threejs-r160-selftest/`）和预览脚本的**绝对路径**，以及要处理的错误和提醒原文。

## 流程（4 步闭环）

1. **第 1 步：摸排与规划。** 对原版可运行的 Web 目录运行：
   ```bash
   douyin-interact-bridge-cli check <工程> --json --harness-dir <目录>
   ```
   命令会自动落盘 `<目录>/feature_list.json`，锁定 `three.files` 与全部待修条目。若存在 `three.version` 或 `three.remote`，先将 Three.js 统一替换为 r160 本地文件（领域「版本」），完成后再分派其余改写域。
2. **第 2 步：窄域改写与记录。** 按下表 6 大收敛改写域分派编码子 agent（`three.files` 中每个文件只归一个 agent，无报错的文件也须分配做逐文件核对与烘焙/节流评估）。编码子 agent 严格按 [r160 白名单](threejs-r160.md)、[烘焙](threejs-recipes.md#baking)与[节流](threejs-recipes.md#throttling)配方落实改动，并逐文件填写 `<目录>/progress.md`（必须 100% 覆盖 `three.files`，明确记录做了哪些 API 改写以及烘焙与节流改造，禁止通过删减玩法来消错）。常规 Blob/GLB 贴图、`TextEncoder`、基础 XML `DOMParser`、`OrbitControls` 触摸转发已由 `DouyinGamePlatform` 垫片承担，无需手写重复补丁。
3. **第 3 步：独立只读复核与视觉对照。** 全部编码子 agent 完成后，派只读检查 agent（或按文末单 agent 清单）执行：
   - 运行 `douyin-interact-bridge-cli check <工程> --json --harness-dir <目录> --round 1`（第 1 轮传 `--round 1`，避免第 1 步摸排占用第 1 轮；后续返工轮省略 `--round` 即会自动从 `check-result.json` 累加为 `2`，或显式传 `--round 2`）；
   - 核对 `three.*` 错误 == 0、`three.revision == 160`、`container-probe`（`container.*`）0 错误，且探针真的跑完（`container.ran`）、收到首屏就绪（`ready_7001`）、抖音平台适配层已接上（`platform_ready`）——这三项不满足时 `check-result.json` 会列出 `container.probe-skipped`、`container.feed-ready-unfired`、`container.platform-not-ready`；
   - 核对 `feature_list.json` 的 `open_errors == 0`、`open_warnings == 0`（`all_cleared == true`）；若仍有极少数降级类提醒（如小模型故意使用 `global.blob-url` / `core.float-targets`）无法清零，须逐条确认合理说明；
   - 核对 `progress.md` 100% 覆盖 `three.files`、每个文件的 Three.js 调用在 `threejs-r160-api.md` 中存在且已落实烘焙/节流要求、没有只删不补；
   - 执行 CLI 内置无头自检（跨平台 `douyin-interact-bridge-cli preview <候选ZIP或工程> --json --no-open --port 0 --selftest-browser auto`，macOS/Linux 亦可用 `web-preview.sh selftest`；覆盖 Feed + Detail 双场景及对应入口模式 `--actions`，核对 `selftest.visuals`、`dpr_layout_mismatch` 与 `webgl_errors`，并亲自读取截图对照原版）；
   - 输出结构化 JSON 结论。
4. **第 4 步：最多 2 轮收敛与功能保底出包。**
   - 检查未通过时，主 agent 仅针对检查 agent 的 `findings` 启动第 2 轮定向单根因修复，禁止无关重构；
   - 2 轮后仍未通过即止损，把未解决条目、证据与 `check-result.json` 原样回报用户；
   - 检查通过后，**立即执行 `pack` 产出功能保底 ZIP**并保存保底锚点（有 Git 时提交，无 Git 时保留工程外快照）；仅当包体超限或真机采样确认热点时再按[离线素材优化](../asset-optimization.md)与 [resources.md](../resources.md) 做离线资源压缩或定向调优（上传和投稿见主 Skill「上传，带上标题和封面」与「投稿要用户明确说发布」）；
   - 排查中发现的新共性容器问题，沉淀回 H5 适配层（`h5-adapter/src/`）、`container-probe` 与 `r160.json`，不在单个互动内容里写重复补丁。

| 领域 | 处理的错误、提醒与改造项 |
|---|---|
| 版本 | `three.version`、`three.remote`、`three.api`、`three.migrate`、`three.minified`、`container.probe-*`、`container.feed-ready-unfired`、`container.platform-not-ready` |
| 渲染与烘焙节流 | `core.render-target-msaa`、`core.hidden-msaa`、`core.float-targets`、`core.compile-async`、`core.pixel-ratio`、`core.alpha-to-coverage`、`core.static-baking`、`core.runtime-throttling`、`addon.postprocessing`、`addon.objects`、`addon.gpgpu`、`addon.webgpu`、`h5.canvases`；静态矩阵冻结、PMREM/阴影烘焙、帧循环与 DPR 节流 |
| 资源 | `global.network`、`asset.glb-embedded-images`、`asset.unpacked-extension`、`addon.gltf`、`addon.draco`、`addon.ktx2`、`addon.meshopt`、`addon.hdr`、`addon.exr`、`addon.compressed-textures`、`addon.dom-parser-loaders`、`addon.dom-browser-loaders`、`core.image-bitmap`、`three.gltf-extension`、`common.webp-asset`、`common.zip-size`、`h5.glb-images` |
| 输入（场景操作） | **拆 Feed / 详情两个场景文件**（`scenes/feed.js` 与 `scenes/detail.js`，详情按需 `import()`）、**Feed 只保留点按交互**（禁止滑动/拖动，视角拖动仅在详情页开启）、按 Feed 和详情页各自的方向适配布局（`h5.orientation`）、`package.enter-detail-missing`、切页显存回收（`disposeHierarchy` / `dy.disposePlatform({ sceneOnly: true })`）；`addon.controls`、`addon.pointer-lock`、`addon.keyboard-controls`、`global.gamepad`、`core.webxr`、`addon.webxr`；高频拖动拾取合帧节流 |
| 界面与媒体（界面声音） | **HTML/DOM UI 改画到 Canvas**（`h5.dom-content`、`h5.jquery-dom`、`h5.remote-css`、`addon.dom-renderers`、`addon.debug-panels`）、**音频转 MP3**（`common.ogg-audio`、`h5.wav-audio`、`h5.audio`、`runtime.audio`、`core.positional-audio`、`core.media-element-audio`）、**接 `dy` SDK**（`dy.deferFeedReady()`、`dy.onLifecycleChange`、`dy.loadArchive`/`saveArchive`、`h5.legacy-sdk`、`package.feed-ready-missing`）；`core.video-texture`；HUD `CanvasTexture` 内容去重与间隔节流、静态离屏贴图缓存 |
| 运行时 | `global.worker`、`global.blob-url`、`global.offscreen-canvas`、`global.text-encoder`、`global.dom-parser`、`addon.physics-wasm`、`addon.exporters`、`h5.network`、`h5.socket`、`h5.document-write`、`h5.third-party-sdk`；物理子步/AI 分帧/云存档防抖 |

`three.unlisted` 的扩展模块按用途归到对应领域（控制器归输入、后处理归渲染与烘焙节流、加载器归资源），按[白名单之外](#白名单之外)处理。

### 编码 agent 的任务说明

```
你是编码 agent，只改下面列出的文件，把这个 Three.js 工程改到能在抖音互动内容里运行。Three.js 只能用 r160。
工程：<工程绝对路径>
Harness 目录：<harness-dir 绝对路径>（参考 feature_list.json，改完更新 progress.md）
白名单：<skill 绝对路径>/references/threejs/threejs-r160.md
做法：<skill 绝对路径>/references/threejs/threejs-recipes.md（重点落实 #baking 与 #throttling）
参考工程（照抄用）：<skill 绝对路径>/assets/threejs-r160-selftest/（vendor/three、recipes.js、cases.js）
r160 API 索引：<skill 绝对路径>/references/threejs/threejs-r160-api.md
换成 r160：<skill 绝对路径>/references/threejs/threejs-adapt.md「换成 r160」
你负责的文件（check --json 的 three.files 里分给你的，一个都不能漏）：<文件列表>
要处理的错误和提醒（来自 feature_list.json / check --json）：
- <rule>｜<file>:<line>｜<message>｜改法：<fix>
要求：
1. 先读白名单里这些条目的小节以及 threejs-recipes.md 的 #baking、#throttling。常规 Blob/GLB 贴图、TextEncoder、基础 XML DOMParser、OrbitControls 触摸转发已由 DouyinGamePlatform 垫片提供，不要重复手写这类垫片。
2. 逐个打开你负责的每个文件，把每一处 Three.js 调用对照 r160 API 索引和白名单核对：r160 没有的按「换成 r160」改，白名单不允许的按改法改；同步落实所属领域的改造要求（场景操作域：拆 scenes/feed.js 与 scenes/detail.js、Feed 仅点按、切页显存回收；界面与媒体域：HTML 改画到 Canvas、音频转 MP3、接 dy 生命周期/Ready/存档、HUD 节流；渲染域：静态矩阵冻结、环境/阴影一次性烘焙、帧率节流）。不引入白名单之外的扩展模块，不用链接引用任何文件。
3. 改写必须保留原有玩法和画面效果，禁止通过删减玩法消错；做不到等价时用最接近的写法并在「没处理」中说明差别。
4. 逐文件填写 <harness-dir>/progress.md（每个文件一行，列明调用、r160 核对结果、白名单改动以及具体做了哪些烘焙与节流改造）。
5. 拿不准真机能不能用的写法，照参考工程 cases.js 的格式写一个最小用例放进回复，不要猜。
6. 不要改别的文件，不要跑 pack、upload。
回复格式：
逐文件核对：<每个文件一行：文件｜用到的 Three.js｜r160 有没有｜白名单状态｜改了什么（含烘焙与节流）>
改动：<文件:行 — 做了什么>
已处理：<rule 列表>
没处理：<rule — 原因>
越界发现：<不在你文件里、但需要别人改的问题>
```

### 检查 agent 的任务说明

```
你是独立只读检查 agent，只读不改，验收这个 Three.js 工程的第 <N> 轮改写。
工程：<工程绝对路径>
Harness 目录：<harness-dir 绝对路径>（含 feature_list.json、progress.md）
白名单：<skill 绝对路径>/references/threejs/threejs-r160.md
做法：<skill 绝对路径>/references/threejs/threejs-recipes.md
r160 API 索引：<skill 绝对路径>/references/threejs/threejs-r160-api.md
编码 agent 的回复：<粘贴全部回复>
步骤：
1. 运行 douyin-interact-bridge-cli check <工程> --json --harness-dir <harness-dir> --round 1（首轮传 --round 1，后续返工轮可省略 --round 自动累加，或显式传 --round 2）：核对 three.* 错误必须为 0、three.revision 必须为 160、container.*（container-probe）错误必须为 0，且 container 的 ran、ready_7001、platform_ready 都为 true；核对 feature_list.json 的 open_errors、open_warnings 与 all_cleared（提醒未清零时逐条判断是否已按改法处理或有合理说明）。
2. 逐文件核对 progress.md：对照 check --json 的 three.files，确认 100% 覆盖无遗漏；打开文件抽查列出的 Three.js 调用在 threejs-r160-api.md 中存在且与 r160 一致。
3. 核对改写质量与烘焙/节流：按白名单和 #baking / #throttling 检查是否落实静态冻结、环境/阴影烘焙、HUD 节流、触控/帧率节流与切页清理，确认没有只删报错代码不补功能或删减玩法的情况。
4. 双场景自检（Windows/macOS/Linux 通用；macOS/Linux 亦可用 `web-preview.sh selftest`；外竖自绘入口须附 `--actions <用例.json>`）：
   douyin-interact-bridge-cli preview <候选ZIP或工程> --json --no-open --port 0 --selftest-browser auto --scene feed --actions <用例.json>
   douyin-interact-bridge-cli preview <候选ZIP或工程> --json --no-open --port 0 --selftest-browser auto --scene detail
5. 只回复一个 JSON：
{"verdict":"pass|fail","round":1,"check":{"errors":[],"three_errors":0,"container_errors":0,"revision":160},"files":{"listed":0,"reviewed":0,"missing":[]},"selftest":{"feed":"ok|fail","detail":"ok|fail"},
 "findings":[{"rule":"…","file":"…","line":0,"problem":"…","evidence":"…","owner":"版本|渲染与烘焙节流|资源|输入|界面与媒体|运行时"}]}
```

通过的标准：`check` 没有错误（`three.* == 0` 且 `container.* == 0`）、`three.revision` 是 160、容器探针跑完并收到 7001、平台层已接上；`progress.md` 100% 覆盖 `three.files` 且列出的调用 r160 都有；烘焙与节流改造已落地；`three.*` 提醒都已处理或有说明；Feed 与详情双场景自检都 `ok`；没有只删不补或删减玩法的改动。

## 白名单之外

只有白名单里「原样可用」的写法可以不改，其余都由 agent 解决：

- 白名单里有、状态不是「原样可用」的：编码 agent 按改法和做法改写。
- 白名单里没有的（`three.unlisted` 的扩展模块，或者编码 agent 读代码时发现的、拿不准的写法）：先当不支持处理。优先改用白名单里的写法，或者自己实现需要的那一小块（一个着色器、一个几何工具函数）。
- 实在离不开时：照参考工程 `cases.js` 的格式写一个最小用例，加进参考工程（或它的副本）跑：Web 模拟器自检通过后，打包上传，在抖音里打开、读结果（`window.__threeSelftest`）。真机通过才保留，并由维护者写进白名单（`cli/internal/threecompat/versions/r160.json`，改完在 cli 目录运行 `go run ./tools/threeversions` 重新生成 [threejs-r160.md](threejs-r160.md)）。没有真机验证前，交付时告诉用户「这个写法没进白名单」。
- 联网类写法（`global.network`）没有例外：改成包内资源或去掉功能。

## 不能启动子 agent 时

自己按上面 4 步闭环顺序做：第 1 步跑 `check --json --harness-dir <目录>` 生成 `feature_list.json` 并先换 r160；第 2 步按 `three.files` 逐个文件核对、改写并落实双场景拆分、Feed 仅点按、HTML 改画 Canvas、音频转 MP3、接 `dy` 以及烘焙与节流，同时维护 `progress.md`；第 3 步首轮跑 `check --json --harness-dir <目录> --round 1`（次轮省略 `--round` 自动累加为 2），并执行跨平台双场景无头自检（`douyin-interact-bridge-cli preview ... --json --no-open --port 0 --selftest-browser auto`）；第 4 步最多 2 轮收敛，未通过即止损汇报。
