# Three.js API 替换做法

编码 agent 按 [r160 白名单](threejs-r160.md)里的条目改源码，具体写法看这里。每节的锚点就是条目的 `recipe`（`check --json` 的 `three.apis[].recipe`、错误和提醒 `fix` 里的 `threejs-recipes.md#…`）。Three.js 只能用 r160，下面凡是按版本分开写的，只看 r160（r138 起）的写法。最常用的改写已经写成函数放在参考工程的 [`recipes.js`](../../assets/threejs-r160-selftest/recipes.js)，在 iPhone 真机跑通，可以直接照抄。

改完不在本文件里打勾：由检查 agent 按 [threejs-adapt.md](threejs-adapt.md) 跑 `check` 和双场景自检确认。

## <a id="file-loader-body"></a>r136–r137 的 FileLoader 读 response.body

r136、r137 的 `FileLoader` 在环境有 `ReadableStream` 时，不判断 `response.body` 就调 `response.body.getReader()`；适配层的 `Response` 没有 `body`，所有走 `FileLoader` 的加载器（`GLTFLoader`、`OBJLoader`、`RGBELoader`、`AudioLoader`、`FontLoader` 等）都会报 `Cannot read properties of undefined (reading 'getReader')`。r138 起先判断 `response.body === undefined`，没有这个问题。

Three.js 只能用 r160：这两个版本按 [threejs-adapt.md「换成 r160」](threejs-adapt.md#换成-r160)直接换成 r160，r160 的 `FileLoader` 没有这个问题。

## <a id="msaa"></a>离屏多重采样

移动端 TBDR GPU 上，离屏渲染目标做多重采样容易帧缓冲不完整（叠加 `DepthTexture` 时最常见）或整帧卡住。

```js
// r138 起：所有离屏渲染目标 samples 写 0（省略就是 0）
const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });   // 原来 samples: 4
const composer = new EffectComposer(renderer, target);

// r125–r137：没有 samples 选项，多重采样靠 WebGLMultisampleRenderTarget
const target = new THREE.WebGLRenderTarget(w, h);   // 原来 new THREE.WebGLMultisampleRenderTarget(w, h)
```

`samples` 是变量、函数默认参数（`{ samples = 4 } = {}`）或对象简写时 `check` 认不出，改的时候顺着调用链查一遍。需要抗锯齿时在合成器最后加 FXAA：

```js
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
const fxaa = new ShaderPass(FXAAShader);
fxaa.material.uniforms.resolution.value.set(1 / (w * renderer.getPixelRatio()), 1 / (h * renderer.getPixelRatio()));
composer.addPass(fxaa);
```

## <a id="hidden-msaa"></a>Reflector、Refractor 与透射材质的多重采样

r138 起 `Reflector`、`Refractor`（`Water2` 内部用它们）默认 `multisample: 4`，显式关掉：

```js
const mirror = new Reflector(geometry, { textureWidth: 512, textureHeight: 512, multisample: 0 });
const refractor = new Refractor(geometry, { textureWidth: 512, textureHeight: 512, multisample: 0 });
```

透射材质（`MeshPhysicalMaterial` 的 `transmission > 0`）内部的渲染目标是 Three.js 自己建的，r138–r162 在 WebGL 2 下、r163 起固定 `samples: 4`，业务代码改不了。Feed 场景不用透射材质，玻璃感用 `transparent: true` 加低 `opacity`、`envMap` 高光代替；详情页确实需要时控制面数和分辨率。

## <a id="compile-async"></a>compileAsync 与首屏预热

r158 起才有 `renderer.compileAsync()`。它轮询 `KHR_parallel_shader_compile` 判断编译完成，部分真机永远不完成，首屏前 `await` 它会一直停在加载中。

```js
// 原来：await renderer.compileAsync(scene, camera); ready();
const ready = dy.deferFeedReady();
renderer.render(scene, camera);   // 首帧同步出画，着色器在这一帧编译
ready();
setTimeout(() => renderer.compile(detailScene, camera), 0);   // 要预热就在 ready() 之后同步 compile
```

同一处如果还有 `gl.fenceSync`/`clientWaitSync` 轮询等 GPU（`compat.webgl-fence-sync`），一起删掉。

## <a id="pixel-ratio"></a>像素比封顶

```js
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));   // 原来 setPixelRatio(window.devicePixelRatio)
```

`resize` 里、切场景时重设像素比的地方同样封顶；重场景详情页可再按帧率动态降到 1.5、1。

## <a id="alpha-to-coverage"></a>alphaToCoverage 改 alphaTest

```js
// 原来 new THREE.MeshStandardMaterial({ map, alphaToCoverage: true })
const leaves = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
```

阈值按贴图边缘调（0.3–0.6）。自定义 `ShaderMaterial` 里 `#ifdef ALPHA_TO_COVERAGE` 的分支一并去掉，改成 `if (diffuseColor.a < alphaTest) discard;`。

## <a id="image-bitmap"></a>ImageBitmapLoader 与 createImageBitmap

互动内容没有 `createImageBitmap`。`GLTFLoader` 发现没有它会自动用 `TextureLoader`，不用改；业务代码直接用的要改：

```js
// 原来 new THREE.ImageBitmapLoader().load(url, (bitmap) => { const t = new THREE.Texture(bitmap); … })
const texture = await new THREE.TextureLoader().loadAsync(url);
texture.flipY = false;   // 原来按 ImageBitmap（不翻转）对的 UV 保持不翻转
```

`createImageBitmap(blob)` 这类「字节 → 位图」的写法，改成直接用包内图片地址加载；只有字节时见 [Blob 地址](#blob-url)。

## <a id="positional-audio"></a>PositionalAudio 的远近效果

宿主没有 `PannerNode`，`PositionalAudio` 只会原样出声。需要远近效果时换成 `THREE.Audio`，按距离自己调音量（限频，别每帧写音量）：

```js
const sound = new THREE.Audio(listener);
sound.setBuffer(buffer);
const MAX_DISTANCE = 30;
let nextVolumeAt = 0;
function updateVolume(now) {
  if (now < nextVolumeAt) return;
  nextVolumeAt = now + 100;
  const d = camera.position.distanceTo(source.position);
  sound.setVolume(THREE.MathUtils.clamp(1 - d / MAX_DISTANCE, 0, 1));
}
```

## <a id="media-element-audio"></a>媒体元素音源

宿主不支持 `Audio.setMediaElementSource()` 和 `setMediaStreamSource()`。背景音乐直接用音频元素，在 Feed 可见时播放。

```js
const bgm = new Audio('assets/bgm.mp3');
bgm.loop = true;
bgm.volume = 0.6;
bgm.play().catch(console.warn);
```

要混进 Three.js 的音量控制时用 `AudioLoader` 解码后 `sound.setBuffer(buffer)`（长音乐解码后占内存大，优先用音频元素）。

## <a id="video-texture"></a>视频贴图改序列帧

互动内容没有视频元素，`VideoTexture` 一直是黑的。把视频抽帧拼成雪碧图，按时间切 `offset`：

```bash
ffmpeg -i clip.mp4 -vf "fps=12,scale=256:-1,tile=8x8" -frames:v 1 assets/clip-sheet.jpg
```

```js
const COLS = 8, ROWS = 8, FPS = 12;
const sheet = new THREE.TextureLoader().load('assets/clip-sheet.jpg');
sheet.repeat.set(1 / COLS, 1 / ROWS);
function updateFrame(t) {
  const frame = Math.floor(t * FPS) % (COLS * ROWS);
  sheet.offset.set((frame % COLS) / COLS, 1 - (Math.floor(frame / COLS) + 1) / ROWS);
}
```

长视频超过一张图的容量时分多张，只在详情页加载。

## <a id="webxr"></a>WebXR 入口

删掉 `VRButton`、`ARButton`、`XRButton` 和 `renderer.xr.enabled = true`；`renderer.setAnimationLoop` 照常用。

## <a id="reversed-depth"></a>reversedDepthBuffer

r180 起的 `reversedDepthBuffer: true` 要 `EXT_clip_control`，多数手机没有，会退回普通深度。去掉这个选项，远处闪烁（深度冲突）时把相机 `near` 调大、`far` 调小；不要换成 `logarithmicDepthBuffer`（写 `gl_FragDepth`，移动端关掉 Early-Z）。

## <a id="gltf-textures"></a>glTF 贴图外置

适配层 `DouyinGamePlatform` 已内置 `Blob` + `URL.createObjectURL` 临时文件/base64 兜底与内容去重缓存，小体积 `.glb` 内嵌 PNG/JPG 贴图可直接加载；但大体积或多贴图模型在首次解码时会额外带来 JS 内存与 I/O 峰值（`h5.glb-images` 仍会提醒）。大体积或多图模型建议导出为贴图单独存放的 `.gltf`：

```bash
npx @gltf-transform/cli copy model.glb model.gltf   # 写 .gltf 时几何体和贴图是单独文件
```

也可以在 Blender 导出时选「glTF Separate (.gltf + .bin + textures)」。加载地址改成 `.gltf`，贴图和它放在同一目录；贴图按 [resources.md](../resources.md) 压成 PNG/JPG。

## <a id="asset-extension"></a>不会打进包的素材扩展名

CLI 只把已知扩展名的素材复制进互动内容包（图片、音频、字体、`.json`、`.txt`、`.bin`、`.glb`、`.gltf`、`.hdr`、`.obj`、`.mtl` 等），`.fbx`、`.stl`、`.ply`、`.pcd`、`.vox`、`.tga`、`.dds`、`.ktx`、`.pvr`、`.ies`、`.cube`、`.usdz`、`.3mf`、`.dae`、`.drc` 不会出现在产物里，加载时找不到文件。加载器按内容解析、不看扩展名，改扩展名即可：

```bash
mv assets/robot.fbx assets/robot.fbx.bin      # 二进制
mv assets/scan.ply assets/scan.ply.txt        # 文本（ASCII PLY、PCD、STL）
```

```js
const robot = await new FBXLoader().loadAsync('assets/robot.fbx.bin');   // 原来 'assets/robot.fbx'
```

能转 glTF 的格式（FBX、DAE、3MF、USDZ）优先在 Blender 里转成贴图外置的 `.gltf`，体积和加载速度都更好。

## <a id="gltf-compression"></a>glTF 压缩扩展（Draco、Meshopt、KTX2、WebP）

Draco、KTX2 要在 Worker 里跑 WASM，Meshopt 解码器内联 WASM，真机都解不了；WebP、AVIF 贴图平台会删掉或解码不了（`three.gltf-extension`）。在电脑上解压后重新导出（示例脚本，按工程装的 gltf-transform 版本核对 API）：

```js
// tools/decompress-gltf.mjs
// npm i -D @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions draco3dgltf meshoptimizer sharp
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const [input, output] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'meshopt.decoder': MeshoptDecoder,
});
const doc = await io.read(input);   // 读入时解码 Draco、Meshopt
const drop = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'EXT_texture_webp', 'EXT_texture_avif'];
for (const ext of doc.getRoot().listExtensionsUsed()) if (drop.includes(ext.extensionName)) ext.dispose();
await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'png' }));   // WebP、AVIF 贴图转 PNG
await io.write(output, doc);   // 输出 .gltf 时贴图外置
```

KTX2（`KHR_texture_basisu`）贴图要先用 KTX-Software（`ktx extract`）解成 PNG，再替换引用。要压体积用 `npx @gltf-transform/cli quantize in.gltf out.gltf`（`KHR_mesh_quantization`，Three.js 原生支持，不需要解码器）。代码里删掉 `setDRACOLoader`、`setKTX2Loader`、`setMeshoptDecoder` 和对应的解码器目录。只有压缩版模型、没有工具时，先问用户要未压缩的源模型。

## <a id="hdr"></a>HDR、EXR、UltraHDR 环境贴图

`.hdr` 可以用：平台会删掉 `.hdr`，CLI 打包时自动改存成同名 `.bin`，运行时按原地址读。4K HDR 在手机上内存和体积都太大，降到 1K：

```bash
magick sky_4k.hdr -resize 1024x512 sky_1k.hdr   # ImageMagick 支持 Radiance HDR
magick sky.exr sky.hdr                           # .exr 改成 .hdr（.exr 没有自动改存）
```

```js
// r180 前用 RGBELoader，r180 起改名 HDRLoader（旧名还能用）
const env = await new RGBELoader().loadAsync('assets/sky_1k.hdr');
env.mapping = THREE.EquirectangularReflectionMapping;
scene.environment = env;
```

`UltraHDRLoader`（r170 起）要 Blob 和 `createImageBitmap`，改成 `.hdr` 或 JPG 天空；只要背景不要反射时，JPG 等距柱状图加 `scene.background` 最省。

## <a id="compressed-textures"></a>GPU 压缩贴图

DDS（S3TC）手机基本没有，PVRTC 只有 iOS，ASTC/ETC2 看机型。统一用 PNG/JPG；确实要压显存时按扩展准备两套：

```js
const astc = renderer.extensions.has('WEBGL_compressed_texture_astc');
const url = astc ? 'assets/terrain.astc.ktx' : 'assets/terrain.etc2.ktx';
```

## <a id="dom-parser"></a>依赖 DOMParser 的加载器

适配层 `DouyinGamePlatform` 已内置轻量 XML/SVG `DOMParser`（参考 `three-platformize` XML 解析器，支持 `documentElement`、`childNodes`、`getAttribute`、`getElementsByTagName`、`style` 代理），因此标准简单的 `SVGLoader`、`ColladaLoader`、`3MFLoader` 已可直接解析基础 XML。

但复杂嵌套 SVG/滤镜或大体积 XML 仍有运行时解析耗时与兼容限制，且 `LottieLoader`（依赖浏览器完整 DOM）与 `MaterialXLoader`（依赖节点材质 `nodes/`）依然不支持。推荐构建前离线预烘焙：

- Collada、3MF：优先用 Blender 打开后导出贴图外置的 glTF，加载更快、体积更小。
- 复杂 SVG：构建前在 Node 里用 XML 解析库给 `SVGLoader` 提供 `DOMParser`，把路径预先烘焙成 Shape JSON（或直接栅格化成 PNG），省去运行时解析开销：

```js
// tools/svg-to-shapes.mjs：npm i -D three @xmldom/xmldom
import { readFileSync, writeFileSync } from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
globalThis.DOMParser = DOMParser;
const data = new SVGLoader().parse(readFileSync(process.argv[2], 'utf8'));
const shapes = data.paths.flatMap((path) => SVGLoader.createShapes(path).map((shape) => ({ color: path.color.getHex(), shape: shape.toJSON() })));
writeFileSync(process.argv[3], JSON.stringify(shapes));
```

```js
// 运行时
const shapes = await (await fetch('assets/logo.shapes.json')).json();
for (const { color, shape } of shapes) {
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape().fromJSON(shape)), new THREE.MeshBasicMaterial({ color }));
  group.add(mesh);
}
```

- Lottie：导出成序列帧，按 [视频贴图改序列帧](#video-texture) 播。
- MaterialX：在建模工具中烘焙为标准 PBR 贴图后使用 `MeshStandardMaterial`。

## <a id="controls-feed"></a>拖动类控制只放详情页

`OrbitControls`、`MapControls`、`TrackballControls`、`ArcballControls`、`TransformControls`、`DragControls` 开箱可用：`DouyinGamePlatform` 已对齐字节端 `touchend` 空 `changedTouches` 兜底、补发 `pointerout`、`setPointerCapture`/`releasePointerCapture`/`hasPointerCapture`、`getRootNode`，并对高频 `touchmove`/`pointermove` 做同帧合并节流，业务无需再手写触摸转指针补丁。

但 Feed 只能点按：Feed 场景保持固定视角，控制器在详情页场景 `mount` 时创建，`unmount` 时 `dispose()`，切页时一并清理场景资源（[threejs.md](threejs.md)「点按」）：

```js
// scenes/detail.js
let controls;
export function createScene() {
  return {
    mount(app) { controls = new OrbitControls(app.camera, app.renderer.domElement); controls.enableDamping = true; },
    unmount() {
      controls?.dispose();
      controls = null;
      // 仅清理当前场景 scope: 'scene' 的临时资源（Blob、贴图/更新器缓存）；
      // 跨 Feed/详情共享的环境贴图、HUD 纹理与更新器须在创建时传 { scope: 'global' }。
      dy.disposePlatform?.({ sceneOnly: true });
    },
    update() { controls?.update(); },
  };
}
```

> 生命周期契约（`scope: 'scene' | 'global'`）：`dy.disposePlatform({ sceneOnly: true })` 会回收所有 `scope: 'scene'` 的缓存与回调；`bakeEnvMap`、`bakeCanvasTexture`、`createDirtyUpdater`、`createObjectURL` 与 `onDispose` 默认均为 `'scene'`，跨场景共享资源必须显式传 `{ scope: 'global' }`；`createThrottledLoop` 默认为 `'global'`（切页不中断主渲染循环，私有场景循环可传 `{ scope: 'scene' }`）。
> 共享烘焙贴图保护：垫片 `disposeHierarchy(node)` 默认跳过销毁由 `bakeEnvMap` / `bakeCanvasTexture` 以 `{ scope: 'global' }` 创建的全局烘焙贴图，避免切页误伤共享材质；对非平台管理的共享贴图，业务侧仍应在切页销毁子树前先解绑引用；整页真正卸载（`pagehide` 且 `!event.persisted`）时再调 `dy.disposePlatform?.({ sceneOnly: false })` 统一释放全部全局缓存。**绝不可在 `visibilitychange` / `blur` / `dy.onLifecycleChange({ visible: false })` 或无保护的 `pagehide` 中销毁 `WebGLRenderer`**：真机抖音 Feed↔详情切页、划走保活和弹窗遮挡都会反复触发隐藏与恢复，提前销毁渲染器会导致切回后永久黑屏。

## <a id="pointer-lock"></a>指针锁定改拖动转视角

互动内容没有指针锁定，`requestPointerLock()` 不生效、`pointerLockElement` 一直是 `null`，靠锁定状态转视角的代码永远不动。改成拖动转视角，只在详情页场景启用：

```js
// 替换 PointerLockControls；其余用到 controls.getObject() 的地方改成 camera
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const SPEED = 0.004, LIMIT = Math.PI / 2 - 0.01;
let dragId = null, lastX = 0, lastY = 0;
function onDown(e) { if (dragId === null) { dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; } }
function onMove(e) {
  if (e.pointerId !== dragId) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  euler.setFromQuaternion(camera.quaternion);
  euler.y -= dx * SPEED;
  euler.x = THREE.MathUtils.clamp(euler.x - dy * SPEED, -LIMIT, LIMIT);
  camera.quaternion.setFromEuler(euler);
}
function onUp(e) { if (e.pointerId === dragId) dragId = null; }
const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', onUp);
```

原来 `controls.lock()`、`pointerlockchange`、`document.pointerLockElement === canvas`、`controls.isLocked` 控制「开始游戏」「暂停」的判断，改成详情页场景挂载后就进入可操作状态、切后台暂停。移动（WASD）改成虚拟摇杆，见下一节。

## <a id="keyboard-controls"></a>键盘、手柄改点按和虚拟摇杆

`FirstPersonControls`、`FlyControls` 靠键盘移动，`navigator.getGamepads()` 返回空数组。Feed 把关键动作做成可点的按钮；详情页加虚拟摇杆（左下角拖动区域给出方向）：

```js
const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };   // x、y 在 -1..1
const RADIUS = 60;
canvas.addEventListener('pointerdown', (e) => {
  if (stick.id === null && e.clientX < innerWidth / 2 && e.clientY > innerHeight / 2) {
    stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY;
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick.id) return;
  stick.x = THREE.MathUtils.clamp((e.clientX - stick.x0) / RADIUS, -1, 1);
  stick.y = THREE.MathUtils.clamp((e.clientY - stick.y0) / RADIUS, -1, 1);
});
const release = (e) => { if (e.pointerId === stick.id) Object.assign(stick, { id: null, x: 0, y: 0 }); };
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
// 每帧：原来读 keys.KeyW / keys.KeyD 的地方改读 -stick.y / stick.x
```

摇杆和转视角都用拖动时，左半屏给摇杆、右半屏给视角；摇杆底座和手柄画在 HUD 上，命中区不小于 88×88。

## <a id="css2d"></a>CSS2D、CSS3D 标签改 Sprite

`CSS2DRenderer`、`CSS3DRenderer`、`SVGRenderer`、`HTMLMesh` 靠 HTML 元素显示，互动内容只显示画布。标签画进 `CanvasTexture` 做成 `Sprite`：

```js
function makeLabel(text, height = 0.5) {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  const font = '48px ' + labelFont;   // 和 HUD 用同一套字体
  g.font = font;
  canvas.width = Math.ceil(g.measureText(text).width) + 24;
  canvas.height = 64;
  g.font = font;   // 改尺寸会重置画笔状态，重新设一次
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, 12, 32);
  const map = new THREE.CanvasTexture(canvas);
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  map.colorSpace = THREE.SRGBColorSpace;   // r152 前写 map.encoding = THREE.sRGBEncoding
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true }));
  sprite.scale.set(height * canvas.width / canvas.height, height, 1);
  return sprite;
}
```

原来 `label.element.textContent = …` 的更新改成文字变了才重画画布并设 `map.needsUpdate = true`。`CSS3DObject` 的面板改成 `PlaneGeometry` 加 `CanvasTexture`。

## <a id="debug-panels"></a>调试面板

`lil-gui`、`stats.js` 是 HTML 元素，真机上不显示。发布前删掉引入和调用；调参用的数值写死成最终值。

## <a id="exporters"></a>导出器

`GLTFExporter`、`OBJExporter` 等导出要 `FileReader`、Blob 下载，互动内容不能保存文件。删掉导出功能；要跨次保留的进度用 [dy 云存档](../dy.md)。

## <a id="physics"></a>WASM 物理引擎

`AmmoPhysics`、`RapierPhysics`、`JoltPhysics` 从 CDN 动态加载 WASM，`@dimforge/rapier3d-compat` 内联 Base64 WASM（`compat.wasm-inline`），真机都起不来。轻量碰撞改纯 JS（`cannon-es`、自己写包围盒、高度图、射线检测）；必须用 WASM 时把独立 `.wasm` 文件放进 `detail/assets/`，在 `ready()` 之后 `fetch` 加 `WebAssembly.instantiate` 加载，失败要能退回无物理的玩法。

## <a id="gpgpu"></a>GPUComputationRenderer 的浮点支持

浮点渲染目标要 `EXT_color_buffer_float`，个别机型没有。检查初始化结果并降级：

```js
gpuCompute.setDataType(THREE.HalfFloatType);   // 半浮点支持面更广
const error = gpuCompute.init();
if (error !== null) useCpuFallback();          // 粒子数降一档用 CPU 更新，或关掉这个效果
```

## <a id="webgpu"></a>WebGPU、TSL

互动内容没有 WebGPU。`three/webgpu`、`three/tsl`、`WebGPURenderer`、节点材质按 [WebGPU → Three.js 迁移](../convert.md#webgpu--threejs-迁移) 改成 `WebGLRenderer`（WebGL 2）和 `ShaderMaterial`。

## <a id="blob-url"></a>Blob 地址

适配层 `DouyinGamePlatform` 已实现 `Blob`（含 `image/jpg` → `image/jpeg` 归一化）与 `URL.createObjectURL` / `URL.revokeObjectURL`（临时文件/base64 兜底、内容指纹去重与自动回收）。按用途区分边界：

- 图片、小体积 glb 内嵌贴图：可直接借助垫片加载，使用完毕仍建议及时调用 `URL.revokeObjectURL(url)` 释放缓存；大体积或多图模型优先做 [glTF 贴图外置](#gltf-textures) 以减少内存峰值。
- 手头只有图片字节、且希望不经过临时文件时，也可以直接转成 `data:` 地址交给 `TextureLoader`：

```js
function bytesToDataURL(bytes, type) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return 'data:' + type + ';base64,' + btoa(binary);
}
const texture = await new THREE.TextureLoader().loadAsync(bytesToDataURL(bytes, 'image/png'));
```

- `new Worker(URL.createObjectURL(blob))`：不支持，见 [Worker 改主线程分帧](#worker)。
- 动态脚本执行、文件下载、导出、截图保存：不支持，删掉相关逻辑。

## <a id="offscreen-canvas"></a>OffscreenCanvas

互动内容没有 `OffscreenCanvas`，`new OffscreenCanvas()` 拿到空对象。改成离屏画布元素：

```js
// 原来 const canvas = new OffscreenCanvas(w, h);
const canvas = document.createElement('canvas');
canvas.width = w;
canvas.height = h;
```

`typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(…) : document.createElement('canvas')` 这类写法，适配层给的 `OffscreenCanvas` 是空类型、`typeof` 判断照样成立，直接改成只走 `document.createElement('canvas')`。`transferToImageBitmap()` 改成直接拿画布做 `CanvasTexture` 的源。

## <a id="network"></a>联网改成包内资源

互动内容不允许联网，运行时的网络请求一律不能用，不在白名单里。按用途改：

- 远程素材（`https://…` 的模型、贴图、HDR、音频、字体）：下载到工程里，用相对路径加载。`loader.setPath('https://cdn…/')`、`setResourcePath`、`setDecoderPath`、`setTranscoderPath` 同样改成包内路径（解码器本身多半也用不了，见 [glTF 压缩扩展](#gltf-compression)）。
- 字体：放进工程，用 `FontFace` 或 `dy.loadFont` 加载包内文件，不引用站外样式。
- 接口、在线配置、排行榜、联机（`fetch`、`XMLHttpRequest`、`WebSocket`、`EventSource`、Socket.IO）：去掉，或者改成本地实现；跨次进度用 [dy 云存档](../dy.md)。原玩法离不开联网时先问用户。
- 远程 `import('https://…')`：把模块放进工程静态引入（`check` 打包时会把 importmap 里的 CDN 模块打进包，运行时不再联网）。

```js
// 原来 new GLTFLoader().setPath('https://cdn.example.com/models/').load('ship.glb', …)
const ship = await new GLTFLoader().loadAsync('assets/models/ship.gltf');
```

## <a id="worker"></a>Worker 改主线程分帧

互动内容没有 Worker，`new Worker()` 拿到空对象，`postMessage` 报错。能离线算的（光照烘焙、寻路网格、地形）在电脑上算好存进包里；必须运行时算的，挪到主线程分批做，放在 `ready()` 之后：

```js
function runChunked(total, perSlice, work) {
  return new Promise((resolve) => {
    let i = 0;
    (function slice() {
      const end = Math.min(total, i + perSlice);
      for (; i < end; i++) work(i);
      if (i < total) setTimeout(slice, 0);
      else resolve();
    })();
  });
}
// 原来 worker.postMessage(job); worker.onmessage = (e) => apply(e.data);
setTimeout(() => runChunked(jobs.length, 50, (i) => apply(compute(jobs[i]))), 0);
```

`perSlice` 按真机每批不超过 8 ms 调。原来 `try { new Worker(…) } catch { 主线程算 }` 这种退路也要改：空对象不会在构造时抛错，退路走不到，直接走主线程那支。

## <a id="text-encoder"></a>TextEncoder

适配层 `DouyinGamePlatform` 已内置完整 UTF-8 `TextEncoder` / `TextDecoder` 垫片，打包产物里 `new TextEncoder().encode(str)` 与 `new TextDecoder().decode(bytes)` 可原样使用，无需每个互动内容手写替代实现。

若代码需要在无垫片环境单独运行，可保留以下兼容回退：

```js
function utf8Encode(text) {
  if (typeof TextEncoder === 'function') {
    const encoded = new TextEncoder().encode(text);
    if (encoded instanceof Uint8Array) return encoded;
  }
  const s = unescape(encodeURIComponent(text));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
```

## <a id="baking"></a>烘焙（光照、环境、静态几何与贴图）

移动端 CPU 矩阵遍历、实时环境滤波、动态阴影与零散 DrawCall 开销大。把不随帧变化的计算前置到初始化或离线阶段完成，帧循环里只更新真正运动的对象。

### 1. 静态节点矩阵冻结

对背景板、固定装饰环、地形、建筑等位置和缩放不再变化的子树，初始化完成后调用 `dy.platform.freezeStaticHierarchy(staticRoot)`（执行一次 `updateMatrixWorld(true)` 并关闭子树 `matrixAutoUpdate`）。纯浏览器环境下做可选链回退：

```js
function freezeStatic(root) {
  if (typeof dy !== 'undefined' && dy.platform?.freezeStaticHierarchy) {
    dy.platform.freezeStaticHierarchy(root);
    return;
  }
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj.userData && obj.userData.dynamic) return;
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
  });
}
```

仅冻结静态子树，保持角色、旋转光球等运动对象 `matrixAutoUpdate = true`（动态子节点也可标 `obj.userData.dynamic = true`，垫片与回退实现都会自动跳过）。如果偶发需要修改已冻结节点的变换，修改后手动补一次 `obj.updateMatrix()`（或 `obj.updateMatrixWorld(true)`）。

### 2. 环境贴图一次性烘焙

优先调用 `dy.platform.bakeEnvMap(renderer, envSource, { PMREMGenerator: THREE.PMREMGenerator, scope: 'global' })`（内置按 renderer + source 缓存，烘焙完成后自动释放 `PMREMGenerator`）；ES Module 工程没有全局 `THREE`，需显式传入 `PMREMGenerator` 构造器，绝不在帧循环中重建。

注意 `scope: 'scene' | 'global'` 语义：`bakeEnvMap` 默认 `scope: 'scene'`，会在切离详情页执行 `dy.disposePlatform({ sceneOnly: true })` 时被自动释放；**跨 Feed 与详情页共享的全局环境贴图必须显式传 `scope: 'global'`**，仅属详情页的环境贴图保留默认 `'scene'` 即可：

```js
let envMap;
if (typeof dy !== 'undefined' && dy.platform?.bakeEnvMap) {
  envMap = dy.platform.bakeEnvMap(renderer, envSource, {
    PMREMGenerator: THREE.PMREMGenerator,
    scope: 'global', // 跨场景共享环境贴图必须标 global；仅详情页使用可省略（默认 scene）
  });
} else {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = envSource.isScene
    ? pmrem.fromScene(envSource, 0.04)
    : pmrem.fromEquirectangular(envSource);
  envMap = rt.texture;
  pmrem.dispose();
}
scene.environment = envMap;
```

垫片 `disposeHierarchy(node)` 已内置保护，默认跳过销毁 `{ scope: 'global' }` 的烘焙环境贴图（整页退出调 `dy.disposePlatform?.({ sceneOnly: false })` 时统一释放）；业务侧仍建议通过 `scene.environment` 共享环境贴图，避免在单场景材质上硬绑未托管的共享纹理。

### 3. 静态阴影单帧烘焙

- Feed 场景不开启实时阴影贴图，用低开销假阴影圆片（Blob Shadow，径向渐变 `PlaneGeometry`）或静态贴图替代。
- 详情页静态底图与固定光源使用 `dy.platform.bakeShadowMap(renderer)`（关闭 `shadowMap.autoUpdate` 并只触发单帧渲染）；仅当静态物体移动或开关灯时调用 `dy.platform.rebakeShadowMap(renderer)` 重烘一帧：

```js
renderer.shadowMap.enabled = true;
if (typeof dy !== 'undefined' && dy.platform?.bakeShadowMap) {
  dy.platform.bakeShadowMap(renderer);
} else {
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}

function onStaticSceneChanged() {
  if (typeof dy !== 'undefined' && dy.platform?.rebakeShadowMap) {
    dy.platform.rebakeShadowMap(renderer);
  } else {
    renderer.shadowMap.needsUpdate = true;
  }
}
```

### 4. 静态几何体合批与离线预烘焙

- 同材质静态装饰用 `mergeGeometries`（`three/addons/utils/BufferGeometryUtils.js`）合并成单 `Mesh`，重复道具用 `InstancedMesh` 合批降 DrawCall。
- 光照贴图（Lightmap / AO）、复杂 SVG 转 Shape JSON（见 [#dom-parser](#dom-parser)）、寻路网格与地形高度图在构建前离线预烘焙，运行时直接读取。

### 5. 静态 HUD / 卡片贴图烘焙缓存

按钮底框、徽章、静态说明卡片等复用型 2D 离屏纹理，使用 `dy.platform.bakeCanvasTexture(key, w, h, drawFn, options)` 按 key 烘焙缓存（`drawFn` 签名为 `(ctx, canvas, w, h)`，ES Module 工程通过 `createTexture` 或 `CanvasTexture` 构造纹理并关 `generateMipmaps`），避免重复建画布和反复上传。

同样注意 `scope`：默认 `scope: 'scene'` 会在切页执行 `dy.disposePlatform({ sceneOnly: true })` 时销毁纹理；**跨场景复用的全局贴图必须传 `scope: 'global'`**，仅属详情页的临时卡片贴图保留默认 `'scene'` 由切页自动回收：

```js
const cardTex = typeof dy !== 'undefined' && dy.platform?.bakeCanvasTexture
  ? dy.platform.bakeCanvasTexture('panel-bg', 512, 160, (ctx, _canvas, w, h) => {
      ctx.fillStyle = '#263c73';
      ctx.fillRect(0, 0, w, h);
    }, {
      scope: 'global', // 跨场景复用贴图必须标 global；仅详情页使用可省略（默认 scene）
      returnTexture: true,
      createTexture(canvas) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        return tex;
      },
    })
  : fallbackCanvasTexture(512, 160);
```

垫片 `disposeHierarchy(node)` 默认跳过销毁由 `bakeCanvasTexture` 以 `{ scope: 'global' }` 创建的全局贴图，切页销毁场景网格不会误伤共享贴图；若业务存在非平台管理的共享贴图，切页销毁子树前应先解绑引用，整页真正卸载（`pagehide` 且 `!event.persisted`）时再调用 `dy.disposePlatform?.({ sceneOnly: false })` 统一释放。

## <a id="throttling"></a>节流（帧率、触控、HUD 上传与物理/AI）

把高刷输入、全屏 HUD 纹理上传、帧率上限与重逻辑计算纳入明确预算，防止移动端带宽打满、热降频和卡顿雪崩。

### 1. 高频触控合并节流

- 运行时垫片 `DouyinGamePlatform.dispatchTouchEvent` 默认对 120Hz / 240Hz 的 `touchmove` / `pointermove` 做 16ms 级尾触发合并（`down` / `up` / `cancel` 永不丢弃）。
- 业务侧禁止在 `pointermove` 回调里直接执行全场景 `Raycaster`：事件回调只写入最新坐标并置脏标记，在 `requestAnimationFrame` 中每帧最多计算一次：

```js
let dragDirty = false;
const dragUv = { x: 0, y: 0 };

canvas.addEventListener('pointermove', (e) => {
  const uv = pointerToCanvasUV(e, canvas);
  if (!uv) return;
  dragUv.x = uv.x;
  dragUv.y = uv.y;
  dragDirty = true;
});

function updateDragPick() {
  if (!dragDirty) return;
  dragDirty = false;
  raycastAt(dragUv.x, dragUv.y); // 每帧最多算一次
}
```

### 2. HUD `CanvasTexture` 脏标记 + 间隔节流

- 使用 `dy.platform.createDirtyUpdater(fn, 80, { scope: 'global' })` 做脏标记（对入参浅比较，内容未变直接跳过重绘与 `texture.needsUpdate = true` 上传）与最小间隔（66–100ms）尾触发节流；返回对象提供 `update(nextValue)`、`flush()`、`cancel()`、`dispose()`，在场景切换、结算、字体就绪等关键状态变化时可立即 `flush()`。
- **生命周期 `scope` 约定**：`createDirtyUpdater` 默认 `scope: 'scene'`；**跨 Feed 与详情页共用的全局 HUD 更新器必须传 `{ scope: 'global' }`**，避免切离详情页执行 `dy.disposePlatform({ sceneOnly: true })` 时被取消；仅属详情页局部面板的更新器保留默认 `'scene'` 即可自动清理：

```js
const hudUpdater = typeof dy !== 'undefined' && dy.platform?.createDirtyUpdater
  ? dy.platform.createDirtyUpdater(({ label, message }) => {
      paintHud(label, message);
    }, 80, { scope: 'global' }) // 全局 HUD 必须标 global；仅详情页局部面板可省略（默认 scene）
  : { update: ({ label, message }) => paintHud(label, message), flush() {}, dispose() {} };

hudUpdater.update({ label, message }); // 内容未变跳过；80ms 内合并尾触发
```

- 虚拟摇杆底座与手柄等拖动期高频移动的控件，直接用 `RingGeometry` / `CircleGeometry` 轻量 3D 网格放在叠层 `hudScene` 中更新坐标，做到拖动期间零纹理上传。

### 3. 帧率与前后台节流

- 使用 `dy.platform.createThrottledLoop(tick, { maxFps: 60, hiddenPause: true, maxDt: 0.05 })`，Feed 场景可通过 `loop.setMaxFps(30)` 降帧省电、切详情页恢复 `loop.setMaxFps(60)`；也可配合 `dy.platform.setFrameThrottle({ maxFps: 60, hiddenPause: true, maxDt: 0.05 })` 或手工 `dy.setPreferredFramesPerSecond(60)` + 切后台停帧 + 回前台重置 `last` 并钳位 `dt <= 0.05`。
- **生命周期 `scope` 约定**：`createThrottledLoop` 默认 `scope: 'global'`，切离详情页调用 `dy.disposePlatform({ sceneOnly: true })` 不会中断主渲染循环；如果创建的是仅属详情页的私有场景循环，传 `{ scope: 'scene' }` 即可在切页时自动停止：

```js
const loop = typeof dy !== 'undefined' && dy.platform?.createThrottledLoop
  ? dy.platform.createThrottledLoop((dt, now) => {
      scene.update(dt, now);
      renderer.render(world, camera);
    }, { maxFps: 60, hiddenPause: true, maxDt: 0.05, scope: 'global' }) // 默认即 global；私有场景循环传 scope: 'scene'
  : createManualLoop();
loop.start();
// 切回 Feed 时降帧省电，进详情页恢复：
// loop.setMaxFps(sceneName === 'feed' ? 30 : 60);
```

- 渲染像素比始终封顶 `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))`。
- 若连续多帧（例如 30 帧）耗时超标（> 25ms），动态降一档像素比（2 → 1.5 → 1）或关闭非核心后处理。

### 4. 物理、AI、音频与云存档节流

- **物理**：使用固定步长累加器并限制单帧最大子步（如 `maxSubSteps = 2`），避免卡顿后物理步数暴涨引发死亡螺旋：

```js
const FIXED_DT = 1 / 60;
const MAX_SUB_STEPS = 2;
let accumulator = 0;

function stepPhysics(dt) {
  accumulator = Math.min(accumulator + Math.min(dt, 0.05), FIXED_DT * MAX_SUB_STEPS);
  let steps = 0;
  while (accumulator >= FIXED_DT && steps < MAX_SUB_STEPS) {
    world.step(FIXED_DT);
    accumulator -= FIXED_DT;
    steps++;
  }
}
```

- **AI / 大规模寻路**：按时间片分帧执行（单帧预算 ≤ 4–6ms，参考 [#worker](#worker) 的 `runChunked`）。
- **音频**：`PositionalAudio` 替代实现按距离更新音量时限制 100ms 节流（见 [#positional-audio](#positional-audio)）。
- **云存档**：对 `dy.saveArchive` 做防抖节流（合并高频写入，例如 10000ms 内合并为一次；关卡结算与切后台时立即落盘）。
