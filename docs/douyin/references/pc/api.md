# 抖音 PC 端 API 契约（`dy` / `GameAPI`）

本文档定义抖音 PC 互动内容在 Worker 运行时（`OffscreenCanvas`）中通过全局 `dy` 可调用的完整接口契约（来源：抖音 PC 运行时 `GameAPI` 协议）。

> **核心约定**：
> 1. **无真实 DOM、无自由文本输入**：PC 渲染基于 `OffscreenCanvas`（`dy.createCanvas()` 第 1 次返回显示主画布，后续返回独立离屏画布，每块画布由首次 `getContext()` 决定上下文类型）；不提供 HTML DOM、`<input>`/`<textarea>`/`dy.showKeyboard*` 或业务外网请求 `dy.request`。
> 2. **可选与渐进下发接口必须做能力探测与兜底**：签名中带 `?` 的方法随宿主版本提供，调用前须判断 `typeof dy.xxx === 'function'`；**特别注意**：`getWindowInfo`、`createWebAudioContext`、`isPointerDown` 虽在最新 Worker 运行时契约中为标准方法，但**当前存量/PPE PC 浏览器宿主可能尚未下发**，直接裸调 `dy.getWindowInfo()` 会报 `TypeError: dy.getWindowInfo is not a function` 并卡死在加载中！务必使用兜底写法：
>    - 视口：`const win = typeof dy.getWindowInfo === 'function' ? dy.getWindowInfo() : dy.getSystemInfoSync()`
>    - 音频：`const ac = typeof dy.getAudioContext === 'function' ? dy.getAudioContext() : (typeof dy.createWebAudioContext === 'function' ? dy.createWebAudioContext() : new (window.AudioContext || window.webkitAudioContext)())`
>    - 指针按下态：`typeof dy.isPointerDown === 'function' ? dy.isPointerDown() : localPointerDown`
> 3. **与 CLI / 上层 SDK 桥接接口配合**：在当前 `pack-pc` 产物与抖音 PC 宿主中，除下方 `GameAPI` 原生契约外，上层 SDK / 适配层还会补充提供 `deferFeedReady`/`reportFirstSceneReady`、`getSafeArea`/`onSafeAreaChange`、`loadArchive`/`saveArchive`、`requestPointerLock`/`isPointerLocked`/`exitPointerLock`（**FPS / 第一人称须在进局、继续及局内点击时同步调用 `dy.requestPointerLock?.()` 隐藏系统光标，暂停/菜单/结算/隐藏时调用 `dy.exitPointerLock?.()` 恢复光标**）、`getLongArticleInfo`/`enterDetail`、`showModal`/`showLoading`/`createInteractiveButton` 等兼容接口；接入时优先遵守本契约签名，并对扩展方法做能力探测与非锁定兜底（例如开始按钮与 FPS 开火不得强绑 `isPointerLocked() === true`）。

## 能力分类速查

| 分类 | 接口 | 关键语义 |
| --- | --- | --- |
| **画布 / 图像 / 字体** | `createCanvas()`、`createImage?()`、`loadFont?(source)` | 第 1 次 `createCanvas()` 返回显示主画布（`OffscreenCanvas`），后续返回离屏画布；`GameImage` 暴露 `src`、`width`/`height`、`naturalWidth`/`naturalHeight`、`bitmap?: ImageBitmap`、`onload`/`onerror`、`destroy()` |
| **音频** | `getAudioContext()`、`createWebAudioContext()`、`createInnerAudioContext?()`、`setVolume?(opts)`、`onVolumeChange?`/`offVolumeChange?` | `GameAudioContext` 面向预渲染音频解码播放：`decodeAudioData(mp3)` → `createBufferSource()` / `createGain()` → `destination`，支持 `resume`/`suspend`/`close` 及节点 `connect`/`disconnect`/`destroy`（`gain`/`playbackRate` 仅含 `{ value }`，不含 `createOscillator` 等合成节点）；`GameInnerAudioContext` 支持 `src`/`autoplay`/`loop`/`volume`/`playbackRate`、只读 `duration`/`paused`/`currentTime`、`play(): Promise<void>`、`pause()`、`stop()`、`seek(time)`、`destroy()`、`onCanplay`/`onError`；`HostVolumeChange` 为 `{ volume, muted }` |
| **视频与离屏绘制** | `createVideo(opts?)`、`createOffscreenVideo(opts?)` | 返回 `GameVideoContext`：`play`/`pause`/`stop`/`seek`/`destroy` 均返回 `Promise<void>`；`paintTo(canvas, x?, y?, sx?, sy?, sw?, sh?)` 同步绘最新帧到 `OffscreenCanvas`（支持无几何铺满、六参 `(dx, dy, sx, sy, sw, sh)` 与四参 `(dx, dy, width, height)`）；事件含 `onCanplay`/`onCandraw`/`onLoadedData`/`onPlay`/`onPause`/`onStop`/`onEnded`/`onTimeUpdate`/`onWaiting`/`onError` 及对应 `off*` |
| **视口 / 系统 / 启动** | `getWindowInfo()`、`getSystemInfo?()`、`getSystemInfoSync()`、`getDeviceInfo()`、`getLaunchOptionsSync()`、`getEnterOptionsSync()`、`onWindowResize?`/`offWindowResize?`、`onFrameRateChange?`/`offFrameRateChange?` | `SystemInfo` 含 `windowWidth`/`windowHeight`/`pixelRatio`/`language` 及可选屏幕/窗口/设备字段；`getWindowInfo()` 返回只读 `{ windowWidth, windowHeight, pixelRatio }`；`LaunchOptions` 含 `path`/`query`/`scene`/`refererInfo`/`group_id`/`subScene`/`shareTicket`/`showFrom`/`launch_from`/`location`；`DeviceInfo` 含 `brand`/`model`/`system`/`platform`/`memorySize?`/`benchmarkLevel?`；`onFrameRateChange` 回调 `{ fps }` |
| **键鼠 / 滚轮 / 触摸** | `isPointerDown()`、`onKeyDown?`/`offKeyDown?`、`onKeyUp?`/`offKeyUp?`、`onWheel?`/`offWheel?`、`onMouseDown?`/`offMouseDown?`、`onMouseMove?`/`offMouseMove?`、`onMouseUp?`/`offMouseUp?`、`onTouchStart?`/`Move?`/`End?`/`Cancel?`（及 `off*`） | `GamePointerEvent` 含 `x`/`y`/`clientX`/`clientY`/`movementX?`/`movementY?`/`button?`/`buttons?`/`changedTouches`；`GameKeyboardEvent` 含 `key`/`code`/修饰键/`altGraph`/`macOS`/`repeat`/`isComposing`；`GameWheelEvent` 含 `x`/`y`/`deltaX`/`deltaY`/`deltaZ`/`deltaMode` |
| **本地存储与剪贴板** | `getStorage`/`setStorage`/`removeStorage`/`clearStorage`/`getStorageInfo` 及对应 `*Sync`；`getClipboardData?()`、`setClipboardData?(opts)` | 异步存储同时支持 `StorageCallbacks` 与 `Promise`；`StorageInfo` 的 `currentSize`/`limitSize` 单位均为 **KiB**；剪贴板为可选能力，调用前须判空 |
| **分包加载** | `loadSubpackage(options: string \| LoadSubpackageOptions)` | 返回 `LoadSubpackageTask`：**既可直接 `await task`，也可 `task.onProgressUpdate(cb)`**，同时支持 `success`/`fail`/`complete`/`onProgressUpdate` 选项回调 |
| **文件系统** | `getFileSystemManager?()` | 会话级 Worker 文件系统：**`ttfile://user` 可写，`ttfile://temp` 只读**；提供 25 个异步方法（同时支持回调与 `Promise`）和 20 个同步 `*Sync` 方法（含 `readCompressedFile*`、`unzip`、`readZipEntry` 与 `open`/`read`/`write`/`fstat`/`ftruncate`/`close` 句柄操作） |
| **生命周期与提示** | `onLifecycleChange?`/`offLifecycleChange?`、`showToast({ title, duration? })` | 注册 `onLifecycleChange` 时首次回调立即上报当前状态 `{ type: 'init' \| 'show' \| 'hide' \| 'scene', visible, scene: 'feed' \| 'detail' \| null }`；`offLifecycleChange()` 省略参数清除全部监听 |
| **抖音宿主桥接与沉浸态** | `getDouyinHostCapabilities?()`、`invokeDouyinHost?()`、`getHostVisibility?()`、`getHostSafeArea?()`、`onHostLifecycleChange?`/`offHostLifecycleChange?`、`onHostSafeAreaChange?`/`offHostSafeAreaChange?`、`reportGameState?()`、`sendLogV3?()`、`enterImmersion?()`、`exitImmersion?()`、`forwardHostInput?()` | 均为可选异步 `Promise` 接口；`reportGameState({ state: 'ready' \| 'error', message? })` 上报运行态；`enterImmersion`/`exitImmersion` 控制沉浸态 |

## 完整 TypeScript 契约声明

```ts
/** SDK contracts shared by game code and the worker runtime. */
export type Pointer = readonly [number, number]
export type Input = Pointer | null

export interface SystemInfo {
  windowWidth: number
  windowHeight: number
  pixelRatio: number
  language: string
  screenWidth?: number
  screenHeight?: number
  windowTop?: number
  windowBottom?: number
  windowLeft?: number
  statusBarHeight?: number
  fontSizeSetting?: number
  platform?: string
  system?: string
  brand?: string
  model?: string
  version?: string
  memorySize?: number
  benchmarkLevel?: number
}

/** Explicit cold-start input supplied by the embedding page. */
export interface LaunchInfo {
  readonly appId?: string
  readonly path?: string
  readonly query?: Readonly<Record<string, unknown>>
  readonly scene?: string
  readonly refererInfo?: Readonly<Record<string, unknown>>
  readonly launch_from?: string
  readonly location?: string
}

/** The subset returned to a game by getLaunchOptionsSync. */
export interface LaunchOptions {
  readonly path: string
  readonly query: Readonly<Record<string, unknown>>
  readonly scene: string
  readonly refererInfo: Readonly<Record<string, unknown>>
  readonly group_id: string
  readonly subScene: string
  readonly shareTicket: string
  readonly showFrom: number
  readonly launch_from: string
  readonly location: string
}

export type FileSystemEncoding =
  | 'ascii'
  | 'base64'
  | 'binary'
  | 'hex'
  | 'ucs2'
  | 'ucs-2'
  | 'utf16le'
  | 'utf-16le'
  | 'utf-8'
  | 'utf8'
  | 'latin1'

export type FileSystemData = string | ArrayBuffer | ArrayBufferView

export interface FileSystemFailure {
  errMsg: string
  errno: number
  code?: string
}

export interface FileSystemCallbacks<T extends object> {
  success?(result: T & { errMsg: string }): void
  fail?(result: FileSystemFailure): void
  complete?(result: (T & { errMsg: string }) | FileSystemFailure): void
}

export interface FileSystemStats {
  readonly mode: number
  readonly size: number
  readonly lastAccessedTime: number
  readonly lastModifiedTime: number
  isFile(): boolean
  isDirectory(): boolean
}

export interface RecursiveFileSystemStats {
  path: string
  stat: FileSystemStats
}

export interface SavedFileInfo {
  filePath: string
  size: number
  createTime: number
}

export interface FileSystemManager {
  getFileInfo(
    options: FileSystemCallbacks<{ size: number; digest: string }> & {
      filePath: string
      digestAlgorithm?: 'sha1' | 'md5'
    },
  ): Promise<{ size: number; digest: string; errMsg: string }>
  getSavedFileList(
    options?: FileSystemCallbacks<{ fileList: SavedFileInfo[] }>,
  ): Promise<{ fileList: SavedFileInfo[]; errMsg: string }>
  removeSavedFile(options: FileSystemCallbacks<object> & { filePath: string }): Promise<{ errMsg: string }>
  saveFile(
    options: FileSystemCallbacks<{ savedFilePath: string }> & { tempFilePath: string; filePath?: string },
  ): Promise<{ savedFilePath: string; errMsg: string }>
  readFile(
    options: FileSystemCallbacks<{ data: string | ArrayBuffer }> & {
      filePath: string
      encoding?: FileSystemEncoding
      position?: number
      length?: number
    },
  ): Promise<{ data: string | ArrayBuffer; errMsg: string }>
  readCompressedFile(
    options: FileSystemCallbacks<{ data: ArrayBuffer }> & {
      filePath: string
      compressionAlgorithm: string
    },
  ): Promise<{ data: ArrayBuffer; errMsg: string }>
  writeFile(
    options: FileSystemCallbacks<object> & {
      filePath: string
      data: FileSystemData
      encoding?: FileSystemEncoding
    },
  ): Promise<{ errMsg: string }>
  mkdir(
    options: FileSystemCallbacks<object> & { dirPath: string; recursive?: boolean },
  ): Promise<{ errMsg: string }>
  readdir(
    options: FileSystemCallbacks<{ files: string[] }> & { dirPath: string },
  ): Promise<{ files: string[]; errMsg: string }>
  rmdir(
    options: FileSystemCallbacks<object> & { dirPath: string; recursive?: boolean },
  ): Promise<{ errMsg: string }>
  access(options: FileSystemCallbacks<object> & { path: string }): Promise<{ errMsg: string }>
  unlink(options: FileSystemCallbacks<object> & { filePath: string }): Promise<{ errMsg: string }>
  stat(
    options: FileSystemCallbacks<{
      stat?: FileSystemStats
      stats?: RecursiveFileSystemStats[]
    }> & { path: string; recursive?: boolean },
  ): Promise<{ stat?: FileSystemStats; stats?: RecursiveFileSystemStats[]; errMsg: string }>
  rename(
    options: FileSystemCallbacks<object> & { oldPath: string; newPath: string },
  ): Promise<{ errMsg: string }>
  copyFile(
    options: FileSystemCallbacks<object> & { srcPath: string; destPath: string },
  ): Promise<{ errMsg: string }>
  appendFile(
    options: FileSystemCallbacks<object> & {
      filePath: string
      data: FileSystemData
      encoding?: FileSystemEncoding
    },
  ): Promise<{ errMsg: string }>
  truncate(
    options: FileSystemCallbacks<object> & { filePath: string; length?: number },
  ): Promise<{ errMsg: string }>
  unzip(
    options: FileSystemCallbacks<object> & { zipFilePath: string; targetPath: string },
  ): Promise<{ errMsg: string }>
  readZipEntry(
    options: FileSystemCallbacks<{ entries: Record<string, { errMsg: string; data: string }> }> & {
      filePath: string
      entries:
        | 'all'
        | {
            path: string
            encoding?: FileSystemEncoding
          }[]
      encoding?: FileSystemEncoding
    },
  ): Promise<{
    entries: Record<string, { errMsg: string; data: string }>
    errMsg: string
  }>

  saveFileSync(tempFilePath: string, filePath?: string): string
  readFileSync(
    filePath: string,
    encoding?: FileSystemEncoding,
    position?: number,
    length?: number,
  ): string | ArrayBuffer
  readCompressedFileSync(options: { filePath: string; compressionAlgorithm: string }): ArrayBuffer
  writeFileSync(filePath: string, data: FileSystemData, encoding?: FileSystemEncoding): void
  mkdirSync(dirPath: string, recursive?: boolean): void
  readdirSync(dirPath: string): string[]
  rmdirSync(dirPath: string, recursive?: boolean): void
  accessSync(path: string): void
  unlinkSync(filePath: string): void
  statSync(path: string, recursive?: boolean): FileSystemStats | RecursiveFileSystemStats[]
  renameSync(oldPath: string, newPath: string): void
  copyFileSync(srcPath: string, destPath: string): void
  appendFileSync(filePath: string, data: FileSystemData, encoding?: FileSystemEncoding): void
  truncateSync(filePath: string, length?: number): void
  openSync(options: { filePath: string; flag?: string }): string
  closeSync(options: { fd: string }): void
  readSync(options: {
    fd: string
    arrayBuffer: ArrayBuffer
    offset?: number
    length?: number
    position?: number
  }): { bytesRead: number; arrayBuffer: ArrayBuffer }
  writeSync(options: {
    fd: string
    data: string | ArrayBuffer
    offset?: number
    length?: number
    position?: number
    encoding?: FileSystemEncoding
  }): { bytesWritten: number }
  fstatSync(options: { fd: string }): FileSystemStats
  ftruncateSync(options: { fd: string; length?: number }): void

  open(
    options: FileSystemCallbacks<{ fd: string }> & { filePath: string; flag?: string },
  ): Promise<{ fd: string; errMsg: string }>
  close(options: FileSystemCallbacks<object> & { fd: string }): Promise<{ errMsg: string }>
  read(
    options: FileSystemCallbacks<{ bytesRead: number; arrayBuffer: ArrayBuffer }> & {
      fd: string
      arrayBuffer: ArrayBuffer
      offset?: number
      length?: number
      position?: number
    },
  ): Promise<{ bytesRead: number; arrayBuffer: ArrayBuffer; errMsg: string }>
  write(
    options: FileSystemCallbacks<{ bytesWritten: number }> & {
      fd: string
      data: string | ArrayBuffer
      offset?: number
      length?: number
      position?: number
      encoding?: FileSystemEncoding
    },
  ): Promise<{ bytesWritten: number; errMsg: string }>
  fstat(
    options: FileSystemCallbacks<{ stats: FileSystemStats }> & { fd: string },
  ): Promise<{ stats: FileSystemStats; errMsg: string }>
  ftruncate(
    options: FileSystemCallbacks<object> & { fd: string; length?: number },
  ): Promise<{ errMsg: string }>
}

export interface SubpackageProgress {
  progress: number
  totalBytesWritten: number
  totalBytesExpectedToWrite: number
}

export interface LoadSubpackageResult {
  errMsg: 'loadSubpackage:ok'
}

export interface LoadSubpackageFailure {
  errMsg: string
}

export interface LoadSubpackageOptions {
  name: string
  success?(result: LoadSubpackageResult): void
  fail?(result: LoadSubpackageFailure): void
  complete?(result: LoadSubpackageResult | LoadSubpackageFailure): void
  onProgressUpdate?(result: SubpackageProgress): void
}

/** Both `await task` and `task.onProgressUpdate(callback)` are supported. */
export interface LoadSubpackageTask extends Promise<LoadSubpackageResult> {
  onProgressUpdate(callback: (result: SubpackageProgress) => void): void
}

export interface GamePointerEvent {
  readonly x: number
  readonly y: number
  readonly clientX: number
  readonly clientY: number
  readonly movementX?: number
  readonly movementY?: number
  readonly button?: number
  readonly buttons?: number
  readonly changedTouches: readonly {
    readonly clientX: number
    readonly clientY: number
    readonly screenX: number
    readonly screenY: number
  }[]
}

export interface GameKeyboardEvent {
  readonly key: string
  readonly code: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly altKey: boolean
  readonly altGraph: boolean
  readonly macOS: boolean
  readonly shiftKey: boolean
  readonly repeat: boolean
  readonly isComposing: boolean
}

export interface GameWheelEvent {
  readonly x: number
  readonly y: number
  readonly deltaX: number
  readonly deltaY: number
  readonly deltaZ: number
  readonly deltaMode: number
}

export interface GameImageLoadEvent {
  readonly width?: number
  readonly height?: number
}

export interface GameImage {
  src: string
  readonly width: number
  readonly height: number
  readonly naturalWidth: number
  readonly naturalHeight: number
  readonly bitmap?: ImageBitmap
  onload: ((this: GameImage, event: GameImageLoadEvent) => void) | null
  onerror: ((this: GameImage, event: { errMsg?: string }) => void) | null
  destroy(): void
}

/** Decode a pre-rendered clip once, then create a source for each playback. */
export interface GameAudioContext extends EventTarget {
  readonly sampleRate: number
  readonly currentTime: number
  readonly state: 'suspended' | 'running' | 'closed' | 'interrupted'
  readonly destination: GameAudioNode
  onstatechange: ((event: Event) => void) | null
  decodeAudioData(mp3: ArrayBuffer | ArrayBufferView): Promise<GameAudioBuffer>
  createBufferSource(): GameBufferSourceNode
  createGain(): GameGainNode
  resume(): Promise<void>
  suspend(): Promise<void>
  close(): Promise<void>
}

export interface GameAudioBuffer {
  readonly numberOfChannels: number
  readonly length: number
  readonly sampleRate: number
  readonly duration: number
}

export interface GameAudioNode {
  connect(destination: GameAudioNode): GameAudioNode
  disconnect(): void
  destroy(): void
}

export interface GameBufferSourceNode extends GameAudioNode {
  buffer: GameAudioBuffer | null
  loop: boolean
  readonly playbackRate: { value: number }
  onended: ((event: Event) => void) | null
  start(when?: number, offset?: number, duration?: number): void
  stop(when?: number): void
}

export interface GameGainNode extends GameAudioNode {
  readonly gain: { value: number }
}

export interface GameInnerAudioContext {
  src: string
  autoplay: boolean
  loop: boolean
  volume: number
  playbackRate: number
  readonly duration: number
  readonly paused: boolean
  readonly currentTime: number
  play(): Promise<void>
  pause(): void
  stop(): void
  seek(time: number): void
  destroy(): void
  onCanplay(callback: (event: { duration?: number; errMsg?: string }) => void): void
  offCanplay(callback?: (event: { duration?: number; errMsg?: string }) => void): void
  onError(callback: (event: { errMsg?: string; errCode?: number }) => void): void
  offError(callback?: (event: { errMsg?: string; errCode?: number }) => void): void
}

export interface GameLifecycleState {
  readonly type: 'init' | 'show' | 'hide' | 'scene'
  readonly visible: boolean
  readonly scene: 'feed' | 'detail' | null
}

export type HostLifecycleState = GameLifecycleState

export interface HostVolumeChange {
  readonly volume: number
  readonly muted: boolean
}

export interface HostFrameRateChange {
  readonly fps: number
}

export interface StorageCallbacks {
  success?(result: { errMsg: string; [key: string]: unknown }): void
  fail?(result: { errMsg: string; errNo: number }): void
  complete?(result: unknown): void
}

export interface StorageInfo {
  keys: string[]
  /** Storage currently used, in KiB. */
  currentSize: number
  /** Total storage available to one game, in KiB. */
  limitSize: number
}

export interface DeviceInfo {
  brand: string
  model: string
  system: string
  platform: string
  memorySize?: number
  benchmarkLevel?: number
}

export interface GameVideoOptions {
  src?: string
  width?: number
  height?: number
  autoplay?: boolean
  loop?: boolean
  muted?: boolean
  volume?: number
  playbackRate?: number
  initialTime?: number
}

export interface GameVideoEvent {
  readonly src: string
  readonly playbackRate: number
  readonly duration: number
  readonly currentTime: number
  readonly position?: number
  readonly videoWidth: number
  readonly videoHeight: number
  readonly width: number
  readonly height: number
  readonly paused: boolean
  readonly muted: boolean
  readonly volume: number
  readonly loop: boolean
  readonly autoplay: boolean
  readonly offscreen: boolean
  readonly errMsg?: string
  readonly errCode?: number
}

export interface GameVideoTimeUpdate {
  readonly position: number
  readonly duration: number
}

export interface GameVideoContext {
  src: string
  autoplay: boolean
  loop: boolean
  muted: boolean
  volume: number
  playbackRate: number
  currentTime: number
  readonly duration: number
  readonly paused: boolean
  readonly videoWidth: number
  readonly videoHeight: number
  readonly width: number
  readonly height: number
  readonly offscreen: boolean
  play(): Promise<void>
  pause(): Promise<void>
  stop(): Promise<void>
  seek(time: number): Promise<void>
  /**
   * Paints the latest frame synchronously into an OffscreenCanvas. With no
   * geometry the frame fills the surface. The documented six-coordinate form
   * is `(dx, dy, sx, sy, sw, sh)`; `(dx, dy, width, height)` is also accepted.
   */
  paintTo(
    canvas: OffscreenCanvas,
    x?: number,
    y?: number,
    sourceX?: number,
    sourceY?: number,
    sourceWidth?: number,
    sourceHeight?: number,
  ): boolean | void
  destroy(): Promise<void>
  onCanplay(callback: (scale: number) => void): void
  offCanplay(callback?: (scale: number) => void): void
  onCandraw(callback: (scale: number) => void): void
  offCandraw(callback?: (scale: number) => void): void
  onLoadedData(callback: (event: GameVideoEvent) => void): void
  offLoadedData(callback?: (event: GameVideoEvent) => void): void
  onPlay(callback: () => void): void
  offPlay(callback?: () => void): void
  onPause(callback: () => void): void
  offPause(callback?: () => void): void
  onStop(callback: () => void): void
  offStop(callback?: () => void): void
  onEnded(callback: () => void): void
  offEnded(callback?: () => void): void
  onTimeUpdate(callback: (event: GameVideoTimeUpdate) => void): void
  offTimeUpdate(callback?: (event: GameVideoTimeUpdate) => void): void
  onWaiting(callback: (event: GameVideoEvent) => void): void
  offWaiting(callback?: (event: GameVideoEvent) => void): void
  onError(callback: (errorMessage: string) => void): void
  offError(callback?: (errorMessage: string) => void): void
}

/** Session capabilities passed to game code by the game layer. */
export interface GameAPI {
  /** Session-scoped Worker filesystem. ttfile://user is writable; ttfile://temp is read-only. */
  getFileSystemManager?(): FileSystemManager
  /** Start a task listed at src/tasks/<name>.ts in this game. */
  createWorker?(name: string): Worker
  /**
   * The first call returns the display surface; later calls return independent
   * surfaces. The game chooses each surface's context on first getContext().
   */
  createCanvas(): OffscreenCanvas
  createImage?(): GameImage
  getAudioContext(): GameAudioContext
  createWebAudioContext(): GameAudioContext
  createInnerAudioContext?(): GameInnerAudioContext
  /** Creates a video instance whose frames can be painted into an OffscreenCanvas. */
  createVideo(options?: GameVideoOptions): GameVideoContext
  /** Creates an offscreen video instance for drawing through paintTo(). */
  createOffscreenVideo(options?: GameVideoOptions): GameVideoContext
  loadFont?(source: string): string | null
  /** Returns the current game viewport dimensions and device pixel ratio. */
  getWindowInfo(): Readonly<Pick<SystemInfo, 'windowWidth' | 'windowHeight' | 'pixelRatio'>>
  getSystemInfo?(options?: StorageCallbacks): Promise<SystemInfo>
  getSystemInfoSync(): Readonly<SystemInfo>
  getDeviceInfo(): Readonly<DeviceInfo>
  getLaunchOptionsSync(): LaunchOptions
  getEnterOptionsSync(): LaunchOptions
  isPointerDown(): boolean
  getStorage(options: { key: string } & StorageCallbacks): Promise<{ data: unknown }>
  setStorage(options: { key: string; data: unknown } & StorageCallbacks): Promise<void>
  removeStorage(options: { key: string } & StorageCallbacks): Promise<void>
  clearStorage(options?: StorageCallbacks): Promise<void>
  getStorageInfo(options?: StorageCallbacks): Promise<StorageInfo>
  getStorageSync(key: string): unknown
  setStorageSync(key: string, data: unknown): void
  removeStorageSync(key: string): void
  clearStorageSync(): void
  getStorageInfoSync(): StorageInfo
  getClipboardData?(): Promise<{ data: string }>
  setClipboardData?(options: { data: string }): Promise<void>
  loadSubpackage(options: string | LoadSubpackageOptions): LoadSubpackageTask
  onKeyDown?(callback: (event: GameKeyboardEvent) => void): void
  offKeyDown?(callback: (event: GameKeyboardEvent) => void): void
  onKeyUp?(callback: (event: GameKeyboardEvent) => void): void
  offKeyUp?(callback: (event: GameKeyboardEvent) => void): void
  onWheel?(callback: (event: GameWheelEvent) => void): void
  offWheel?(callback: (event: GameWheelEvent) => void): void
  onMouseDown?(callback: (event: GamePointerEvent) => void): void
  offMouseDown?(callback: (event: GamePointerEvent) => void): void
  onMouseMove?(callback: (event: GamePointerEvent) => void): void
  offMouseMove?(callback: (event: GamePointerEvent) => void): void
  onWindowResize?(callback: (event: { windowWidth: number; windowHeight: number }) => void): void
  offWindowResize?(callback?: (event: { windowWidth: number; windowHeight: number }) => void): void
  onMouseUp?(callback: (event: GamePointerEvent) => void): void
  offMouseUp?(callback: (event: GamePointerEvent) => void): void
  onTouchStart?(callback: (event: GamePointerEvent) => void): void
  offTouchStart?(callback: (event: GamePointerEvent) => void): void
  onTouchMove?(callback: (event: GamePointerEvent) => void): void
  offTouchMove?(callback: (event: GamePointerEvent) => void): void
  onTouchEnd?(callback: (event: GamePointerEvent) => void): void
  offTouchEnd?(callback: (event: GamePointerEvent) => void): void
  onTouchCancel?(callback: (event: GamePointerEvent) => void): void
  offTouchCancel?(callback: (event: GamePointerEvent) => void): void
  /** Subscribe to visibility and scene changes; the first callback describes the current state. */
  onLifecycleChange?(callback: (state: GameLifecycleState) => void): void
  /** Remove one lifecycle listener, or all listeners when the callback is omitted. */
  offLifecycleChange?(callback?: (state: GameLifecycleState) => void): void
  showToast(options: { title: string; duration?: number }): Promise<void>
  getDouyinHostCapabilities?(): Promise<{ capabilities: string[] }>
  invokeDouyinHost?(request: { method: string; params: unknown[] }): Promise<unknown>
  getHostVisibility?(): Promise<{ hidden: boolean; active: boolean; scene: 'feed' | 'detail' | null }>
  getHostSafeArea?(): Promise<Record<string, unknown>>
  onHostLifecycleChange?(callback: (state: HostLifecycleState) => void): Promise<void>
  offHostLifecycleChange?(callback: (state: HostLifecycleState) => void): Promise<void>
  onHostSafeAreaChange?(callback: (area: Record<string, unknown>) => void): Promise<void>
  offHostSafeAreaChange?(callback: (area: Record<string, unknown>) => void): Promise<void>
  setVolume?(options: HostVolumeChange): Promise<unknown>
  onVolumeChange?(callback: (change: HostVolumeChange) => void): Promise<void>
  offVolumeChange?(callback: (change: HostVolumeChange) => void): Promise<void>
  onFrameRateChange?(callback: (change: HostFrameRateChange) => void): Promise<void>
  offFrameRateChange?(callback: (change: HostFrameRateChange) => void): Promise<void>
  reportGameState?(options: { state: 'ready' | 'error'; message?: string }): Promise<unknown>
  sendLogV3?(options: { eventName: string; params?: Record<string, unknown> }): Promise<unknown>
  enterImmersion?(): Promise<unknown>
  exitImmersion?(): Promise<unknown>
  forwardHostInput?(input: { type: string; [key: string]: unknown }): Promise<unknown>
}

export interface CanvasLike {
  width: number
  height: number
  getContext(type: 'webgl2', attributes?: WebGLContextAttributes): WebGL2RenderingContext | null
}
```
