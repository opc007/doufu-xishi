# Three.js 模板与转换

新建 Three.js 互动内容时，用 `douyin-interact-bridge-cli template <空目录> --engine threejs` 生成「光球归位」（Three.js 固定 r160，文件在 `vendor/three`，不用 npm 安装），再运行 `check`、[无头自检](../preview-selftest.md)和 `pack`。模板已配置 `detailEntry`。Feed 运行所需的 Three.js 代码留在主包，首屏上报后预加载 `detail` 分包，切到详情时读取关卡并挂载玩法。

转换已有 Three.js 网页互动内容时，`check` 从 `index.html` 打包脚本和依赖（带 Three.js Tree-Shaking 与 WebGL 扩展归一化补丁），加上基于 `three-platformize` 分层架构的适配层（`DouyinGamePlatform` / `PlatformManager`），生成以 `game.js` 为入口的互动内容产物。整体流程见 [convert.md](../convert.md)。Three.js 只能用 r160：`check --json` 全工程扫 Three.js，版本不是 r160、用链接引用、用了 r160 里没有或白名单之外的 API 都报错，`three` 报告列出用到的每组 API 在 [r160 白名单](threejs-r160.md) 里的状态。适配层已内置常规图片/GLB `Blob` URL、`TextEncoder`/`TextDecoder`、轻量 XML `DOMParser`、触控指针转发及烘焙/节流工具；其余白名单要求与烘焙/节流改造按 [Three.js 适配](threejs-adapt.md) 4 步闭环完成。真机与验收常见单点问题（如切详情页黑屏、云存档解包、共享贴图误回收、HUD 裁切等）直接查 [Three.js 单点 Badcase 解决方案](threejs-badcases.md)。

## 产物标准

| 项目 | 要求 | check 不满足时 |
|---|---|---|
| 入口 | 根目录的 `index.html`，里面有脚本 | 错误 `h5.no-script` |
| three.js | 固定 `three@0.160.1`（r160），文件放进工程本地（如 `vendor/three/`），importmap / `import` 指向本地相对路径，不允许外链 | 错误 `three.version`、`three.remote` |
| 本地脚本 | `index.html` 和 `import` 引用的脚本都在工程里，路径用相对路径 | 错误 `h5.script-missing`、`h5.convert` |
| 画面 | 只有一块画布：渲染器建的那一块。界面文字和按钮画在画布里（如 CanvasTexture），不用 HTML 元素 | 提醒 `h5.dom-content`、`h5.canvases` |
| 方向 | 默认竖屏：`<meta name="openplay-orientation" content="portrait">`；横屏用 `landscape`，可用 `openplay.json.feedOrientation` 单独声明 Feed 方向 | 没写时提醒 `h5.orientation` |
| 场景 | Feed 场景写在 `scenes/feed.js`，详情页场景写在 `scenes/detail.js`，`main.js` 按宿主场景用 `import()` 加载 | 不查，自己确认 |
| 操作 | Feed 里只用点按：`pointerdown`、`pointerup` 或 `touchstart` 系列 | 只找到键盘操作时提醒 `common.keyboard-only` |
| 留边 | 按钮、文字和命中区按当前安全区布局（见 [container.md](../container.md)「安全区」） | 不查，自己确认 |
| 首屏 | 同步初始化取 Ready 回调，渲染出首场景并接好点按后调用 | 首屏就绪检查失败时无头自检不通过 |
| 素材 | 相对路径；小体积 glb 内嵌贴图已由适配层 Blob 垫片兜底，大体积或多图模型建议导出为贴图外置的 `.gltf` + PNG/JPG | 内嵌时提醒 `h5.glb-images` |
| 字体 | 字体文件放进工程，用 `FontFace` 加载；不引用站外样式和字体 | 提醒 `h5.remote-css` |
| 不能用 | Worker、视频元素、指针锁定、非图片类 Blob（Worker/下载）、内联 Base64 WASM | 提醒/错误 |
| 烘焙与节流 | 静态节点矩阵冻结、PMREM/静态阴影一次性烘焙、HUD 内容去重与间隔节流、触控合帧与帧率/物理节流、切页显存回收 | 见 [烘焙](threejs-recipes.md#baking)、[节流](threejs-recipes.md#throttling) |
| 大小 | 要处理的文件不超过 1 GB。按[首屏与后续资源](../dy-interactive.md#首屏与后续资源)放置素材，核对[包体限制](../checklist.md#最终产物) | 错误 `common.size`、`package.zip-expanded-limit`、`common.zip-size` |
| SDK | `douyin-interact-bridge-sdk.js` 放在 `index.html` 旁边，在互动内容脚本之前 `<script src="douyin-interact-bridge-sdk.js"></script>`，用全局 `dy`；互动内容里没有宿主的 `tt` | 脚本里还在用旧的 `openplay` 时提醒 `h5.legacy-sdk` |

<why>互动内容容器里没有网页：没有 HTML 元素、没有 CSS、没有浏览器的 Worker 和视频。适配层只补出互动内容常用的那部分（一块屏幕画布、WebGL、图片、声音、存储、网络、触摸事件），所以画面和界面要全部画在画布里。</why>

## 入口和 SDK

改完的 `index.html` 大致是这样（Three.js 固定 r160 本地路径，不走 CDN 外链）：

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="openplay-orientation" content="portrait">
<title>互动内容名</title>
<style>html,body{margin:0;height:100%;overflow:hidden;touch-action:none}canvas{display:block;width:100%;height:100%}</style>
<script type="importmap">{"imports": {"three": "./vendor/three/build/three.module.js", "three/addons/": "./vendor/three/examples/jsm/"}}</script>
<script src="douyin-interact-bridge-sdk.js"></script>
</head>
<body>
<script type="module" src="main.js"></script>
</body>
</html>
```

工程里没有 `douyin-interact-bridge-sdk.js` 时：用 `douyin-interact-bridge-cli template <临时目录>` 生成参考模板，把它的 `douyin-interact-bridge-sdk.js`（和编辑器提示用的 `.dy/`）拷过来。中文字体同样可以从参考模板的 `fonts/` 拷。原工程里用了 `tt.xxx` 或旧的 `openplay.xxx` 的，改成浏览器写法或 `dy` 的接口（[sdk.md](../sdk.md)）：互动内容里的 `tt` 是 `undefined`。

## 改写要点

### 两个场景文件

Feed 场景和详情页场景必须拆成两个文件（[container.md](../container.md)「两个场景文件」），和 Canvas 2D 的参考模板一个结构：

```
main.js            渲染器、相机、灯光、共用的模型和进度只建一次；按 dy.onLifecycleChange() 给的场景用 import() 加载场景；安全区、Ready
scenes/feed.js     Feed 场景：固定视角，只用点按（Raycaster 点物体、点界面按钮）
scenes/detail.js   详情页场景：完整玩法，安全区里可以拖动转视角（OrbitControls）、虚拟摇杆
```

每个场景文件导出 `createScene()`，返回 `mount(app)`、`unmount()`、`update(dt)`、`onPointer(type, p, e)`；`main.js` 把渲染器、相机和共享状态放在 `app` 里交给它，只把输入转给当前场景。场景切换、加载中又切走、Ready 只调一次的写法，照 `template` 生成的参考模板的 `main.js`。详情页场景 `unmount` 时把 `OrbitControls` `dispose()` 掉、清掉进行中的触点，切回 Feed 就只剩点按。

### 画面和尺寸

渲染器自己建画布（或接管 `index.html` 里的首块画布），第一块画布是屏幕画布。以下是随窗口变化调整尺寸的示例：

```js
const renderer = new WebGLRenderer({ canvas });
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
```

`renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))`：移动端像素比统一封顶 `1.5`（手机像素比到 3，不封顶或 ≥ 2 容易掉帧发热）。保留原工程构图，分别声明 Feed 和详情方向。横屏 Feed 内容内嵌，详情由宿主按详情方向展示。监听 `resize` 更新 renderer、相机比例及点击映射，按 SDK 安全区重排文字和选项。

很多网页互动内容把渲染器的画布塞进一个 `div`，按这个 `div` 的 `clientWidth`、`clientHeight`（或 `getBoundingClientRect()`、`ResizeObserver`）定尺寸。互动内容里页面元素没有布局，尺寸都是 0：画布变成 0×0，互动内容照常跑、帧回调也有，屏幕却一直是黑的。`check` 会提醒 `h5.dom-size`，`preview --json` 会报「屏幕一直是同一种颜色」。改成上面这样按 `window.innerWidth`、`innerHeight` 设，拖动换算、射线换算里用到容器尺寸的地方也一起换掉。另外渲染器要是互动内容建的**第一块**画布（第一块才是屏幕）：在建 CanvasTexture、离屏画布之前先 `new THREE.WebGLRenderer()`，严禁对主屏幕画布调用 `getContext('2d')`（否则触发 `h5.canvas-context-conflict` 并锁死主画布）。原来用 CSS 给画布加的 `transform` 晃动、滤镜也不生效，改成相机微动。

### 安全区和构图

无论 Feed 还是详情页，WebGL 画布、3D 世界与菜单背景始终铺满 100% 当前宿主分配的内容视口（**严禁画中画内容框与上下纯黑条**），**3D 相机默认保持视口水平居中**，不要因为 Feed 右侧互动列等非对称 `avoidAreas` 而强行用 `camera.setViewOffset` 把原本居中的 3D 主体整体推向左侧。存量转换坚持**视觉保真优先于居中调整**，保留原版镜头构图，仅当关键可交互 3D 主体被顶/底宿主栏或底部按钮明显遮挡时，优先微调相机距离（拉远/FOV）或做最小纵向调整（如参考模板 `view.js` 将 3D 舞台垂直居中于顶部标题与底部交互栏之间）。

HUD 界面与点击/滑动控件统一通过 `dy.watchSafeArea(listener)` 订阅安全区快照并布局（退出时调用 `unsubscribe()`），宿主缺快照时用 [container.md](../container.md) 的对称保守留边（Feed：`side 20% / top 15% / bottom 75%`；Detail：`side 12% / top 15% / bottom 90%`）。参考模板内置共享模块 `safe-layout.js`（先调用一次 `resolveSafeRegions` 缓存解析结果，再复用到 `centeredBand` / `placeCenteredHitbox` / `safeBox` / `isPointInteractive`）：非交互展示 UI 按自身纵向区间取最大对称居中宽带，不被下方局部 `avoidAreas` 连累左偏；可点击按钮和滑杆按所在 Y 区间居中避让（含 `avoidGap` 间距，原位可对称收窄至 `>= hardMinWidth` 时留原位居中，中轴被挡或 `lockSize: true` 时按最小纵向位移移出避让带居中；极端窄带中轴未挡但对称宽低于 `hardMinWidth` 的 badcase 不做纵向避让，保留 `hardMinWidth` 原位居中并返回 `collided: true` 显式暴露冲突，不视为合规避让，需缩短文案或改图标降低 `hardMinWidth`；按钮与提示条文字用 `drawFittedText` 折行/等比缩字，禁止 `fillText` `maxWidth` 压扁字形；返回 `reason` 与 `collided` 可写日志），并与底部自绘主入口或平台主按钮留出清晰间距；**全屏 3D 空白点击/拖动等自由交互**使用 `isPointInteractive` 按原始 `safeArea` 排除 `avoidAreas` 判定（不做左右对称裁剪，避免左侧无遮挡区成为死区），具体按钮命中仍独立使用各自的对称居中矩形。窗口尺寸或安全区变化时同步重算相机比例、HUD 坐标与点击命中区。

### 界面文字：画在 CanvasTexture 上

原来用 HTML 的 `div` 显示得分和按钮的，改成另建一块 2D 画布当贴图，用正交相机盖在最上层，每帧在主场景之后再渲染一次（界面多而复杂时见 [convert.md](../convert.md)「界面是 HTML 的互动内容」）：

```js
const hudCanvas = document.createElement('canvas');          // 离屏画布，不放进页面
const hud = hudCanvas.getContext('2d');
const hudTexture = new THREE.CanvasTexture(hudCanvas);
hudTexture.colorSpace = THREE.SRGBColorSpace;
hudTexture.generateMipmaps = false;
hudTexture.minFilter = THREE.LinearFilter;
const hudScene = new THREE.Scene();
// 叠层正交相机须用正 near（避免 iOS/WebGL2 负 near 裁切），渲染前显式 clearDepth()
const hudCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
hudCamera.position.z = 1;
hudScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: hudTexture, transparent: true, depthTest: false, depthWrite: false })));

// 文字变了才重画贴图
function drawHud() { hud.clearRect(0, 0, hudCanvas.width, hudCanvas.height); /* fillText… */ hudTexture.needsUpdate = true; }

// 每帧
renderer.autoClear = false;
renderer.clear();
renderer.render(scene, camera);
renderer.clearDepth();
renderer.render(hudScene, hudCamera);
```

`hudCanvas` 可固定像素宽高（如模板 `view.js` 的 `720×1560`，通过 `setTransform` 适配视口），或随视口和像素比（封顶 1.5）更新，避免按 1x 逻辑像素绘制导致文字发糊。**若动态修改 `hudCanvas` 像素宽高，每次尺寸实际变化时必须先释放旧 `CanvasTexture`、新建贴图并写回 `material.map`**（WebGL2 不可变纹理在尺寸变更后直接 `needsUpdate` 会触发 `GL_INVALID_VALUE` 导致整屏 HUD 冻结在旧画面；每次新建都必须设 `generateMipmaps = false`、`minFilter = LinearFilter`），不要在 `watchSafeArea` 每次回调时无条件重建纹理。尺寸不变时重绘画布并用 `needsUpdate` 提交像素。新版 `h5-adapter` 已内置 `ctx.roundRect` 垫片，可直接绘制圆角矩形。没有弹窗、Toast：结果和提示都画在这层上；原来的暂停框、结算框改成盖住画面的整页状态。

贴图更新会产生 GPU 上传；对 `drawHud` 做内容 key 去重（标题/副标题/布局未变时跳过重绘和 `needsUpdate`）加最小间隔节流（跨场景共用的全局 HUD 更新器调用 `dy.platform?.createDirtyUpdater?.(drawHud, 80, { scope: 'global' })`，并在场景切换、状态关键变更时立即刷新）。静态按钮底框、徽章等离屏图案用 `dy.platform?.bakeCanvasTexture?.(key, w, h, drawFn, { scope: 'global', ... })` 复用缓存（仅属详情页的临时贴图保留默认 `scope: 'scene'`）；详情页虚拟摇杆可直接用轻量 `RingGeometry`/`CircleGeometry` 网格叠在 `hudScene` 中更新坐标，避免拖动期间高频整屏重绘上传。画按钮时保持重画与命中使用同一套坐标。

### 点按

在渲染器的画布上听 `pointerdown`，复用模板的 `pointer-coordinates.js`（统一走标准 `clientX/Y` + `getBoundingClientRect()`，**严禁读取非契约字段 `event.canvasX/Y`**）。HUD 命中和 `Raycaster` 使用同一个转换结果：

```js
import { pointerToCanvasUV } from './pointer-coordinates.js';

const ray = new THREE.Raycaster(), pt = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (e) => {
  const uv = pointerToCanvasUV(e, renderer.domElement);
  if (!uv) return;
  pt.set(uv.x * 2 - 1, 1 - uv.y * 2);
  ray.setFromCamera(pt, camera);
  const hit = ray.intersectObjects(targets)[0];
});
```

- Feed 里只用点按。原来靠 `OrbitControls` 拖动转视角、靠滑动操作的，Feed 场景（`scenes/feed.js`）改为固定视角加点按，拖动只写在详情页场景（`scenes/detail.js`）里、在安全区内启用（[container.md](../container.md)「详情页」）。改不了的问用户。
- 键盘、指针锁定（鼠标视角）改成点按或虚拟摇杆（虚拟摇杆要拖动，只能在详情页用）。
- 小物体不好点：给它套一个看不见的大一点的点按板（`MeshBasicMaterial({ visible: false })`），点按范围不小于 88×88（设计尺寸）。
- 高频触控节流：适配层 `DouyinGamePlatform.dispatchTouchEvent` 已对 120Hz/240Hz `touchmove`/`pointermove` 做 16ms 级尾触发合并节流；业务拖动拾取同样不要在 `pointermove` 中直接跑全场景 `Raycaster`，而是记脏坐标在每帧 rAF 里最多算一次。

### 烘焙、节流与切页回收

把不随帧变化的计算前置烘焙，把高频输入、HUD 上传与循环纳入节流预算，并在切页/卸载时清理显存与临时平台资源（完整写法见 [threejs-recipes.md#baking](threejs-recipes.md#baking)、[threejs-recipes.md#throttling](threejs-recipes.md#throttling)）：

- **静态节点冻结**：背景板、静态圆环、地形与固定装饰初始化后调 `dy.platform?.freezeStaticHierarchy?.(staticRoot)`（无垫片时回退为 `updateMatrixWorld(true)` 后关 `matrixAutoUpdate`；动态节点标 `userData.dynamic = true` 跳过），只让动态物体每帧更新矩阵。
- **环境与阴影烘焙**：环境贴图用 `dy.platform?.bakeEnvMap?.(renderer, envSource, { PMREMGenerator: THREE.PMREMGenerator, scope: 'global' })` 一次性生成并自动释放生成器（跨场景共享资源务必传 `scope: 'global'`，仅属详情页的资源保留默认 `scope: 'scene'`）；Feed 不开实时阴影（改用假阴影圆片），详情静态底图用 `dy.platform?.bakeShadowMap?.(renderer)` 单帧烘焙，仅布局变更时调 `rebakeShadowMap`。
- **帧率与逻辑节流**：用 `dy.platform?.createThrottledLoop?.(tick, { maxFps: 60, hiddenPause: true, maxDt: 0.05 })`（默认 `scope: 'global'`，切页不中断主循环；Feed 场景可 `loop.setMaxFps(30)`，私有场景循环可传 `scope: 'scene'`）或 `dy.setPreferredFramesPerSecond(60)` + 切后台停帧 + `dt <= 0.05` 钳位；物理限制单帧子步上限（如 `maxSubSteps = 2`），AI 计算按时间片分帧，`dy.saveArchive` 做防抖节流。
- **切页与卸载回收（`scope: 'scene' | 'global'`）**：场景卸载或离开详情页时，调用 `dy.platform?.disposeHierarchy?.(group)`（或 `dy.disposeHierarchy?.(group)`）释放不再复用的几何体/材质/贴图，并调用 `dy.disposePlatform?.({ sceneOnly: true })` 清理当前场景 `scope: 'scene'` 的临时 Blob URL、贴图缓存与局部更新器（跨场景共享的 `bakeEnvMap`、`bakeCanvasTexture`、`createDirtyUpdater` 须传 `{ scope: 'global' }` 避免被误回收）。**隐藏保活红线**：`dy.onLifecycleChange({ visible: false })` / `visibilitychange` / `blur` 只能暂停渲染、取消触摸和静音，绝不可销毁 `WebGLRenderer` 或调 `{ sceneOnly: false }`；`pagehide` 监听必须判断 `if (event && event.persisted) return;` 且保持 `dispose()` 幂等。

### 首屏就绪

同步调用 `dy.deferFeedReady()` 取得回调；首屏画好且点按可用后调用。以下仅为调用示例：

```js
const ready = dy.deferFeedReady();
resize();
drawHud();
renderer.render(scene, camera);
ready();
renderer.setAnimationLoop(frame);
```

首屏就绪的实际时机见[容器规范](../container.md#首屏就绪)。`check` 的 WASM、WebGL 同步和 `compileAsync` 提醒是兼容线索，需结合设备与运行日志验证。原工程里自己调 `tt.reportScene` 或 `openplay.tt.reportScene` 的，删掉。

### 字体

```js
let family = dy.loadFont?.('fonts/NotoSansSC-Subset.ttf');
if (!family && typeof FontFace === 'function' && document.fonts) {
  new FontFace('GameFont', 'url(fonts/NotoSansSC-Subset.ttf)').load()
    .then((f) => { document.fonts.add(f); font = 'GameFont, sans-serif'; drawHud(); }, () => {});
}
hud.font = '48px ' + font;
```

验证作品所需文字和字体回退，并保留字体许可。

### 模型、贴图、声音

- 模型用 `GLTFLoader`（`import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'`，importmap 指向工程本地 `"three/addons/": "./vendor/three/examples/jsm/"`）。小体积 `.glb` 内嵌 PNG/JPG 贴图已由 `DouyinGamePlatform` Blob 垫片兜底，可直接加载；大体积或多图模型仍建议导出为贴图外置的 `.gltf` + 图片以降低内存峰值。
- 贴图路径相对 `index.html`；按 [resources.md](../resources.md) 检查格式兼容性并验证实际设备画面。
- 既有案例中，部分 iOS 机型通过 `TextureLoader` 加载包内贴图可能显示异常；适配方式须结合实际设备和版本验证。
- 用 `new Audio('assets/hit.mp3')` 或解码后的缓冲播放包内文件。存量音效见[离线音频转换](../convert.md#离线音频与原仓库音轨转换)。

### 存档

最高分、关卡与解锁状态统一走 [dy 云存档](../dy.md)，首帧和输入照常启动，在后台异步读档。

注意 `dy.loadArchive()` 返回的是 `{ ok, code, exist, archive, updateTime }` 结果对象（**不是字符串**，绝不能直接 `JSON.parse(await dy.loadArchive())`）：必须校验 `res && res.ok` 后置 `archiveLoadedOk = true`，仅当 `res.exist && typeof res.archive === 'string' && res.archive` 时 `JSON.parse(res.archive)` 并合并最高分；**读档未成功或未产生变更前禁止调用 `dy.saveArchive()`**（避免老玩家云存档被初始 0 分覆盖），保存防抖间隔 `>= 10000ms`：

```js
let archiveLoadedOk = false;
let archiveDirty = false;
let saveTimer = null;
let bestScore = 0;

async function initArchive() {
  const res = await dy.loadArchive?.();
  if (!res || !res.ok) return;
  archiveLoadedOk = true;
  if (res.exist && typeof res.archive === 'string' && res.archive) {
    try {
      const data = JSON.parse(res.archive);
      bestScore = Math.max(bestScore, Number(data?.bestScore) || 0);
    } catch (_) {}
  }
  if (archiveDirty) scheduleSave();
}

function scheduleSave() {
  archiveDirty = true;
  if (!archiveLoadedOk || saveTimer !== null) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (!archiveLoadedOk || !archiveDirty) return;
    archiveDirty = false;
    dy.saveArchive?.(JSON.stringify({ bestScore })).catch(() => {});
  }, 10000);
}
```

### 切到后台

适配层把宿主的前后台转成网页的 `visibilitychange`：

```js
document.addEventListener('visibilitychange', () => {
  paused = document.hidden;
  if (!paused) last = performance.now();
});
```

回到前台时重设上一帧的时间，否则一帧的 `dt` 会特别大。

## 用不了的东西

下表是要点；完整白名单见 [threejs-r160.md](threejs-r160.md)。

| 不能用 | 原因 | 换成 |
|---|---|---|
| HTML 元素做界面（div、button、input） | 互动内容里只显示画布 | 画在 CanvasTexture 上 |
| `<link>` 引的站外样式、网络字体 | 不会加载 | 字体放进工程，`FontFace` 加载 |
| Worker | 这样创建的线程用不了 | 分帧处理 |
| 视频元素、非图片类 `URL.createObjectURL`（Worker/下载） | 没有视频元素；Blob 垫片仅支持图片/GLB 贴图，不支持 Worker 或文件导出 | 序列帧贴图；大图外置；Worker 改主线程分帧；删掉下载导出 |
| 指针锁定、键盘、鼠标悬停 | 手机上没有 | 点按 |
| `OrbitControls` 这类拖动转视角 | Feed 里只能点按 | Feed 场景固定视角；只在详情页场景里开 |
| Base64 内联 WASM（如 `@dimforge/rapier3d-compat`） | 抖音真机 `TTWebAssembly` 不支持实例化内存/Base64 `ArrayBuffer`，且把 3–4 MB 拽进主包导致双端卡加载 | 高度图/圆柱/包围盒等轻量碰撞改用纯 JS 实现；确需 WASM 时把独立 `.wasm` 放进 `detail/assets/`，`ready()` 后通过 `fetch` + `WebAssembly.instantiate` 异步加载 |
| `gl.fenceSync`/`clientWaitSync` 启动轮询、`await renderer.compileAsync()` | 部分 Android/iOS WebGL2 驱动缺少 fenceSync、持续返回 `TIMEOUT_EXPIRED` 或 `KHR_parallel_shader_compile` 卡死 | 删除启动阶段 GPU 同步轮询与首屏前 `compileAsync`；同步画轻量首帧并立即 `ready()` |
| 未查扩展的 `FloatType` + `LinearFilter` `DataTexture`、4096×3072 超大阴影 FBO | 缺 `OES_texture_float_linear` 时采样全 0；超大 RGBA+Depth FBO 耗尽移动显存触发 OOM/黑屏 | 查 `gl.getExtension('OES_texture_float_linear')`，不支持降级 `NearestFilter` 或改 `HalfFloatType`/`UnsignedByteType`；阴影仅详情按需且 ≤ 1024 |

## 改完怎么验

运行 `check --json`，核对包体数据及兼容提醒；按[规则 4](../../SKILL.md#4-每写完一版就校验跑模拟器)做无头自检，确认首屏就绪、数据来源和运行错误。转换存量互动内容时，用无头操作用例和截图对照原版。全部通过后用 `preview --no-open` [保留预览会话](../preview-selftest.md#保留预览会话)，将入口和报告一起交付。用户明确要求预览或调试时，打开浏览器。需要上传时执行 `upload --json`，等平台处理成功。

Three.js 新版本需要 WebGL 2（安卓有，iOS 15 以上有；CLI 适配层已内置 Android/iOS Krypton WebGL2 构造器归一化、WebGL 1 `SkinnedMesh` 降级兼容与 GLSL `SHADER_NAME` 清洗）。性能数据和已知限制见 [performance-data.md](../performance-data.md)，根据作品和观测独立判断。
