# douyin-interact-bridge-sdk（3.0）

互动内容代码通过全局 `dy` 用抖音提供的能力：画布、图片、字体、触摸、振动、音频、视频、原生界面。接口的完整定义在参考模板（`template` 生成的）的 `.dy/dy.d.ts`，拷进工程后编辑器里有提示。

**互动内容代码里看不到宿主的 `tt`**：CLI 编出的产物入口先装好 `dy`，再隔离全局 `tt`。网络请求等宿主能力统一经 `dy` 提供（例如 `dy.request` 内部封装调用 `tt.request`），业务代码不要直接写 `tt.xxx`；早期的 `openplay` SDK 已换成 `douyin-interact-bridge-sdk`，`check` 看到脚本里用 `openplay` 会提醒 `h5.legacy-sdk`。

## 怎么接

| 工程 | 怎么接 | 用法 |
|---|---|---|
| Canvas 2D 新互动内容、已有的 three.js 等 H5 互动内容 | `index.html` 里在互动内容脚本之前 `<script src="douyin-interact-bridge-sdk.js"></script>`。`douyin-interact-bridge-sdk.js` 和类型声明 `.dy/dy.d.ts` 从 `template` 生成的参考模板里拷进工程。`check` 会把 CLI 自带的那一版编进产物 | 全局 `dy` |
| 互动内容产物（`game.js` + `game.json`） | 不用引入：`check` 给产物的每个 JS 模块包一层，模块里直接就有 `dy`（`tt` 是 `undefined`） | 全局 `dy` |

H5 互动内容的大部分能力照常用浏览器的写法就行，适配层会接到宿主上：`document.createElement('canvas')`、`Image`、`Audio`、`FontFace`、pointer 事件、`requestAnimationFrame`、`visibilitychange`。浏览器没有的（振动、视频合成等）再用 `dy`。

## 调用约定

- **核心接口一定有**：`createCanvas`、`createImage`，四组触摸事件 `onTouchStart`、`onTouchMove`、`onTouchEnd`、`onTouchCancel` 及对应的 `off`，生命周期 `onLifecycleChange` / `offLifecycleChange`，以及容器能力 `getSafeArea` / `onSafeAreaChange` / `offSafeAreaChange` / `onMemoryWarning` / `offMemoryWarning` / `triggerGC` / `deferFeedReady`。
- **可选接口**随宿主版本、设备和浏览器提供，如振动和音频中断监听。调用前检查对应方法。

  ```js
  if (typeof dy !== 'undefined' && typeof dy.vibrateShort === 'function') dy.vibrateShort({});
  ```

- **回调式接口**收一个 `options`：`success(result)` 给结果，`fail(error)` 给 `errMsg`（可能还有 `errNo`），`complete` 成功失败都会调；三个都可以不传。没有 Promise 版本。接口存在也可能因为权限、资源失败，失败时互动内容照常能玩。
- **成对的 on/off 接口**用原函数解绑。`watchSafeArea` 则返回订阅句柄，退出时调用其 `unsubscribe()`。

## 能力清单

`dy` 不提供玩家文字录入接口。触摸事件可用于 Feed 点按和详情页安全区内的点按、拖动。

| 类别 | 接口 | 注意 |
|---|---|---|
| 画布、图片 | `createCanvas`、`createImage`（核心）；`loadFont`、`createBuffer`、`inflate`、`setPreferredFramesPerSecond`、`onWindowResize` / `offWindowResize` | H5 互动内容用 `document.createElement('canvas')`、`new Image()`、`FontFace` 就行；第一次 `createCanvas` 拿到的是屏幕画布 |
| 触摸 | `onTouchStart`、`onTouchMove`、`onTouchEnd`、`onTouchCancel` 和 `off`（核心） | 事件里 `changedTouches[i].screenX`、`screenY`；Feed 里只用点按 |
| 振动 | `vibrateShort`、`vibrateLong` | 点中、得分时给一下触感 |
| 音频 | `createInnerAudioContext`、`getAudioContext`、`onAudioInterruptionBegin` / `End` | Web Audio 可解码、播放[包内预制音频](resources.md#音频)。来电等中断时暂停，结束后按原状态恢复。 |
| 视频 | `createVideo`、`createOffscreenVideo`、`chooseVideo`、`saveVideoToPhotosAlbum`、`addAudioTrack`、`mergeVideo` | Web 预览支持用包内素材或同源临时文件合成视频。Web 忽略 `chooseVideo`，`saveVideoToPhotosAlbum` 发起浏览器下载。相册授权用真机验证 |
| 原生界面 | `createInteractiveButton`、`showModal`、`showActionSheet`、`showToast` / `hideToast`、`showLoading` / `hideLoading` | **容器规范不允许业务弹窗、Toast**：Feed 里一律不用；详情页里也不拿它们做业务提示，结果画在画面里 |
| 内存与 GC | `onMemoryWarning` / `offMemoryWarning`、`triggerGC` | 低内存告警独立于生命周期，注册不发初始事件，`level` 为可选字段（仅 Android 可能提供）；`offMemoryWarning` 须传同一函数引用，勿用返回值取消；`triggerGC` 仅在切关释放引用后按需调用，勿在每帧或告警回调中触发 |

本地模拟器和直接用浏览器打开时，dy 提供画布、图片、基础音视频、尺寸变化和触摸事件，以及浏览器支持时的振动。相册授权、音视频合成和原生按钮要在抖音里验证。`preview` 按模拟作品 ID 和作品名把云存档存在浏览器的 localStorage 里。同一浏览器和站点重开相同作品时，可以验证写入后读回。直接用浏览器打开源码的 `index.html` 时，`dy.loadArchive()` 和 `dy.saveArchive()` 返回失败，互动内容要照常能玩。

音视频起播、视频首帧与 seek、异步成功结果、场景取消按 [SDK 调用时序](sdk-timing.md) 接入；该文档集中提供可复制示例及模拟器、check 的覆盖边界。公共 SDK 保留原生调用语义，不自动等待、重试或销毁。

## 生命周期

生命周期只有一个入口：统一用 `dy.onLifecycleChange(fn)`。注册时同步回调一次当前状态，之后下面几种变化都回调同一个函数；同一个函数重复注册只算一次，退出时用同一个函数调用 `dy.offLifecycleChange(fn)` 取消。

| 什么时候 | 回调的 `type` | 互动内容要做的 |
| --- | --- | --- |
| 注册的那一刻 | `init` | 按 `scene` 显示 Feed 或详情；`scene` 为 `null` 时先按 Feed 点按规则 |
| 锁屏、切回桌面等使互动内容隐藏到后台 | `hide` | 停计时、停音乐 |
| 互动内容回到前台，例如玩家从其他应用切回抖音 | `show` | 重设上一帧时间后恢复；需要时读 `showOptions` 里的唤起参数 |
| 互动内容从 Feed 进入详情，或从详情返回 Feed | `scene` | 按 `scene` 切换场景，沿用进度 |

回调参数有 `type`、`visible`（是否在前台）、`scene`（`"feed"`、`"detail"` 或 `null`）；`type` 为 `show` 时还有 `showOptions`，即抖音 `tt.onShow` 的 `query`、`scene`、`refererInfo`、`showFrom`，这里的 `scene` 是入口场景值。

```js
function onLifecycle(state) {
  if (state.type === 'hide') pause();
  else if (state.type === 'show') resume();
  else showScene(state.scene ?? 'feed');
}
dy.onLifecycleChange(onLifecycle);
// 退出时
dy.offLifecycleChange(onLifecycle);
```

验证时，在详情页切后台，检查回调收到一次 `hide`；回前台检查 `show` 和 `showOptions`；再在前台执行 Feed → 详情 → Feed，检查依次收到 `scene` 为 `"detail"` 和 `"feed"` 的回调。直接打开详情时初值可能就是 `"detail"`。

## 内存告警与主动 GC

低内存告警是独立于生命周期的容器事件，由 `dy.onMemoryWarning(fn)` 订阅、`dy.offMemoryWarning(fn)` 取消；主动垃圾回收建议通过 `dy.triggerGC()` 发起。三项方法均为必有容器方法，宿主缺少对应能力时安全为空操作并返回 `void`。

- `dy.onMemoryWarning(fn)` 注册时不发送初始事件，仅在宿主发出告警时回调 `{ level?: number }`（`level` 仅 Android 可能提供，iOS 或未提供时为 `undefined`）。同一个函数重复注册只算一次；业务监听与 `h5-adapter` 共用 SDK 单一原生分发器，互不覆盖。
- `dy.offMemoryWarning(fn)` 必须传入注册时的同一个函数引用；`onMemoryWarning` 返回 `void`，禁止把返回值当作取消函数，也禁止无参调用 `offMemoryWarning()`。
- `dy.triggerGC()` 是无参同步请求，回收时机由引擎决定且可能带来短时卡顿；只在切关或场景卸载并先断开大对象、纹理与音频引用后按需调用一次，不要在每帧、定时器或 `onMemoryWarning` 回调里触发。

```js
function onMemoryWarning(event) {
  clearOptionalCaches();
  if (typeof event.level === 'number' && event.level >= 15) evictInactivePools();
}
dy.onMemoryWarning(onMemoryWarning);

// 离开场景、断开大对象引用后
dy.offMemoryWarning(onMemoryWarning);
disposeSceneResources();
dy.triggerGC();
```

## 互动内容 1.0 要的能力，现在怎么做

容器相关能力的用法和兜底见下表。

| 能力 | 现在怎么做 |
|---|---|
| 横竖屏 | 详情方向（`deviceOrientation`）与 Feed 方向（`feedOrientation`）均支持 `portrait`、`landscape`，省略默认竖屏（Feed 省略时沿用详情方向）。横屏 Feed 的外壳保持竖屏，详情按 `deviceOrientation` 展示。通过 `dy.onWindowResize`（H5 用 `resize`）按实际视口重排并重算点击坐标 |
| 安全区 | 调用 `dy.watchSafeArea(fn)` 取得初值并订阅变化，按 `safeArea` 和 `avoidAreas` 重排，退出时调用 `unsubscribe()`，`null` 时用 [container.md](container.md) 的保守留边 |
| 交互 | H5 在画布上听 pointer 事件；互动内容产物用 `dy.onTouchStart` 等。Feed 里只用点按，能点的东西不小于 88×88 |
| 存档 | 用 `await dy.loadArchive()`、`await dy.saveArchive(text)` 读写当前玩家和作品的云档，不用创建客户端。所有跨次进度都走云档，先成功读档，再允许保存。单份最多 25KB，真机登录态由宿主请求自带。详见 [互动内容接入](dy.md) |
| 生命周期 | 用 `dy.onLifecycleChange` 一处处理切后台、回前台和 Feed／详情切页，见[生命周期](#生命周期)。已有 H5 互动内容的 `visibilitychange` 照常可用。 |
| 内存与 GC | 用 `dy.onMemoryWarning(fn)` / `dy.offMemoryWarning(fn)` 订阅与按同一函数取消低内存告警（返回 `void`，勿用返回值取消）；切关断开引用后可按需调用一次 `dy.triggerGC()`，见[内存告警与主动 GC](#内存告警与主动-gc) |
| 首屏就绪 | 同步初始化时用 `dy.deferFeedReady()` 取得回调，首屏画好且点按可用后调用。互动内容入口负责单次通知宿主和失败日志 |
| 平台按钮显隐 | 仅外竖场景（外竖里竖／外竖里横）使用平台主按钮时可通过 `dy.setBtnVisibility(show)` 控制展示时机（需 `customDetailEntryButton: true`）；外横场景（外横里竖／外横里横）平台主按钮必须常驻，禁止调用 |
| 详情页切换 | 外竖里竖／外竖里横默认通过自绘入口调用 `dy.enterDetail()`（需 `customDetailEntryButton: true`），也允许纯 Feed 模式不放详情按钮；外横里竖／外横里横（Feed 横屏）必须常驻使用平台主按钮、不允许自定义或控制时机。通过 `dy.onLifecycleChange(fn)` 的 `scene` 获取当前场景及后续切页。进详情待资源就绪后启用详情玩法，回到 Feed 后恢复点按并保留进度。[主行动按钮](container.md#32-按钮与主入口) |

<why>互动内容卡是互动内容在后台预先启动的，没人点、可能没网络，宿主接口也可能在某些版本上没有。互动内容的开局和一局的流程不能依赖任何可选接口成功。</why>

## 排行榜、分享、关注、内容安全

用户要排行榜、分享、关注、内容安全时，告诉用户现在的 SDK 还不支持，不要绕开 `dy` 去找宿主的 `tt`（互动内容里拿不到，`check` 也会提醒）。
