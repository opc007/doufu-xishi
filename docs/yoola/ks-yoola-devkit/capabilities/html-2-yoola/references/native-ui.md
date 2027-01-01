# 原业务代码与原生界面分离

## 分析与录制

1. 只读识别源入口、业务依赖、渲染入口和平台服务。把动作到结果的调用链写在项目里。覆盖默认数据、长内容、禁用动作、罕见分支、失败、重试、读档与退出。记录源版自身的异常。
2. 运行 start-conversion 后，source/original 是带指纹的输入快照，source/reference 只用于浏览器测量和测试钩子，source/candidate 用于素材本地化。发现遗漏的动态依赖时从来源补齐并重新冻结，禁止直接修改原始快照。
3. 先在参考端测量每种屏幕的安全区、留白、对齐约束、滚动边界、图标、字族、字重、换行和层叠次序。可用 lib/fidelity/lib/layout.mjs 的 captureLayout(page) 离线导出。每个实际回放点也会保存参考端 -layout.json。只记录可视节点，若 truncated 为真，分区域和滚动位置继续采样。结合截图核对伪元素、图集和视觉边界。
4. 固定场景与输入计划后，优先实现最繁忙的一条完整路径，测首帧、首拖和持续帧，再铺开同类组件。每次变化保留同版前后证据。严禁读取回放动作、坐标答案或状态快照驱动正式界面。

## 接回原始规则

编辑工作区的 native-plan.json。下面只演示字段格式，按实际文件与名称填写。

```json
{
  "version": 1,
  "renderer": "native-canvas2d",
  "logic": [
    {"id":"inventory","file":"src/inventory.js"},
    {"id":"turn","file":"index.html","script":1,"symbols":["advance","canAdvance"]}
  ],
  "adaptations":[{"key":"save","reason":"将浏览器存储调用换成宿主的持久化接口，保留版本和读档顺序"}],
  "assetChanges":[],
  "scrollScenes":["详情列表"]
}
```

- 在 native/game.js 或其子模块中用 `import {advance} from 'original:turn'`。ID 对应清单，文件相对于 source/original。优先直接导入完整纯 JS 模块。对普通脚本，用 expose 数组声明要导出的顶层名字。按原版读取状态，用原函数执行真实动作。确认初始化和副作用各发生一次。
- 对 HTML 内联代码，用 script 指定第几个内联 JS 脚本，从 1 开始，不计外链和 JSON。symbols 按顶层声明取出函数、类和绑定，自动包含同一模块的静态词法依赖。独立 JS 文件选 symbols 时省略 script。它不会执行页面，也不会推断动态注册、原型补丁、闭包、对象后续赋值或服务端规则。检查 reports/native-build.json 中的 declarations 和 externalNames，再逐项核对真实调用链。选择过多时拆小依赖边界。
- 对需要保留初始化顺序的混合代码，可改用 `{"id":"core","file":"index.html","lines":[[24,51],[72,97]],"expose":["resolveTurn"]}`。行号是原文件的一基闭区间，递增、不重叠，完整覆盖所需声明与初始化。不要与 script、symbols 混用。顶层必须可解析成模块。压缩的匿名闭包需先建立能验证来源的边界，不能照猜数值重写。
- 业务层直接访问页面时，提取无浏览器依赖的规则，将平台调用、按钮事件与界面通知留在 native/ 的适配代码。把变化记录到 adaptations 并回放相应动作。禁止复制整页 HTML、解析 CSS、保留隐形浏览器或引入老场景树。确实无法提取可执行逻辑时报告依赖缺口，不构造无关规则通过构建。
- 同一批原始声明只导入一份，尤其是随机数、单例与持久化状态。打包器拒绝没有原始模块、声明未进入产物、来源变化、清单变化或换引擎。模块保留字节只证明进入构建，执行正确性由原版和候选逐步比对。
- reports/native-assets.json 记录扫描得到的本地化资源。原图、音频、字体使用相同键。转码、字体子集、九宫格或合图先做视觉和内存对照，在 assetChanges 登记 key、reason。只给确定不再使用的来源加 unused:true 并记录依据。复核动态路径、内嵌数据和遗漏项。清单的 homeAssets 指定首屏，engineSettings.startupImages 指定必要首帧图片。真实加载还需离线和冷启动验证。

## 写 native/game.js

导出一个同步或异步的 `createGame(api)`。原生构建只接受这一业务入口，项目内部可继续使用 ES 模块。可参考 scripts/verify-native-ui.mjs 中的独立小样例，禁止将其中的测试参数带入项目。

| 接口 | 项目职责 |
| --- | --- |
| layout(view) | 尺寸、字体或数据影响几何时重算。用逻辑像素维护可视矩形与热区，复用同一个滚动控制器 |
| paint(ctx,view) | 同步使用 Canvas2D 绘制。宿主已按实际画幅缩放和清屏。不得推进业务、重复解码或在每帧重做完整布局 |
| input(kind,event,view) | 同步返回是否处理的布尔值。按真实坐标、层级与遮挡命中，处理 start、move、end、cancel、wheel、key，未消费返回 false。可见变化时调用 api.invalidate() |
| getState() | 从实际业务对象读出与原版可比较的状态。把数值、时间、选择、滚动及存档结果纳入检查。另可实现 getFullState() |
| settleAssets() | 等待当前未完成的素材加载。异步更新可见内容时主动请求绘制 |
| visibility(hidden)、memoryPressure()、dispose() | 处理暂停恢复、清除非必要缓存、取消手势和销毁计时器 |

- api.host 提供 canvas、size()、images、loadImage(key)、makeCanvas()、fonts、audio 和 storageGet/Set/Remove 等现有宿主能力，先核实实际签名。view 包含 width、height、dpr 和可用的 safeArea。输入使用逻辑坐标。将按钮热区与绘制使用的实际矩形绑定，避免双重缩放。
- api.now() 读取帧时钟。用 api.requestFrame(fn) 和 api.cancelFrame(id) 驱动真实动画。帧回调更新状态后调用 api.invalidate()。仅在布局确实改变时使用 api.relayout()。一次输入产生多次更新时由统一 FrameLoop 合并，不能自己启动第二条永久循环。按下到松开没有移动、动作被处理且有待绘制更新时，空闲帧循环会在微任务中提前提交一次。拖动、取消和已有逐帧动画仍按帧合并。采样时等待对应 paintId，并通过 inputMs 核对耗时，不要假定触摸函数返回时屏幕已更新。
- `import {createScroller} from 'native:scroll'` 可选。每个独立列表保留一个 `createScroller(api)` 实例。用 configure(可视高度,内容高度) 更新范围，仅在命中后调用 start(y)，之后沿同一个触点派发 move(y)、end(y)。只有 end 返回 true 且按下与抬起同目标时才触发点击。取消、换页、隐藏、销毁使用 cancel()。异步提示变化不得替换正在拖动的控制器。滚轮用 jump(当前 offset + deltaY)。
- 固定行高列表在一次裁剪内使用 rows(行高,总行数,缓冲行数)，从 first 到 end 前一行，第一行视口内坐标为 y。变高列表缓存测量的累积高度，二分定位可见区。静态装饰与动态数值分开，按预算释放缓存，避免拖动首帧同步构建大图。按设备确定倍率和预热收益。
- 试玩保留现成 FrameLoop 和 FPS 入口。底图、图块与缓存计数仅在有相应计数器时有意义。未接入的业务缓存要另行实测。不可用绘制 FPS 冒充实际显示帧率。

## 双向验收

1. 运行 build-native 和 export-engine。工作区默认 manifest.json，输出 yoola/。脚本写 reports/native-build.json 和 yoola/native-evidence.json，后者留在导出目录外层。CanvasPortEngine 仅作为宿主要求的接口名。实际引擎入口是 assets/native-ui/engine.js，不加载旧页面编译器。
2. 用同一触点序列、日期、随机种子、网络夹具与存储回放。状态钩子从各自实际状态导出。对比首屏、每类操作、菜单、异步状态、分支和重新加载。读档验证必须使用生产预览存储。用热图定位最坏点，单独核对金额、标题、重要文字换行、头像、禁用态与点击热区。
3. 每组代表性 DPR 1、2、3 都提供截图回放。默认全屏差异率逐点最多 10%。明确指定 strict 时逐点最多 0.5%，各报告与工作区必须使用同一模式。重要局部在 comparison.regions 与 suite.regions 写入一致的逻辑坐标和上限。状态差异、漏测、运行错误、点击不符、存档错误和明显性能退化独立阻止通过。不得用换坐标、降分辨率、忽略区域或删检查点换分。
4. 用与最终工程一致的 ZIP 或导出目录测试无 DOM 原生入口。acceptance-plan.json 的 checks 包含 kind 为 native 和 performance 的证据，两者 engineFile 均指向本次 yoola/package/gameplay/engine.js，报告记录 engineSha256。将计划中所有 scrollScenes 逐项写入性能检查。首拖、连续拖、反向、惯性打断、关闭、异步状态刷新分别观察。检查真实耗时与回放结果，不用受控时钟报告性能。
5. 在工作区内保留清单、原始输出、采集数据和验收报告。若真实操作未达标，先减少屏幕外绘制、分配、重复裁剪、文字测量和大图复制。画面局部不合格时修正几何、字重、对齐或局部材质。仍超预算时如实列出差异，禁止改回原编译路径冒充完成。


## 提交本地验收

把 acceptance-plan.json 放在工作区根目录。按[自动转换流程](automatic-conversion.md)冻结输入和回放，声明完整的 suites 与 checks。下面只展示 checks 两项，假设游戏为回合制并包含一个 inventory 滚动场景。按真实规则选 turn-based 或 countdown。没有滚动内容时声明空数组。

```json
[
  {"kind":"native","engineFile":"yoola/package/gameplay/engine.js","report":"reports/native.json"},
  {"kind":"performance","engineFile":"yoola/package/gameplay/engine.js","report":"reports/performance.json","timingModel":"turn-based","scrollScenes":["inventory"]}
]
```

无 DOM 启动时，按项目实际操作检查输入、状态和异常。性能报告需要真实时钟、逐帧样本和输入到首绘的对应关系，按[性能要求](motion-performance.md)和 scripts/verify-performance.mjs 核对。示例 smokeFixture 和 verify-native-ui 只做诊断，不能代替任何项目报告。运行完整验收前按实际项目填写 creator-checklist.txt，确认最终导出和测量引擎一致。本地交付不传输游戏文件。
