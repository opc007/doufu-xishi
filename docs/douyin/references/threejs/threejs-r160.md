<!-- 由 cli/internal/threecompat/versions/r160.json 生成，不要手改：改 JSON 后在 cli 目录运行 go run ./tools/threeversions -->
# Three.js r160：白名单与改写

互动内容里 Three.js 只能用 r160（three@0.160.1）：主流大模型的预训练和后训练都覆盖这个版本，互动内容列表里所有互动内容用到的导出和扩展模块 r160 都有；最后一个带 UMD 构建（build/three.min.js）、带 WebGL 1 回退的版本。文件从 skill 的 assets/threejs-r160-selftest/vendor/three 复制进工程，不能引用外链。

验证依据（2026-11-28）：

- Web 模拟器（本地与线上预览）跑 r160 API 自检互动内容 52 组用例（assets/threejs-r160-selftest）：r160，52/52 通过
- 真机 iPhone 14（iOS 27.2.1，抖音，高性能+），CLI 打包、平台处理后在抖音里打开，用 Web Inspector 读结果：r160，52/52 通过
- 安卓真机未验证：以白名单和 Web 模拟器为准

白名单只收「原样可用」的写法，其余状态和不在表里的 API 都由编码 agent 按改法改写，检查 agent 用 check 和预览自检复核（见 threejs-adapt.md）。

编码 agent 只用下面「原样可用」的写法；「要改写」「不支持」「不生效」「效果降级」各节按改法改源码，做法的代码见 [threejs-recipes.md](threejs-recipes.md) 对应小节（含[烘焙](threejs-recipes.md#baking)与[节流](threejs-recipes.md#throttling)规范）和参考工程的 `assets/threejs-r160-selftest/recipes.js`（真机跑通，可以照抄）。适配层（`DouyinGamePlatform` / `PlatformManager`）已内置常规 Blob URL（图片/GLB 贴图）、UTF-8 `TextEncoder`/`TextDecoder`、轻量 XML `DOMParser`、触控指针转发与烘焙/节流工具。白名单里没有的扩展模块不能用。检查 agent 用这份文件逐条核对改动，流程见 [threejs-adapt.md](threejs-adapt.md)。

## 要改写（replace）

### 离屏渲染目标多重采样（WebGLRenderTarget samples、WebGLMultisampleRenderTarget）（`core.render-target-msaa`）

- 问题：离屏渲染目标 samples 大于 0（含传给 EffectComposer 的）在移动端 TBDR GPU 上易帧缓冲不完整（尤其叠加 DepthTexture）或卡顿；iPhone 14（MAX_SAMPLES 4）实测能渲染，代价是带宽和显存
- 改法：所有离屏渲染目标写 samples: 0（省略就是 0），需要抗锯齿时用 FXAA
- 做法：[离屏多重采样](threejs-recipes.md#msaa)
- check 怎么认：用到 `WebGLMultisampleRenderTarget`；代码匹配 `\bsamples\s*[:=]\s*[1-9]|WebGLMultisampleRenderTarget`

### renderer.compileAsync()（`core.compile-async`）

- 问题：compileAsync 轮询 KHR_parallel_shader_compile 判断编译完成，部分真机永远不完成，首屏前 await 它会一直卡在加载中；iPhone 14 有 KHR_parallel_shader_compile，实测能完成，但部分安卓机型不完成，仍要改
- 改法：删掉首屏前的 await compileAsync；要预热就在 ready() 之后调 renderer.compile(scene, camera)
- 做法：[compileAsync 与首屏预热](threejs-recipes.md#compile-async)
- check 怎么认：代码匹配 `\.compileAsync\s*\(`

### renderer.setPixelRatio(devicePixelRatio)（`core.pixel-ratio`）

- 问题：像素比没有封顶：手机像素比到 3，全按 3 渲染太费电、发热掉帧
- 改法：renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
- 做法：[像素比封顶](threejs-recipes.md#pixel-ratio)
- check 怎么认：代码匹配 `setPixelRatio\(\s*(?:window\.|globalThis\.|self\.)?devicePixelRatio\s*\)`

### Material.alphaToCoverage（`core.alpha-to-coverage`）

- 问题：alphaToCoverage 在移动端 TBDR GPU 上关掉 Early-Z 并依赖 MSAA，易卡顿
- 改法：alphaToCoverage 改成 false，镂空用 alphaTest（0.3–0.6，通常 0.5）硬裁切
- 做法：[alphaToCoverage 改 alphaTest](threejs-recipes.md#alpha-to-coverage)
- check 怎么认：代码匹配 `alphaToCoverage\s*[:=]\s*(?:true|!0)`

### ImageBitmapLoader、createImageBitmap（GLTFLoader 选贴图加载器）（`core.image-bitmap`）

- 问题：互动内容没有 createImageBitmap；GLTFLoader 在真机会自动走 TextureLoader，不用改，直接用的要改
- 改法：ImageBitmapLoader 改用 TextureLoader；createImageBitmap(blob) 改成用图片地址加载 Image
- 做法：[ImageBitmapLoader 与 createImageBitmap](threejs-recipes.md#image-bitmap)
- check 怎么认：用到 `ImageBitmapLoader`；代码匹配 `\bcreateImageBitmap\s*\(|ImageBitmapLoader`

### 不会打进包的素材扩展名（.fbx、.stl、.ply、.pcd、.vox、.tga、.dds、.ktx、.pvr、.ies、.cube、.usdz、.3mf、.dae、.drc）（`asset.unpacked-extension`）

- 问题：CLI 只把已知扩展名的素材复制进互动内容包，这些文件不会出现在产物里，加载时找不到文件
- 改法：二进制素材改成 .bin 扩展名、文本素材改成 .txt，加载地址同步改（加载器按内容解析，不看扩展名）
- 做法：[不会打进包的素材扩展名](threejs-recipes.md#asset-extension)

### EXRLoader（.exr 环境贴图）（`addon.exr`）

- 问题：CLI 只为 .hdr 做了改存 .bin；.exr 可能和 .hdr 一样被平台删掉（真机未验证），而且解码重
- 改法：环境贴图改成 1K 的 .hdr（打包时自动改存 .bin）或 JPG 天空
- 做法：[HDR、EXR、UltraHDR 环境贴图](threejs-recipes.md#hdr)
- check 怎么认：引入扩展 `loaders/EXRLoader.js`

### PointerLockControls、requestPointerLock（鼠标视角）（`addon.pointer-lock`）

- 问题：互动内容没有指针锁定：requestPointerLock 不生效，pointerLockElement 一直是 null，按锁定状态判断的鼠标视角永远不动
- 改法：改成拖动转视角（只在详情页）：pointerdown 记起点，pointermove 按位移转 yaw/pitch，去掉 lock()/pointerlockchange 判断
- 做法：[指针锁定改拖动转视角](threejs-recipes.md#pointer-lock)
- check 怎么认：引入扩展 `controls/PointerLockControls.js`；代码匹配 `requestPointerLock\s*\(`

### Reflector、Refractor、Water2（`addon.objects`）

- 问题：Reflector、Refractor（含 Water2）默认 multisample 4，离屏渲染目标做 4 倍多重采样
- 改法：new Reflector(geometry, { …, multisample: 0 })，Refractor 同样传 multisample: 0；已经传了的忽略这条
- 做法：[Reflector、Refractor 与透射材质的多重采样](threejs-recipes.md#hidden-msaa)
- check 怎么认：引入扩展 `objects/Reflector.js`、`objects/Refractor.js`、`objects/Water2.js`；代码匹配 `new\s+(?:[\w$]+\.)?(?:Reflector|Refractor)\s*\(`；同一文件里有 `multisample\s*:\s*0` 时不算

### OffscreenCanvas（`global.offscreen-canvas`）

- 问题：互动内容没有 OffscreenCanvas：new OffscreenCanvas() 拿到的是空对象，getContext 会报错
- 改法：改成 document.createElement('canvas') 再设 width、height
- 做法：[OffscreenCanvas](threejs-recipes.md#offscreen-canvas)
- check 怎么认：代码匹配 `new\s+OffscreenCanvas\s*\(`

## 不支持（unsupported）

### Audio.setMediaElementSource()、setMediaStreamSource()（`core.media-element-audio`）

- 问题：宿主没有媒体元素音源，调用会报错
- 改法：背景音乐直接用 new Audio(地址)，或用 AudioLoader 解码后 audio.setBuffer()
- 做法：[媒体元素音源](threejs-recipes.md#media-element-audio)
- check 怎么认：代码匹配 `\.set(?:MediaElement|MediaStream)Source\s*\(`

### DRACOLoader（KHR_draco_mesh_compression）（`addon.draco`）

- 问题：解码在 Worker 里跑 WASM：互动内容没有 Worker，也不能从内存实例化 WASM
- 改法：用 gltf-transform 读入（会解码 Draco）去掉压缩扩展后重新导出；要压体积用 gltf-transform quantize（KHR_mesh_quantization，不需要解码器）
- 做法：[glTF 压缩扩展（Draco、Meshopt、KTX2、WebP）](threejs-recipes.md#gltf-compression)
- check 怎么认：引入扩展 `loaders/DRACOLoader.js`、`libs/draco/`

### KTX2Loader（KHR_texture_basisu）（`addon.ktx2`）

- 问题：Basis 转码在 Worker 里跑 WASM
- 改法：贴图改用 PNG/JPG 重新导出
- 做法：[glTF 压缩扩展（Draco、Meshopt、KTX2、WebP）](threejs-recipes.md#gltf-compression)
- check 怎么认：引入扩展 `loaders/KTX2Loader.js`、`libs/basis/`

### MeshoptDecoder（EXT_meshopt_compression）（`addon.meshopt`）

- 问题：解码器内联 WASM（不是 AGFzbQ 开头，compat.wasm-inline 查不到），真机不能从内存实例化
- 改法：用 gltf-transform 读入（会解码 Meshopt）去掉 EXT_meshopt_compression 后重新导出，或从未压缩的源模型重导
- 做法：[glTF 压缩扩展（Draco、Meshopt、KTX2、WebP）](threejs-recipes.md#gltf-compression)
- check 怎么认：引入扩展 `libs/meshopt_decoder.module.js`

### LottieLoader、MaterialXLoader（`addon.dom-browser-loaders`）

- 问题：LottieLoader 依赖浏览器完整 DOM，MaterialXLoader 依赖节点材质（nodes/），互动内容不支持
- 改法：Lottie 动画导出成序列帧雪碧图按帧切 offset 播放；MaterialX 材质在建模工具中烘焙成标准 PBR 贴图后用 MeshStandardMaterial
- 做法：[依赖 DOMParser 的加载器](threejs-recipes.md#dom-parser)
- check 怎么认：引入扩展 `loaders/LottieLoader.js`、`loaders/MaterialXLoader.js`

### GLTFExporter、OBJExporter 等导出器（`addon.exporters`）

- 问题：导出二进制要 FileReader、Blob 下载，互动内容不能保存文件
- 改法：需要保存进度用 dy 云存档
- 做法：[导出器](threejs-recipes.md#exporters)
- check 怎么认：引入扩展 `exporters/`

### AmmoPhysics、RapierPhysics、JoltPhysics（`addon.physics-wasm`）

- 问题：从 CDN 动态加载 WASM 物理引擎
- 改法：轻量碰撞改纯 JS（如 cannon-es、自写包围盒）；必须用 WASM 时把 .wasm 文件放进 detail/assets/，ready() 之后加载
- 做法：[WASM 物理引擎](threejs-recipes.md#physics)
- check 怎么认：引入扩展 `physics/`、`libs/ammo.wasm.js`

### three/webgpu、three/tsl、WebGPURenderer、节点材质（`addon.webgpu`）

- 问题：互动内容没有 WebGPU（h5.webgpu 会单独提醒）
- 改法：迁移到 WebGLRenderer（见 convert.md「WebGPU → Three.js 迁移」）
- 做法：[WebGPU、TSL](threejs-recipes.md#webgpu)
- check 怎么认：引入扩展 `renderers/webgpu/`、`nodes/`、`capabilities/WebGPU.js`
- 这条由别的规则提醒，`three.*` 不重复报

### 运行时联网：远程地址的 fetch、XMLHttpRequest、WebSocket、EventSource、动态 import()，加载器的远程地址（load、setPath、setResourcePath、setDecoderPath、setTranscoderPath）（`global.network`）

- 问题：互动内容不允许联网：运行时不能请求网络，远程素材、解码器、字体、接口、长连接都会失败
- 改法：素材、解码器、字体全部放进包里用相对路径加载；依赖服务端的功能（联机、排行榜、在线配置）去掉或改成本地实现，跨次进度用 dy 云存档
- 做法：[联网改成包内资源](threejs-recipes.md#network)
- check 怎么认：代码匹配 `\bfetch\(\s*['"`](?:https?:)?//|\.open\(\s*['"][A-Za-z]+['"]\s*,\s*['"`](?:https?:)?//|new\s+(?:[\w$]+\.)?(?:WebSocket|EventSource)\s*\(|\.(?:load|loadAsync|setPath|setResourcePath|setDecoderPath|setTranscoderPath)\(\s*['"`](?:https?:)?//|\bimport\(\s*['"`](?:https?:)?//`

### Worker（`global.worker`）

- 问题：互动内容没有 Worker：new Worker() 拿到的是空对象，postMessage 会报错
- 改法：计算挪到主线程分帧做（ready() 之后 setTimeout 分批），能离线算的预先算好放进包里
- 做法：[Worker 改主线程分帧](threejs-recipes.md#worker)
- check 怎么认：代码匹配 `new\s+Worker\s*\(`

## 不生效（inert）

### VideoTexture、VideoFrameTexture（`core.video-texture`）

- 问题：互动内容没有视频元素，视频贴图一直是黑的
- 改法：改成序列帧贴图（雪碧图按帧切 offset），或拿掉视频
- 做法：[视频贴图改序列帧](threejs-recipes.md#video-texture)
- check 怎么认：用到 `VideoTexture`、`VideoFrameTexture`

### renderer.xr（WebXR）（`core.webxr`）

- 问题：互动内容没有 WebXR
- 改法：去掉 VR/AR 入口和 renderer.xr.enabled
- 做法：[WebXR 入口](threejs-recipes.md#webxr)
- check 怎么认：代码匹配 `\.xr\.enabled\s*=\s*(?:true|!0)|navigator\.xr\b`

### CSS2DRenderer、CSS3DRenderer、SVGRenderer、HTMLMesh（`addon.dom-renderers`）

- 问题：靠 HTML 元素显示，互动内容只显示画布：不报错，但看不到
- 改法：标签、文字改成 Sprite + CanvasTexture 画在画布里
- 做法：[CSS2D、CSS3D 标签改 Sprite](threejs-recipes.md#css2d)
- check 怎么认：引入扩展 `renderers/CSS2DRenderer.js`、`renderers/CSS3DRenderer.js`、`renderers/SVGRenderer.js`、`interactive/HTMLMesh.js`

### lil-gui、stats.js（`addon.debug-panels`）

- 问题：调试面板是 HTML 元素，真机上不显示
- 改法：发布前删掉调试面板
- 做法：[调试面板](threejs-recipes.md#debug-panels)
- check 怎么认：引入扩展 `libs/lil-gui.module.min.js`、`libs/stats.module.js`

### VRButton、ARButton、XRButton、XRControllerModelFactory（`addon.webxr`）

- 问题：互动内容没有 WebXR
- 改法：去掉 VR/AR 入口
- 做法：[WebXR 入口](threejs-recipes.md#webxr)
- check 怎么认：引入扩展 `webxr/`

### navigator.getGamepads()（`global.gamepad`）

- 问题：返回空数组
- 改法：手柄操作要有点按或摇杆入口
- 做法：[键盘、手柄改点按和虚拟摇杆](threejs-recipes.md#keyboard-controls)
- check 怎么认：代码匹配 `getGamepads\s*\(`

## 效果降级（degraded）

### 透射材质（transmission）的内部渲染目标（`core.hidden-msaa`）

- 问题：透射材质（transmission > 0）的内部渲染目标在 WebGL 2 下固定 samples 4，业务改不了
- 改法：Feed 不用透射材质，详情页按需使用并控制面数
- 做法：[Reflector、Refractor 与透射材质的多重采样](threejs-recipes.md#hidden-msaa)
- check 怎么认：代码匹配 `\btransmission\s*[:=]\s*(?:0?\.\d*[1-9]|[1-9])`

### PositionalAudio（`core.positional-audio`）

- 问题：宿主没有 PannerNode，适配层换成直通节点：能出声，没有空间定位和远近衰减
- 改法：需要远近效果时换成 THREE.Audio，按与相机的距离自己调音量
- 做法：[PositionalAudio 的远近效果](threejs-recipes.md#positional-audio)
- check 怎么认：用到 `PositionalAudio`

### 浮点渲染目标（type: FloatType）、浮点贴图线性过滤（`core.float-targets`）

- 问题：iPhone 14（iOS 27.2.1，抖音高性能+）实测没有 EXT_color_buffer_float、OES_texture_float_linear：FloatType 渲染目标渲染不了，FloatType 贴图只能最近邻采样；有 EXT_color_buffer_half_float
- 改法：渲染目标改 HalfFloatType；浮点数据贴图用 NearestFilter，要线性过滤就改 HalfFloatType 或打包成 UnsignedByteType
- 做法：[GPUComputationRenderer 的浮点支持](threejs-recipes.md#gpgpu)
- check 怎么认：代码匹配 `\btype\s*:\s*(?:[\w$]+\.)?FloatType\b`

### glb 内嵌贴图（`asset.glb-embedded-images`）

- 问题：适配层 DouyinGamePlatform 已内置 Blob + URL.createObjectURL 临时文件/base64 兜底并带内容去重缓存，GLB 内嵌 PNG/JPG 贴图可直接加载；大体积或多图模型在首次解码时会额外产生 JS 内存与 I/O 峰值
- 改法：小模型可直接加载；大体积或多图模型仍建议导出为贴图外置的 .gltf（或 glb 只放几何体、贴图单独放成 PNG/JPG）以减少内存峰值与首次解码耗时
- 做法：[glTF 贴图外置](threejs-recipes.md#gltf-textures)
- 这条由别的规则提醒，`three.*` 不重复报

### KTXLoader、DDSLoader、PVRLoader（GPU 压缩贴图）（`addon.compressed-textures`）

- 问题：取决于设备扩展：DDS（S3TC）手机基本没有，PVRTC 只有 iOS，ASTC/ETC2 看机型；iPhone 14 实测有 ASTC、ETC、PVRTC，没有 S3TC
- 改法：统一用 PNG/JPG，或按 renderer.extensions 分别准备 ASTC/ETC2 两套
- 做法：[GPU 压缩贴图](threejs-recipes.md#compressed-textures)
- check 怎么认：引入扩展 `loaders/KTXLoader.js`、`loaders/DDSLoader.js`、`loaders/PVRLoader.js`

### SVGLoader、ColladaLoader、3MFLoader（XML 解析类加载器）（`addon.dom-parser-loaders`）

- 问题：适配层 DouyinGamePlatform 已内置轻量 XML/SVG DOMParser，标准 SVG、Collada、3MF 基础 XML 可解析；复杂嵌套 SVG/滤镜或大体积 XML 的运行时解析耗时与兼容性受限
- 改法：标准简单 SVG/XML 可直接用；复杂 SVG 推荐构建前烘焙成 Shape JSON（或栅格化 PNG）省运行时解析耗时，Collada/3MF 优先转为贴图外置的 glTF
- 做法：[依赖 DOMParser 的加载器](threejs-recipes.md#dom-parser)
- check 怎么认：引入扩展 `loaders/SVGLoader.js`、`loaders/ColladaLoader.js`、`loaders/3MFLoader.js`

### FirstPersonControls、FlyControls（`addon.keyboard-controls`）

- 问题：移动靠键盘，手机上只剩拖动转向
- 改法：移动改成虚拟摇杆（详情页）
- 做法：[键盘、手柄改点按和虚拟摇杆](threejs-recipes.md#keyboard-controls)
- check 怎么认：引入扩展 `controls/FirstPersonControls.js`、`controls/FlyControls.js`

### GPUComputationRenderer（`addon.gpgpu`）

- 问题：浮点渲染目标要 EXT_color_buffer_float，个别机型没有；iPhone 14 实测没有 EXT_color_buffer_float，FloatType 计算纹理渲染不了，要用 HalfFloatType
- 改法：初始化后检查 gpuCompute.init() 的返回值，失败时降级
- 做法：[GPUComputationRenderer 的浮点支持](threejs-recipes.md#gpgpu)
- check 怎么认：引入扩展 `misc/GPUComputationRenderer.js`

### Blob、URL.createObjectURL（`global.blob-url`）

- 问题：适配层 DouyinGamePlatform 已实现 Blob（含 image/jpg → image/jpeg 归一化）与 URL.createObjectURL / revokeObjectURL（带内容指纹去重与自动回收），图片与 GLB 内嵌贴图场景可用；但 new Worker(blobUrl)、动态脚本执行与文件下载/导出依然不支持
- 改法：图片与 GLB 贴图可直接使用垫片（大图仍建议包内文件外置并及时 revokeObjectURL）；Worker 改主线程分帧，下载/导出用法删掉
- 做法：[Blob 地址](threejs-recipes.md#blob-url)
- check 怎么认：代码匹配 `URL\.createObjectURL\s*\(`

### DOMParser（`global.dom-parser`）

- 问题：适配层 DouyinGamePlatform 已提供轻量 XML/SVG DOMParser（参考 three-platformize XML 解析器，支持 documentElement、childNodes、getAttribute、getElementsByTagName、style 代理），标准 SVG/Collada XML 可解析；复杂 HTML DOM 仍不支持
- 改法：标准 SVG/XML 可直接解析；复杂 SVG 仍建议构建前烘焙成 Shape JSON 省运行时解析耗时，HTML DOM 用法改画布绘制
- 做法：[依赖 DOMParser 的加载器](threejs-recipes.md#dom-parser)
- check 怎么认：代码匹配 `new\s+DOMParser\s*\(`

### 静态光照、环境贴图、静态阴影与静态几何体烘焙（`core.static-baking`）

- 问题：每帧重算静态节点世界矩阵、重复创建 PMREMGenerator、每帧实时重绘静态阴影或零散提交大量静态 DrawCall，在移动端易引发掉帧与发热
- 改法：静态子树用 dy.platform.freezeStaticHierarchy 冻结矩阵；环境贴图用 dy.platform.bakeEnvMap 一次性烘焙并释放生成器；Feed 用假阴影圆片，详情静态底图用 dy.platform.bakeShadowMap 单帧烘焙；静态装饰用 mergeGeometries / InstancedMesh 合批
- 做法：[烘焙（光照、环境、静态几何与贴图）](threejs-recipes.md#baking)

### 高频触控拾取、HUD CanvasTexture 上传、帧率与物理/AI 节流（`core.runtime-throttling`）

- 问题：120Hz/240Hz 触控回调里直接全场景 Raycaster、每帧整屏上传 HUD CanvasTexture、切后台不暂停或物理/AI 无时间预算，易在真机触发带宽瓶颈与热降频
- 改法：拖动拾取合帧到 rAF 每帧最多算一次；HUD 用 dy.platform.createDirtyUpdater 做内容去重与 66–100ms 间隔节流；帧循环用 dy.platform.createThrottledLoop 封顶帧率、切后台暂停并钳位 dt <= 0.05；物理限子步上限、AI 分帧时间片、云存档防抖
- 做法：[节流（帧率、触控、HUD 上传与物理/AI）](threejs-recipes.md#throttling)

## 原样可用（supported）

| id | API | 说明 |
|---|---|---|
| `core.renderer` | WebGLRenderer、WebGL1Renderer | WebGL 1、WebGL 2 都能用（推荐默认 WebGLRenderer 走 WebGL 2；CLI 适配层已同时补齐 Android/iOS Krypton WebGL2 构造器归一化、WebGL 1 SkinnedMesh 降级兼容与 SHADER_NAME 清洗） |
| `core.file-loader` | FileLoader（fetch、Request、Headers、Response、ProgressEvent、AbortSignal.any） | FileLoader 走 fetch(new Request(...))：适配层已补 Request、Headers、Response、ProgressEvent；只读包内文件（相对路径），远程地址见 global.network |
| `core.texture-loaders` | TextureLoader、ImageLoader、CubeTextureLoader、DataTextureLoader、ObjectLoader、LoadingManager、Cache | PNG、JPG 原样可用；.webp 会被平台删掉，要转 PNG/JPG；只读包内文件（相对路径），远程地址见 global.network |
| `core.data-uri-image` | data: 地址的图片（内联 base64 贴图、SMAAPass 查找表） | 原样交给宿主图片解码 |
| `core.audio-listener` | AudioListener | 宿主 Web Audio 没有 listener，适配层补了空的 listener：AudioListener 能用，没有空间定位 |
| `core.audio` | Audio、AudioLoader、AudioAnalyser | MP3 用 AudioLoader 解码 |
| `core.scene-basics` | 几何体、材质、灯光、阴影、实例化、骨骼动画、射线、精灵、点线、雾、PMREM 等核心能力 | 纯 JS 加 WebGL，原样可用（性能红线见 performance.md；自定义 ShaderMaterial/RawShaderMaterial 严禁在 GLSL 中写数组动态下标，所有数组调用一律用编译期常量下标，见 [BC-18](threejs-badcases.md#bc-18)）；BatchedMesh 在没有 WEBGL_multi_draw 的 iPhone 14 上逐个绘制，能用 |
| `addon.gltf` | GLTFLoader | 贴图单独存放的 glTF 原样可用；glb 内嵌贴图适配层已提供 Blob 兜底（大图仍建议外置，见 asset.glb-embedded-images），压缩扩展见 three.gltf-extension |
| `addon.hdr` | RGBELoader、HDRLoader、HDRCubeTextureLoader（.hdr 环境贴图） | .hdr 平台会删掉：CLI 打包时改存成同名 .bin，运行时仍按原地址读取；平台处理包时会删掉 .hdr 文件：本 CLI 的 check 会把 .hdr 改成 .bin 并保留原路径，自己改成 .bin 扩展名也行（RGBELoader 不看扩展名） |
| `addon.pure-loaders` | OBJLoader、MTLLoader、STLLoader、PLYLoader、PCDLoader、TGALoader、VOXLoader、FBXLoader、TTFLoader、FontLoader、IESLoader、USDZLoader | 纯 JS 解析，原样可用；FBX 内嵌贴图依赖 Blob 垫片，大图仍建议外置贴图；FontLoader、TextGeometry 在 r133 前在核心里 |
| `addon.controls` | OrbitControls、MapControls、TrackballControls、ArcballControls、TransformControls、DragControls | DouyinGamePlatform 已对齐字节端 touchend 空 changedTouches 兜底、补发 pointerout、setPointerCapture/releasePointerCapture/hasPointerCapture、getRootNode 以及高频 touchmove/pointermove 同帧合并节流；Feed 只能点按，拖动转视角只在详情页场景里开 |
| `addon.postprocessing` | EffectComposer 及 RenderPass、ShaderPass、OutputPass、UnrealBloomPass、SSAOPass、SAOPass、GTAOPass、SSRPass、BokehPass、OutlinePass、FilmPass、SMAAPass、TAARenderPass 等 | 能用，渲染目标的多重采样见 core.render-target-msaa；Feed 禁全屏后处理，详情页降分辨率（见 performance.md） |
| `addon.environments` | RoomEnvironment | 配合 PMREMGenerator 或 dy.platform.bakeEnvMap 一次性烘焙后释放生成器，原样可用 |
| `addon.pure-js` | utils、geometries、math、curves、modifiers、lines、helpers、animation、textures、lights、shaders、misc 里的纯 JS 工具 | 纯 JS，原样可用；objects/Sky.js 真机验证可用 |
| `global.text-encoder` | TextEncoder、TextDecoder | 适配层 DouyinGamePlatform 已内置完整 UTF-8 TextEncoder / TextDecoder 垫片，原样可用（无垫片兼容实现见 threejs-recipes.md#text-encoder） |
| `platform.baking` | dy.platform 烘焙工具（freezeStaticHierarchy、bakeEnvMap、bakeShadowMap、rebakeShadowMap、bakeCanvasTexture） | 适配层 DouyinGamePlatform 内置静态节点矩阵冻结、PMREM 环境贴图一次性烘焙、静态阴影单帧烘焙与离屏贴图缓存工具，原样可用（见 threejs-recipes.md#baking） |
| `platform.throttling` | dy.platform 节流与资源回收工具（createDirtyUpdater、createThrottledLoop、disposeHierarchy、dy.disposePlatform） | 适配层 DouyinGamePlatform 内置 HUD 脏标记间隔节流、帧率/前后台节流循环、高频触控同帧合并节流及切页资源回收工具，原样可用（见 threejs-recipes.md#throttling） |
