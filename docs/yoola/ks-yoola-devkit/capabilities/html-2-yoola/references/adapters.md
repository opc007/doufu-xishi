# 项目与平台接口

原生直绘项目使用 [createGame(api)](native-ui.md) 接入平台宿主和真实业务模块。场景节点、模板及浏览器调用改写只用于兼容编译。

## 编译与边界

`compile-html.mjs` 读取 HTML 中普通脚本、外链与内联样式，使用语法树处理浏览器全局和节点属性。构建后脚本仍是普通函数，没有 eval。内置引擎提供场景树、CSS 子集解析、布局、命中、滚动、SVG 和 Canvas2D 绘制。

ES modules、动态代码、网络、Worker、复杂布局、WebAudio、浏览器文件下载、云存档和付费服务需单独适配；工具会拒绝一部分不支持输入，其余仍须通过实际路径检查。不要为了让构建成功而删掉玩法。

已有大型项目可以复用已验证的转换器和运行时，使用下面的导出清单。业务函数名、日期、测试数据、特殊字体、服务协议与组件选择放在项目目录，不修改通用 Skill 来硬编码某一个游戏。

## 导出清单

所有文件路径相对清单文件。`devkit` / `devkitVersion` 可省略，由工具使用包内 SDK 的路径与版本；显式指定值仍优先并校验一致性。导出后记录 `devkit-lock.json`，打包沿用锁定入口与指纹。目标为独立的新目录；只有带本工具生成标记的目录才允许显式 `--rebuild`，其 `package/` 是构建产物，编辑应回到源文件。

```json
{
  "name":"My Canvas Game",
  "output":"game-yoola",
  "engineGlobal":"CanvasPortEngine",
  "engineSettings":{"immediateReady":true},
  "modules":[{"source":"build/engine.js","destination":"gameplay/engine.js"}],
  "assetRoots":[{"source":"source/images","prefix":"images/","destination":"res/Image/game"}],
  "resourceOverrides":{},
  "homeAssets":["images/title.png"]
}
```

引擎需暴露 `start(host, settings)` Promise。通用编译器输出的引擎满足该接口。保留已有引擎的专用启动完成信号时，关闭 `immediateReady`，由项目适配器连接其真实就绪条件。

图片、音频、字体按类型整理；`resourceOverrides` 可将某个源资源替换成等价的本地格式，例如经过实际截图确认的字体子集 TTF：

```json
{"fonts/ui.woff2":{"source":"fonts/ui-subset.ttf","destination":"res/fonts/ui-subset.ttf"}}
```

`homeAssets` 必须根据冷启动资源记录覆盖首次进入、不同测试数据和 DPR 所需的首帧资源；不能为了减小主包把真正的首帧资源移到可扣除目录。字体子集要覆盖全部界面和数据字符，并记录用户输入字符的字体回退。

## 浏览器预览视口

独立预览需要在桌面保持原游戏方向时，在清单的 `engineSettings.previewViewport` 填入已记录的参考 `{width,height}`。两轴必须为正有限数字；省略时保持全视口行为。它只控制浏览器宿主：宽桌面或方向不同时按参考比例居中，窄屏同方向继续使用实际视口，DPR 仍按设备值绘制；`?baseline=1` 保持验收配置的原视口。原生主画布不套此预览布局。

滚轮测距容器须按相同比例固定居中，内部画布维持 sticky 以测量真实滚动距离，不能再由项目脚本叠加 absolute/translate 覆盖内部画布的 sticky。仅在尺寸变化或绑定完成时写 CSS，不在每次 `size()` 查询时反复序列化或写样式。输入按画布实际边界反算逻辑坐标；测试工具也须把场景矩形正向映射到页面坐标。检查真实 file:// 的宽屏、窄屏、resize、滚轮后位置、触摸命中和字体音频；只检查静态居中截图不足以证明可操作。

## 项目适配器

可选业务文件在启动文件之前设置 `window.AIGCUtils.ProjectPort`：

- `extendHost(host)`：连接项目随机数、替代服务和宿主扩展。
- `prepare(engine, host, {baseline})`：测试 fixture 或生产布局；生产场景仍需单独验证。
- `fidelity(engine)`：返回 `{ready, getState, getFullState, getUIState, settle}` 中实际支持的接口。

通用引擎也会转接源代码中的 `window.__fidelity.getState()`。不要在没有状态导出的情况下返回固定对象伪装检查通过。

`host.moduleReady(key, global)` 是大型项目连接旧平台服务的可选扩展；引擎需要在真实模块执行后调用。不是所有第三方引擎都有此接口。

## 组件与资源

`bake-components.mjs` 在参考输入路径的检查点，冻结组件的几何、静态内容、透明背景与状态，分别输出 `skins*.generated.js` 和对应 PNG 文件夹。编译时通过 `--skins` 引入；导出时将每个贴图目录加到 `assetRoots`，prefix 与 metadata 中路径一致（例如 `skins@3x/`）。

贴图必须命中相同组件、尺寸、文字和状态，动态内容变化后实时绘制。禁止把整页截图当作游戏引擎。声明式数据可在构建时压缩；只解压 JSON，不解压后 eval 业务代码。

显式 `--skins` 路径缺失或没有材质表/字体度量时，编译器在写出产物前报错；只采字体度量和部分 DPR 仍允许。检查 `compile-report.json` 记录的实际材质根、文件 SHA256 和三种倍率的 key/variant 数，再导出候选。一个确实存在但仅包含追加片段的目录，仍可能不是项目的完整交付表；不能只凭编译成功或目录编号判断。续做对照上一冻结工程的真实输入和材质数量，禁止把局部增量当成完整表。

## 平台流程

优先读锁定 devkit 的入口、Canvas 能力和 API 封装。模板工程保留锁定 main.js 与规定的渲染挂接；独立引擎包使用该版本明确提供的引擎入口。本工具当前的导出器走 `0.0.20` 的 `other` 路径，不能用于伪装一个仍依赖浏览器 DOM 的网页。

原生 Canvas2D 宿主先通过官方 helper 获取唯一主画布；图片、离屏画布、字体、音频、存储和设备能力走官方封装。不得为了取得画布去初始化一个额外 WebGL 主循环。

触摸通过单独的 `kwaiOpenApi/kwai-touch.js` 扩展处理，`KwaiTouch.bind(handlers)` 转接平台的开始、移动、结束和取消四类回调，返回可重复调用的解绑函数。不要在原生画布调用浏览器事件方法；0.0.20 的触摸文档与 KwaiBase 实现存在差异，应以实际 SDK 和设备能力为准。宿主不对触点除以 DPR，跟踪首个手指，忽略其他手指的抬起；切后台或取消时清除本次手势，不触发点击。该扩展不会改写原始 SDK，也不会在 H5 模式注册原生触摸。

原生存储桥接将大字符串按 100,000 个 UTF-16 码元分片，最后提交索引；写入失败保留上一个完整版本，缺片报错而不返回空存档。平台总缓存额度仍由 SDK 执行。已测大段中文、单键体积限制、替换失败和旧片清理。

浏览器适配器只提供预览用图片、Canvas、字体、键盘和滚轮桥接；原生 `game.js` 不加载它。原生和浏览器加载相同引擎及项目逻辑。生成的 `locked-files.json` 是官方文件快照哈希，`audit-package` 会验证它们未改动。

实际平台运行、音频格式与回调、字体和 GPU 差异必须用测试版本验证。本地通过并不代表平台审核、真机或真实广告已经通过。


## 空资源和保存协议的回归

空的 img.src 可以是先创建、随后补图的占位状态。此时不要调用素材解析器；清空或移除 src 后，旧异步加载也不得再触发当前节点的 load 回调。非空的未知路径仍须报错，不能吞掉资源校验。动态创建 option 时，value 属性需反映到 select.value，不能只验证静态 HTML 选项。

迁移旧云存档为本机存档时，检查所有玩法的提交入口是否仍要求旧协议。只适配需要的业务入口，不全局伪造云协议就绪；保留原记录校验、待提交快照、确认后继续及重试语义。实际本机写入后读回核对，再向原保存事务返回成功。测试开局失败后重试、奖励已计入但写入失败后重试，验证不重复扣取、不重复发奖，并保留经营库存。

## 原生短音效与 Web Audio 迁移

原小游戏用 AudioContext 合成音效而平台不提供该浏览器接口时，不注入空对象。保留浏览器的原始合成；为原生端在项目中编写只用于构建的 HTML 音频 harness，`window.exportAudioBank()` 调用原合成函数，通过 OfflineAudioContext 返回 `{name, buffer: AudioBuffer}` 列表，再执行 `render-audio-bank.mjs --entry ... --out ...`。它拒绝空、非有限和静音 PCM，输出 WAV 的时长、RMS 和哈希。原函数提取、有限音色/变体、输出增益与滤波参数保存在项目，不写进通用 Skill。不能用随意生成的替代声当成原音色还原。

把 WAV 目录用 assetRoots 映射到原生 Audio 资源。原生宿主提供 `NativeEffects.play(资源键,{volume,rate})` 与 `stopAll()`，通过独立 kwai-audio-voices 扩展和宿主共享[临时媒体文件](cdn-preflight.md#端内缓存与启动恢复)，最多 4 路。取消等待加载的音效，结束或错误时销毁，切后台立即停止。保留官方 SDK 原件。业务适配仍要沿用原静音、音量、节流、暂停和退出条件。不能只测 BGM 播放就宣称打击、擦拭、落珠或奖励提示音均正常。`rate` 是否实际支持、声道空间效果和端内听感另由目标设备验证；原始连续参数映射到有限变体时要披露范围。

大量局部材质会让资源映射与主包元数据变大。`optimize-skins` 对编码内容去重，采用检查冲突的短 SHA256 文件名，保留完整 SHA256、原资源映射与逐像素 RGBA/尺寸报告；不删除密度或外观状态，不缩小纹理。重新计算主包/CDN 排除口径并审计完整资源表。

合并后再运行 `optimize-skins` 时，以三张表的真实引用复制图片，未引用的旧文件不会进入新根；保留原根和完整字段/顺序/RGBA对照，不删任何仍引用的状态或倍率。资源名或目录变化后不要沿用过期homeAssets：先按优化映射更新已知项，再从真实冷启动的Canvas drawImage传播链（包括离屏合成和大图切片）重采全部DPR及目标屏幕的首帧，保留全部请求记录。导出的Unknown first-frame resource是需修正名单的错误，不能隐藏；只有有证据的旧未引用项可以离开新根，真正绘制的首帧资源仍全部进主包。
