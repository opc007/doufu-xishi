# Three.js 单点 Badcase 问题解决方案

本文件专门沉淀 Three.js 作品在**抖音真机（iOS 高性能+ / Krypton、Android 宿主）**与**无头自检**中实测踩过的单点 badcase 与标准解法。遇到同类症状先按索引表定位；后续真机验收或线上排查发现新的单点问题时，统一按本文件模板追加条目，避免分散在多份说明里。

## 速查索引

| 编号 | 症状 / 现象 | 适用范围 | 一句话根因与解法 | 详情 |
|---|---|---|---|---|
| BC-01 | iOS 真机进详情页或划走再切回黑屏 | 全部 Three.js 作品 | `onHide` 临时隐藏触发了不可逆 `dispose()`；`h5-adapter` 不再伪造 `pagehide`，业务 `pagehide` 须判 `!event.persisted` 且绝不在隐藏态销毁 `WebGLRenderer` | [BC-01](#bc-01) |
| BC-02 | 云存档读取不到，或重启后进度始终归零 | 接入 `dy.loadArchive` 的作品 | `dy.loadArchive()` 返回 `{ ok, exist, archive }` 包裹对象而非裸 JSON 字符串；须先校验 `res?.ok && res.exist` 再 `JSON.parse(res.archive)` | [BC-02](#bc-02) |
| BC-03 | 从详情页切回 Feed 后共享贴图变白/变黑或阴影圆片丢失 | 使用烘焙贴图或共享纹理的作品 | 切页调 `disposeHierarchy(group)` 误销毁跨场景共享贴图；平台烘焙贴图须传 `{ scope: 'global' }`，业务自管共享贴图销毁前先解绑材质槽 | [BC-03](#bc-03) |
| BC-04 | 切离详情页后主循环停帧，或回前台画面卡死不动 | 使用 `createThrottledLoop` / `createDirtyUpdater` 的作品 | 切页 `disposePlatform({ sceneOnly: true })` 回收了 `scope: 'scene'` 的更新器/循环，或 `document.hidden` 与 `dy.onLifecycleChange` 顺序竞态；跨场景循环与 HUD 更新器显式用 `scope: 'global'` | [BC-04](#bc-04) |
| BC-05 | iOS 真机 HUD 叠层消失或被裁切，模拟器正常 | 使用正交相机叠层画 HUD 的作品 | iOS WebGL2 对 `OrthographicCamera` 负 `near`（如 `-1`）存在裁切差异；改为正 `near`（如 `0.1, 5`）并将相机放 `z = 1`、HUD 平面放 `z = 0` | [BC-05](#bc-05) |
| BC-06 | GLB 内嵌纹理真机加载失败、材质发黑或切页后临时文件泄漏 | 加载 `.glb` / `Blob` 贴图的作品 | 宿主原生 `Blob` 缺 `image/jpg` 归一化或 `Image.src` 不支持裸 `blob:`；经适配层 `Blob`/`URL` 写入 `USER_DATA_PATH`，并在切页统一 `revokeObjectURL` / `disposePlatform({ sceneOnly: true })` | [BC-06](#bc-06) |
| BC-07 | iOS 真机 2D 纹理/HUD 大块 `putImageData` 异常或卡顿崩溃 | 依赖像素写入 `CanvasTexture` 的作品 | iOS Krypton 单次 `putImageData` 共享缓冲存在 1 MiB 上限；适配层已自动分片，业务仍应避免每帧整屏像素拷贝 | [BC-07](#bc-07) |
| BC-08 | `TextGeometry` 厚度不对或 `BufferAttribute.updateRange` 刷屏报错/警告 | Three.js r160 3D 文字与 `InstancedMesh` 粒子 | r160 `TextGeometry` 厚度参数名是 `height`（r163+ 才改 `depth`）；局部上传须用 `clearUpdateRanges()` + `addUpdateRange(offset, count)` | [BC-08](#bc-08) |
| BC-09 | 详情页顶部/结算按钮点一次触发两次（连切两关、连续重开） | 同时监听 `pointerdown` 与 `click` 的场景 | 触摸抬起后会补发合成 `click`，与 `pointerdown` 重复命中；记录 `uiPointerId` / `lastPointerTapAt` 对 250ms 内合成 `click` 去重 | [BC-09](#bc-09) |
| BC-10 | 详情页拖动摇杆或滑动视角时真机掉帧发烫 | 高频 `pointermove` 中重绘 HUD `CanvasTexture` | 每次 `pointermove` 都 `hudTexture.needsUpdate = true` 触发大贴图全量 GPU 上传；摇杆拆成零纹理上传的 3D 叠层网格，文字 HUD 用 `createDirtyUpdater` 80ms 脏检查节流 | [BC-10](#bc-10) |
| BC-11 | 真机贴图全黑、字体方块或圆角按钮直接抛错 | 带 `.webp` 素材、`.woff2` 字体或 `ctx.roundRect` 的作品 | 宿主解码不支持 `.webp`/`.woff2`，旧版 WebView 缺 `ctx.roundRect`；转换前转 `.jpg`/`.png` 与 `.ttf`，圆角统一用 `arcTo` 手绘 | [BC-11](#bc-11) |
| BC-12 | Feed → 详情切页后画面拉伸、点击偏移或首屏黑屏 | 多画布初始化顺序错误或 `resize` 只判宽度 | `WebGLRenderer` 未接管首块屏幕画布，或 `resize` 只比较 `width` 漏判高度变化（Feed → 详情通常等宽增高）；先建 `WebGLRenderer` 再建离屏 HUD 画布，`resize` 同时比较宽、高与 `dpr` | [BC-12](#bc-12) |
| BC-13 | 安卓高通 Adreno 真机 GLB 模型材质发黑/消失，报 `Shader Error 1282` / `Invalid Floating point exponent` | 含 UUID/连字符材质名（如 Tripo3D 导出 GLB）的作品 | Three.js 注入 `#define SHADER_NAME tripo_material_...-12830439ecb1`，Adreno 预处理器将 `-12830439ecb1` 误判为非法浮点指数导致着色器编译失败；`h5-adapter` 已在 `shaderSource` 自动清洗 `SHADER_NAME` 宏值，业务侧加载 GLB 后也应归一化 `material.name` | [BC-13](#bc-13) |
| BC-14 | 安卓真机首屏/切详情页主线程阻塞 >10s 超时，或 Feed/Detail 混用 2D 与 WebGL 锁死主画布 | 实测存在长阻塞的重型 Three.js 场景，或混合上下文工程 | 同步 `PMREMGenerator.fromScene()`、`renderer.compile()`、`setTimeout` 延迟同步建世界或超重资源阻塞安卓主线程 >10s，主画布先取 `'2d'` 会锁死后续 WebGL；统一主画布为 WebGL、`dpr <= 1.5`，仅对**实测 `> 1.5s`** 的构建在原函数内分帧，**严禁改写自定义离线二进制格式或预防性降画质** | [BC-14](#bc-14) |
| BC-15 | Android 真机骨骼角色（`SkinnedMesh`）整批隐身、控制台刷屏 `useProgram: program not valid` | 含 `SkinnedMesh` 角色的 Three.js r160 作品 | Android Krypton WebGL2 包装器返回 `Object`/`WebGLRenderingContext` 构造器致 r160 误判为 WebGL 1 省去 `#version 300 es`；`h5-adapter` 已归一化 `WebGL2RenderingContext` 并内置 WebGL 1 `SkinnedMesh` 着色器重写兜底 | [BC-15](#bc-15) |
| BC-16 | HUD 按钮文字严重横向拉伸裁切、帧率骤降卡顿并触发 3D 画质发糊 | 用 `toDataURL()` 传 HUD 或用 `PerspectiveCamera` 叠 HUD | Krypton WebGL2 原生支持 `new THREE.CanvasTexture(hudCanvas)` 直传，绝不用 `toDataURL()` 刷帧；HUD 叠层必须用 `OrthographicCamera(-1, 1, 1, -1, 0.1, 10)` | [BC-16](#bc-16) |
| BC-17 | 原本流畅的 3D 场景转换后画质严重劣化（错色块/缺建筑/塑料材质/缺手臂），且加载变慢、性能不升反降 | 对流畅场景预防性改写离线二进制、PBR 降级或盲目砍植被的作品 | 误把预防性优化当硬要求：手写 `world.bin` 离线序列化误用 `BufferAttribute` 替代 `InstancedBufferAttribute` 且包体暴涨 4× 拖慢冷启 4.5×，或用 `material-lite` 批量 PBR→Phong 却未解真瓶颈；必须坚持原码 1:1 直迁，仅针对实测瓶颈做低视觉损失调优 | [BC-17](#bc-17) |
| BC-18 | iOS 真机运行数十秒后触发 GPU BIF0 读故障闪退（`signal 6` / `gpuEvent`），模拟器和安卓正常 | 使用自定义 `ShaderMaterial` / `RawShaderMaterial` 或原生 WebGL 着色器的作品 | **严禁在 GLSL 中使用动态数组下标**（含循环变量 `arr[i]`、`arr[i+1]`、`arr[idx]`），部分 iOS 驱动触发 GPU 读故障；GLSL 数组调用一律使用编译期常量下标（小数组用常量 `if` 选择器，大数组分批或改纹理查表）并清零 `ios.dynamic-uniform-index` | [BC-18](#bc-18) |

---

## <a id="bc-01"></a>BC-01：iOS 真机进详情页或划走再切回黑屏

### 现象
- Web 模拟器 `selftest`（Feed 与详情页）完全正常，画面与点击均通过。
- 上传到抖音真机（iOS 高性能+ / iPhone 14 实测）：Feed 首屏可正常渲染，但**点击进入详情页后整屏纯黑**（或划走卡片再划回后黑屏）。

### 真机证据与根因
- 抖音真机在 **Feed → 详情页转场**、**划走卡片保活**、**拉起评论/分享浮层** 时都会触发宿主 `tt.onHide` → `tt.onShow`，**JS 运行时与 WebGL 实例仍保活在内存中，并未销毁**。
- 旧版 `h5-adapter` 在 `host.onHide` 中伪造派发了 `window` 的 `pagehide` 事件；同时模板与互动内容业务监听了 `window.addEventListener('pagehide', dispose)`，在 `dispose()` 中直接调用了 `renderer.dispose()`、`hudQuad/hudTexture.dispose()`、`scene.remove(...)` 和 `loop.dispose()`。
- 实测 iPhone 14 WebInspector：`app.scene === 'detail'` 且 `document.hidden === false`，但 `dy.platform._disposeCallbacks.length` 已掉为 `0`、`cachedCanvasTextures` 从 `3` 掉为 `0` —— 证明 `dispose()` 已在切页隐藏时提前执行，后续 `onShow` 继续向已销毁的渲染器和空场景绘制，导致永久黑屏。

### 标准解法
1. **适配层（已收口）**：`h5-adapter/src/env/lifecycle.js` 不再在 `host.onHide` / `onShow` 派发伪造 `pagehide` / `pageshow`（仅派发标准 `visibilitychange` + `blur` / `focus`），且当存在 `dy.onLifecycleChange` 时直接复用 `dy` 生命周期事件，不重复监听宿主 `onShow` / `onHide`。
2. **业务侧（所有 Three.js 作品必做）**：
   - `dy.onLifecycleChange({ visible: false })`、`visibilitychange`、`blur` **只能暂停渲染、取消触摸、刷盘存档、静音**，绝不可销毁 `WebGLRenderer`、场景或调用 `dy.disposePlatform({ sceneOnly: false })`。
   - `pagehide` 仅用于浏览器真实卸载清理，必须检查 `event.persisted` 且保持 `dispose()` 幂等：

```js
let disposed = false;

function dispose() {
  if (disposed) return;
  disposed = true;
  paused = true;
  loop.dispose?.();
  active?.cancel?.();
  active?.unmount?.();
  detail?.dispose?.();
  feed?.dispose?.();
  view.dispose?.();
  if (typeof dy !== 'undefined') dy.disposePlatform?.({ sceneOnly: false });
}

window.addEventListener('pagehide', (event) => {
  if (event && event.persisted) return;
  dispose();
});
```

### 排查与回归验证
- 适配层核对：确认 `h5-adapter/src/env/lifecycle.js` 在 `hide` → `show` 时仅派发 `visibilitychange` + `blur`/`focus`，不伪造 `pagehide`/`pageshow`。
- 代码审计：搜索 `pagehide`、`visibilitychange`、`blur`，确认任何隐藏回调都不会调用 `renderer.dispose()` 或 `disposePlatform({ sceneOnly: false })`。

---

## <a id="bc-02"></a>BC-02：`dy.loadArchive()` 直接 `JSON.parse(res)` 导致云存档静默失效

### 现象
- 通关或得分后调用 `dy.saveArchive(json)` 成功，但下次进入互动内容时历史进度、最高分或已解锁关卡总是恢复成初始值。

### 根因
- `dy.loadArchive()` 返回的是结构化结果对象 `{ ok, code, exist, archive, updateTime, logid }`（见 [sdk.md](../sdk.md)），不是裸字符串。
- 业务直接写 `JSON.parse(await dy.loadArchive())` 会得到 `SyntaxError: "[object Object]" is not valid JSON`，被外层 `catch` 吞掉后静默降级为无存档。

### 标准解法
```js
async function restoreArchive() {
  if (typeof dy === 'undefined' || typeof dy.loadArchive !== 'function') return;
  try {
    const res = await dy.loadArchive();
    if (!res || !res.ok || !res.exist || typeof res.archive !== 'string') return;
    const data = JSON.parse(res.archive);
    // 校验字段后再合入状态
  } catch (err) {
    console.warn('[archive] 读取跳过', err);
  }
}
```

### 排查与回归验证
- 代码 grep `loadArchive`，确认所有调用点都先判断 `res && res.ok && res.exist && typeof res.archive === 'string'`。

---

## <a id="bc-03"></a>BC-03：切离详情页 `disposeHierarchy()` 误销毁跨场景共享贴图

### 现象
- 首次进入 Feed 画面正常，进详情页也正常，但**从详情页切回 Feed** 后，共享材质、球底假阴影圆片或招牌贴图变成纯白、纯黑或整块消失。

### 根因
- 详情页 `unmount()` 执行 `dy.platform.disposeHierarchy(detail.group)` 或 `dy.disposePlatform({ sceneOnly: true })` 时，若共享的 `bakeCanvasTexture` / `bakeEnvMap` 未标 `{ scope: 'global' }`，或业务自行创建的共享 `Texture` 仍挂在详情网格材质槽上，会被一并 `.dispose()`。

### 标准解法
1. 通过平台烘焙工具创建的跨场景共享纹理，**必须显式传 `{ scope: 'global' }`**（`h5-adapter` 的 `disposeHierarchy` 与 `disposePlatform({ sceneOnly: true })` 已内置保护，默认跳过销毁 `globalBakedResources`）。
2. 业务通过 `TextureLoader` 等自管加载的共享纹理，在销毁局部子树前先解绑共享材质槽（如 `mat.map = null; mat.matcap = null`），整页真正卸载时再统一释放。

### 排查与回归验证
- 跑 `web-preview.sh selftest <目录> --scene feed`（覆盖 Feed → 详情 → Feed 往返），检查二次回到 Feed 的截图画面无白块/黑块。

---

## <a id="bc-04"></a>BC-04：`createThrottledLoop` 切页停摆或回前台不恢复

### 现象
- 离开详情页回 Feed 后画面静止不动（rAF 停止）；或切后台再回前台后，逻辑已恢复但首帧迟迟不刷新。

### 根因
1. 主渲染循环误传 `{ scope: 'scene' }`，切离详情页执行 `dy.disposePlatform({ sceneOnly: true })` 时把主循环一并停掉。
2. 宿主 `onShow` 触发时，若业务在 `dy.onLifecycleChange({ visible: true })` 里先调 `loop.start()`，而 `document.hidden` 还未同步翻回 `false`，带 `hiddenPause: true` 的循环会误判当前仍隐藏而暂停。

### 标准解法
- 主渲染循环用 `dy.platform.createThrottledLoop(tick, { maxFps: 60, hiddenPause: true, maxDt: 0.05, scope: 'global' })`（默认即为 `'global'`；仅详情私有子循环才传 `'scene'`）。
- 跨场景共用的 `createDirtyUpdater` 同样必须显式传 `{ scope: 'global' }`。
- `h5-adapter/src/env/lifecycle.js` 已在 `dy.onLifecycleChange` 首位同步 `document.hidden`，保证业务 `loop.start()` 读取到的可见态始终一致。

---

## <a id="bc-05"></a>BC-05：iOS WebGL2 正交 HUD 叠层设负 `near` 被裁切

### 现象
- 桌面 Chrome 模拟器 HUD 文字和按钮正常显示，但上 iOS 真机后 HUD 整层消失不见（3D 场景可见，但所有 2D HUD 叠层空白）。

### 根因
- 习惯写法 `new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1)` 在 iOS WebGL2 深度范围与裁切面上容易将 `z = 0` 平面裁掉或触发深度异常。

### 标准解法
```js
const overlayCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
overlayCamera.position.z = 1;
hudQuad.position.z = 0; // 处于 [near=0.1, far=5] 内部
```

---

## <a id="bc-06"></a>BC-06：GLB 内嵌纹理真机加载失败或黑材质

### 现象
- 浏览器预览下 `.glb` 模型贴图完整，但抖音真机上贴图变黑或控制台报 `Blob` / `URL.createObjectURL` / `image/jpg` 加载失败。

### 根因
- `GLTFLoader` 解析 GLB 内嵌图片时会构造 `new Blob([typedArrayView], { type: 'image/jpg' })` 并把 `URL.createObjectURL(blob)` 赋给 `Image.src`。
- 安卓宿主不支持 `image/jpg`（须归一化为 `image/jpeg`），且 `typedArrayView` 常带非零 `byteOffset`，裸 `blob:` 地址在宿主 `GameImage` 上不可直接加载。

### 标准解法
- 适配层 `h5-adapter/src/platform/blob*.js` 已内置原生 `Blob` 包装（保留 `instanceof`、`image/jpg → image/jpeg`、非零 `byteOffset` 切片、同字节去重写入 `USER_DATA_PATH` 与 `base64` 回退）。
- 业务侧须确保：
  - 离开详情页时调用 `dy.disposePlatform?.({ sceneOnly: true })` 清理临时 Blob 文件，防止 `USER_DATA_PATH` 配额写满（`container.leaked_blob_files` 必须为 `0`）。
  - 大体积或多贴图模型优先在打包前导出为贴图外置的 `.gltf` + `.jpg`/`.png`，减少运行时临时文件 I/O。

---

## <a id="bc-07"></a>BC-07：iOS Krypton 大块 `putImageData` 触发 1 MiB 缓冲上限

### 现象
- 依赖 `ctx.putImageData()` 向离屏画布写入程序化像素纹理时，iOS 高性能+ 真机画面花屏、局部丢失或直接异常退出。

### 根因
- iOS Krypton 桥接 Canvas 2D `putImageData` 存在单次 **1 MiB** 共享缓冲区硬限制（例如 512×512 RGBA 恰好 1 MiB，更大即越界）。

### 标准解法
- `h5-adapter` 已对大块 `putImageData` 自动按行分片；业务生成程序化纹理时优先用 `THREE.DataTexture`（直接走 WebGL 上传，零 2D Canvas 中转）或将单次 2D 纹理尺寸控制在 512×512 以内且仅初始化烘焙一次。

---

## <a id="bc-08"></a>BC-08：r160 `TextGeometry` 参数差异与 `updateRange` 废弃警告

### 现象
- 3D 立体字厚度异常（变成扁片或极大厚块），或控制台反复输出 `THREE.BufferAttribute: .updateRange() is deprecated. Use .addUpdateRange() instead.`。

### 根因
- Three.js r163+ 将 `TextGeometry` 的厚度参数从 `height` 改名为 `depth`；本项目固定 **r160**，传 `depth` 会被静默忽略，回退到默认值 `50`！
- r160 中 `BufferAttribute.updateRange = { offset, count }` 已废弃，改用多区间 API。

### 标准解法
```js
// TextGeometry 在 r160 必须用 height（非 depth）
const geo = new TextGeometry('START', { font, size: 0.6, height: 0.18, curveSegments: 6 });

// InstancedMesh / 动态粒子局部上传
mesh.instanceMatrix.clearUpdateRanges();
mesh.instanceMatrix.addUpdateRange(0, activeCount * 16);
mesh.instanceMatrix.needsUpdate = true;
```

---

## <a id="bc-09"></a>BC-09：详情页按钮 `pointerdown` + `click` 双触发

### 现象
- 点一次「下一关」直接跳过两关，或点一次「重开」连续重置两次。

### 根因
- 移动端触摸序列会依次派发 `pointerdown` → `pointerup` → 合成 `click`。真机适配层 `h5-adapter/src/env/touch.js` 在抬手时只要满足 `dist <= 24px` 且 `duration < 1000ms` 就会补发合成 `click`（在单 `<canvas>` WebView 中拖拽后抬手也常补发 `click`）。
- 若仅在 `pointerdown` 记时间（窗口 < 1000ms），或在 `pointerup` 中因 `press.moved` 提前 `return` 漏刷时间戳，抬手后的合成 `click` 就会击穿去重守卫，造成单次点击双触发、拖屏抬手误建/误拆或按住按钮松手二次响应。

### 标准解法
- 统一用 `performance.now()` 计时；在 `pointerdown` 以及 **`pointerup` / `pointercancel` 入口（任何 `press.moved` 提前 `return` 之前）**无条件刷新 `lastPointerTapAt`；合成 `click` 仅在无活跃指针且距上次 `pointer` 事件超过 `300~450ms` 时作为兜底触发：

```js
const now = performance.now();
if (type === 'pointerdown') {
  lastPointerTapAt = now;
  if (handleUiTap(screen.x, screen.y)) {
    uiPointerId = event.pointerId;
    return;
  }
}
if (type === 'pointerup' || type === 'pointercancel') {
  lastPointerTapAt = now; // 必须在 moved / 超时提前 return 之前无条件刷新
  if (event.pointerId === uiPointerId) uiPointerId = null;
  if (press && press.moved) { press = null; return; }
  ...
}
if (type === 'click' && uiPointerId === null && now - lastPointerTapAt > 350) {
  handleUiTap(screen.x, screen.y);
}
```

---

## <a id="bc-10"></a>BC-10：拖动摇杆高频重绘 `CanvasTexture` HUD 导致真机掉帧发烫

### 现象
- 静止或轻点时 60 FPS 流畅，但手指在详情页拖动虚拟摇杆时帧率骤降、机身发烫。

### 根因
- 120Hz/240Hz 触摸设备在 `pointermove` 里每次更新摇杆位置都清空并重绘整张 `720×1560` 的 HUD 2D Canvas，再置 `hudTexture.needsUpdate = true`，每帧把数 MB 像素上传到 GPU。

### 标准解法
1. **动静分离**：虚拟摇杆底座/摇杆头/按压光圈拆为正交叠层里的轻量 `CircleGeometry` / `RingGeometry` 3D 网格，拖动时只改 `position` / `scale`，**零纹理上传**。
2. **文字 HUD 脏检查节流**：文字类 HUD 用 `dy.platform.createDirtyUpdater(drawHud, 80, { scope: 'global', equals })`，仅在文案、分数、计时桶位（如 0.1s）或安全区真正变化时才重绘上传。

---

## <a id="bc-11"></a>BC-11：`.webp` 贴图、`.woff2` 字体或 `ctx.roundRect` 真机失效

### 现象
- 贴图全黑、中文显示成方框，或 HUD 绘制直接抛出 `TypeError: ctx.roundRect is not a function`。

### 根因
- 部分抖音真机宿主不支持 `.webp` 纹理与 `.woff2` 字体；旧版 iOS/Android Canvas 2D 未实现 `roundRect`。

### 标准解法
- 打包前将全部 `.webp` 转为 `.jpg`（不透明）或 `.png`（含透明通道），字体统一用 `.ttf` 子集并放在 `fonts/`。
- HUD 圆角矩形统一用 `arcTo` 封装 `fillRoundedRect` / `strokeRoundedRect`，绝不调用 `ctx.roundRect`。

---

## <a id="bc-12"></a>BC-12：画布初始化顺序错误或 `resize` 漏判高度变化

### 现象
- 场景黑屏（画面画到了离屏画布）、Feed 切详情后底部出现大块黑边或点按坐标整体垂直偏移。

### 根因
1. 互动内容容器将**创建的第一块 Canvas** 绑定为屏幕主画布；若先建了离屏 2D HUD Canvas 再建 `new WebGLRenderer()`，或对主画布混用 `getContext('2d')` 与 WebGL，3D 渲染会落到离屏画布或锁死主画布导致黑屏（`check` 报 `h5.canvas-context-conflict` 错误）。
2. 竖屏下 Feed → 详情切换时**宽度通常不变（如均为 390px），只有高度变化（如 761px → 844px）**；若 `resize` 缓存守卫只判断 `width` 变化，就会跳过 `renderer.setSize()` 与 `camera.aspect` 更新。

### 标准解法
- 必须先创建 `new WebGLRenderer({ canvas })` 接管首块屏幕画布，再创建离屏 2D HUD Canvas。
- 视口尺寸缓存判断必须**同时检查 `width`、`height` 与 `pixelRatio`**：

```js
if (
  pixelRatio !== nextRatio ||
  renderer.domElement.width !== Math.round(width * nextRatio) ||
  renderer.domElement.height !== Math.round(height * nextRatio)
) {
  pixelRatio = nextRatio;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
}
```

---

## <a id="bc-13"></a>BC-13：安卓 Adreno 真机 GLB 材质名含 UUID 导致 `Shader Error 1282`

### 现象
- Web 模拟器与 iOS 真机完全正常，但上安卓高通 Adreno 真机（如 Xiaomi 12 Pro）后，部分 `.glb` 模型黑屏或消失，CDP 控制台报 `THREE.WebGLProgram: Shader Error 1282 - VALIDATE_STATUS false` 与 `ERROR: 0:2: '12830439ecb1' : Invalid Floating point exponent`。

### 根因
- Three.js 编译材质着色器时会自动把 `material.name` 拼入顶部宏 `#define SHADER_NAME <material.name>`。
- Tripo3D / Blender 等导出的 GLB 常包含带连字符 UUID 的材质名（例如 `tripo_material_d04412d4-ad0a-456c-b1a5-12830439ecb1`）。高通 Adreno 驱动的严格 GLSL 预处理器会把 `-12830439ecb1` 拆词为数字 `12830439` + 非法指数 `ecb1` 并直接编译失败，即便着色器正文从未引用 `SHADER_NAME`。

### 标准解法
1. **适配层（已兜底）**：`h5-adapter/src/env/canvas/context.js` 已包装 `ctx.shaderSource`，对 `#define SHADER_NAME <raw>` 这一行自动清洗为合法 GLSL 标识符（非 `[A-Za-z0-9_]` 字符替换为 `_`）。
2. **业务侧（防御加固）**：加载 GLB 后顺手归一化所有材质名称：
```js
gltf.scene.traverse((obj) => {
  const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
  for (const m of mats) {
    if (m && typeof m.name === 'string') {
      m.name = m.name.replace(/[^A-Za-z0-9_]+/g, '_') || 'Mat';
    }
  }
});
```

### 排查与回归验证
- 安卓真机验收日志检索 `Shader Error` 与 `Invalid Floating point exponent`，确认 0 报错且模型完整出画。

---

## <a id="bc-14"></a>BC-14：安卓真机启动/切详情页 >10s 阻塞与主画布 2D/WebGL 锁死

### 现象
- 桌面 Chrome 模拟器正常，但上安卓真机后 Feed 首屏或切入 Detail 触发超过 10 秒主线程卡死（`cdp timeout` / 黑屏掉帧）；或 Feed 用 2D 画封面、Detail 切 Three.js 时报 `null.setTransform` / 黑屏。

### 根因
1. **重型同步阻塞主线程**：部分超重场景首帧或切详情页同步执行 `new PMREMGenerator(renderer).fromScene(...)`、`renderer.compile(scene, camera)`、或用 `setTimeout(() => buildWorld(), 900)` 在到期时一次性同步阻塞 `> 3s`；叠加 `setPixelRatio(Math.min(dpr, 2))` 在高分屏安卓上放大 GPU 填充压力。
2. **主画布上下文锁死**：同一块上屏 `<canvas>` 一旦在 Feed 调用 `getContext('2d')`，宿主就将其锁定为 2D 上下文，Detail 再创建 `WebGLRenderer` 会直接失败。

### 标准解法
- **统一主画布上下文**：Three.js 工程的 Feed 与 Detail 必须共享主 WebGL 画布，2D HUD 仅绘制在离屏 `document.createElement('canvas')` 再通过 `CanvasTexture` 合成（且避免每帧大半径 `shadowBlur`）。
- **只对实测长阻塞做原函数内分帧（严禁自造离线二进制格式或降质）**：原版世界构建 `< 1.5s` 时直接原样运行；仅当实测阻塞 `> 1.5s` 时，在原函数内部按阶段分帧 `yield`（每帧 ~6–8ms），绝不另写自定义 `world.bin` 离线序列化器，也不剥离贴图或把 PBR 降级成 Phong（见 [BC-17](#bc-17)）。
- **像素比与分级门禁**：统一 `setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))`；必清零硬故障类 `h5.canvas-context-conflict`、`perf.three-uncapped-dpr`、`perf.three-main-canvas-2d-mix`；提示类 `perf.three-sync-pmrem`、`perf.three-sync-compile`、`perf.three-postprocessing-chain` 仅在实测阻塞/掉帧时延迟或轻量替代。

### 排查与回归验证
- 运行 `douyin-interact-bridge-cli check <工程> --json`，确认硬故障错误与告警为 0，对照 `orig.png` 视觉一致，并在真机复测首屏与切页无长阻塞。

---

## <a id="bc-15"></a>BC-15：Android Krypton WebGL2 误判导致 `SkinnedMesh` 人物整批隐身

### 现象
- 同一个 Three.js r160 打包 ZIP 在 Chrome 与 iPhone 14 上骨骼角色正常渲染，但在 Android 真机上刚体武器/地面可见、全部 `SkinnedMesh` 人物隐身，控制台每帧刷屏 `WebGL: INVALID_OPERATION: useProgram: program not valid`。

### 根因
- Android 抖音 Krypton 的 `webgl2` 包装器返回的 `ctx.constructor` 为 `Object` 或不可改名的 `WebGLRenderingContext`，Three.js r160 按 `gl.constructor.name === 'WebGL2RenderingContext'` 误判为 WebGL 1 后省略 `#version 300 es`，但 r160 内置 `skinning_pars_vertex` 无条件使用了 GLSL 3.00 的 `textureSize`/`%`/`texelFetch` 导致全部骨骼着色器编链失败。

### 标准解法
- 升级 CLI 重新打包：适配层（`h5-adapter/src/env/canvas/context.js`）已自动将 Android/iOS Krypton 的 WebGL2 构造器归一化为 `WebGL2RenderingContext`（使 `isWebGL2 === true`），并在真 WebGL 1 降级环境下重写 `getBoneMatrix`/`getBatchingMatrix` 为 GLSL ES 1.00。

---

## <a id="bc-16"></a>BC-16：`hudCanvas.toDataURL()` 刷帧上传卡顿降画质 + `PerspectiveCamera` 横向拉伸 HUD

### 现象
- Android 真机 3D 人物已正常渲染，但帧率频繁跌至 3–8 FPS 严重卡顿、游戏内置画质自适应被拖垮到最低档（阴影关闭、分辨率降到 `0.66×` 整体发糊），同时 HUD 按钮与文字横向拉伸 2 倍以上并被左右裁切。

### 根因
1. 误以为宿主 WebGL2 `texImage2D` 不能直接接受 2D Canvas，在帧循环中周期性调用 `hudCanvas.toDataURL()` 生成整屏 PNG Base64 再赋值给 `Image.src`（5 分钟实测触发 17,610 次 PNG 编解码与 Krypton 资源解析），把主线程彻底打满并连带触发 3D 画质自适应降档。
2. 用 `PerspectiveCamera(90, aspect)` 渲染 `2×2` 的 HUD 平面（竖屏 `aspect ≈ 0.45` 时可见宽仅 `0.9`），导致 HUD 被横向拉伸 `2.22×` 并裁切左右边缘。

### 标准解法
- **直接用 `THREE.CanvasTexture(hudCanvas)`**：`h5-adapter` 与双端 Krypton 原生支持离屏 2D Canvas 直传 WebGL 纹理，只需在内容脏检查命中时置 `texture.needsUpdate = true`（`generateMipmaps = false`、`minFilter = LinearFilter`），彻底删除 `toDataURL()`（`check` 规则 `perf.three-canvas-todataurl` 会自动告警）。
- **HUD 叠层统一用正交相机**：`new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)`（相机放 `z = 1`）+ `new THREE.PlaneGeometry(2, 2)`，并与视口宽高比对齐绘制，严禁使用 `PerspectiveCamera` 叠全屏 HUD。

---

## <a id="bc-17"></a>BC-17：预防性过度优化（离线 `world.bin` / 批量 PBR→Phong / 盲目砍植被）导致毁模变色与加载倒退

### 现象
- 原版在真机本可 85–105 FPS 流畅运行的 3D 作品，转换后反而出现严重画质劣化与性能倒退：
  1. 程序化油画山谷场景（如 Castle Valley）变成黑球上浮着橙色色块、城堡与村庄消失，且包体暴涨 4 倍（`2 MB → 8.3 MB`）、冷启慢 4.5 倍（`6s → 27s`）；
  2. 写实港口场景被批量降级为塑料光照且第一人称手臂消失，DrawCall 仍高达 330、加载 31s 并伴随卡顿闪烁；
  3. 百万面重场景盲目砍半植被后仍仅 12 FPS，因真正瓶颈（大批量 `InstancedMesh` 冗余 `castShadow` 与逐帧反射/阴影重算）未被触及。

### 根因
1. **无证据提前重写原世界数据管线**：担心程序化 `buildWorld()` 超过 500ms，自行编写 `tools/bake.mjs` 导出 14.9 MB `world.bin` + 运行时解析器，误将 `aDir`/`aNormal`/`aColor` 绑成逐顶点 `BufferAttribute` 而非逐实例 `InstancedBufferAttribute`，全场景实例着色器读取错误属性变色消隐；调试时还误留 `gl_FragColor = vec4(vC1, 1.0)` 丢弃笔触质感，并把几十 KB 源码变成十几 MB 静态资源反拖垮下载与解析。
2. **一刀切材质/部件降级打偏瓶颈**：为消除提示类 `perf.*` 告警，手写 `material-lite` 批量将 `MeshStandardMaterial`/`MeshPhysicalMaterial` 降级为 `MeshPhongMaterial`、删减子部件或把 3D Feed 退化成静态海报，既毁还原度又未解决 DrawCall、冗余阴影和过度绘制等真瓶颈。

### 标准解法
- **原码 1:1 直迁优先**：原版程序化世界算法、自定义着色器、PBR 材质、模型子部件与实时 3D Feed 默认原样保留；**严禁**手写离线二进制序列化器替换原世界生成，**严禁**批量 PBR→Phong 降级或删除手部/武器/场景部件。
- **按实测瓶颈分层调优**：先做零画质损失基线（`dpr <= 1.5`、关离屏 MSAA、阴影 `≤ 1024`）；只有实测构建 `> 1.5s` 时才在**原函数内按阶段分帧 `yield`**；只有实测 `< 30 FPS` 时才优先优化低视觉损失真瓶颈（关大批量 `InstancedMesh` 冗余 `castShadow`、阴影刷新降频、过密镜面/反射降频）。
- **视觉对照一票否决**：`selftest` 看图发现颜色、轮廓或核心物体与 `orig.png` 明显不符时，立即回退到原源码实现，绝不留着调试代码打包交付。

---

## <a id="bc-18"></a>BC-18：iOS 真机自定义着色器 `uniform` 数组动态下标触发 BIF0 读故障

### 现象
- Web 模拟器与 Android 真机渲染、交互完全正常，但在部分 iOS 真机（如 iPhone 12 / AppleMetalGLRenderer）运行数十秒进入对应材质分支后，进程触发 `signal 6` 异常退出，系统崩溃日志记录 GPU BIF0 读故障（`gpuEvent`）。

### 根因
- 顶点或片元着色器中对 `uniform` 值类型数组使用了非字面量动态下标，例如 `uSpine[i]`、`bend[i+1]`、`sear[ax]`、`spices[face]` 或 `for` 循环里的 `pods[i]` / `pods[i+1]`。
- 部分 iOS 图形驱动在编译和执行动态索引的 `uniform` 数组时可能出现越界或地址计算异常并触发 GPU 读故障。

### 标准解法
- **硬性禁令**：编写或迁移自定义 GLSL 顶点/片元着色器时，**不允许对数组（特别是 `uniform` 数组）写动态下标**（包括 `arr[i]`、`arr[i+1]`、`arr[idx]` 等非常量索引，循环内亦同）；**GLSL 中所有数组调用都必须使用编译期常量下标**（如 `arr[0]`、`arr[1]`、`arr[2]`）。
- **小数组（≤ 32 项）**：封装成每支固定常量下标的 `if` 选择器函数，保持原声明的精度限定符（`lowp` / `mediump` / `highp`；`bool` / `bvec*` 不加精度）和原有条件编译范围（`#ifdef`），未命中分支兜底返回第 `0` 项，避免越界访存。
- **大数组（> 32 项或大型矩阵数组）**：拆为分批绘制，或改用 `DataTexture` 纹理查表替代数组下标。
- **边界说明**：不要修改 Three.js 库源码；适配层不做运行时 GLSL 动态改写，业务和转换产出源码必须直接写成常量下标，并清零 `cli check` 的 `ios.dynamic-uniform-index` 告警。

完整可编译示例（同时包含 `uniform` 声明与选择器函数）：

```glsl
#ifdef USE_SEG
uniform mediump vec2 uSeg[4];

mediump vec2 readSeg(mediump int idx) {
  mediump vec2 val = uSeg[0];
  if (idx == 1) val = uSeg[1];
  if (idx == 2) val = uSeg[2];
  if (idx == 3) val = uSeg[3];
  return val;
}

mediump float evalSeg(mediump int i) {
  mediump vec2 s = readSeg(i);
  return s.x + s.y;
}
#endif
```

> GLSL ES 3.00（`#version 300 es`）下可将选择器形参写为 `highp int idx`，若调用方下标为 `uint` 则显式传 `int(idx)`。

### 排查与回归验证
- 运行 `douyin-interact-bridge-cli check <工程> --platform mobile --json`，排查全部 `ios.dynamic-uniform-index` 提醒（静态扫描不覆盖跨文件或运行时拼接的着色器，仍需人工复核动态拼装路径）。
- 用原材质重新打包并在抖音 iOS 真机冷启动持续交互复测，触发全部相关材质分支，确认画面无偏色/缺失且无新增 GPU 读故障日志或异常退出。

---

## 新增 Badcase 记录模板

后续真机排查或无头复核发现新单点问题时，按以下 4 段格式追加到本文件并同步更新顶部速查索引表：

```markdown
## <a id="bc-xx"></a>BC-XX：问题简短标题

### 现象
- （模拟器 vs 真机表现差异、复现路径）

### 根因
- （具体 API / 宿主差异 / 实测日志证据）

### 标准解法
- （可直接复用的代码或配置改造）

### 排查与回归验证
- （自动化单测、grep 检查或真机/自检核对步骤）
```
