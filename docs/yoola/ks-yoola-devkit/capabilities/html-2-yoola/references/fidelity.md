# 同路径验收

原生直绘项目同样执行下述截图、状态、动效和指纹核对。还须按[原生直绘流程](native-ui.md)绑定三个倍率及无 DOM、实时性能报告。

以 `lib/fidelity/` 为独立评测器。参考与候选使用不同浏览器 Context、同一视口、DPR、日期、随机数、语言和测试数据。先检查资源、字体、业务状态和运行错误，再定位像素差异。

配置两个本地根目录及相对 HTML 入口；候选示例为 `index.html?baseline=1`。手机参考页需有正确 viewport；尺寸不同应修正两端的视口条件，不能自动缩放截图。

```json
{
  "name": "existing-game",
  "reference": {"root":"source", "entry":"index.html", "ready":"#start"},
  "candidate": {"root":"game-yoola/package", "entry":"index.html?baseline=1", "ready":"canvas[data-ready=\"true\"]"},
  "viewport": {"width":390,"height":844,"deviceScaleFactor":3,"isMobile":true},
  "seed":4553,
  "epoch":"2026-12-10T04:00:00.000Z",
  "clock":"controlled",
  "readyBeforeBoot":true,
  "bootMs":600,
  "afterActionMs":160,
  "settleAssets":true,
  "network":{"allowedHosts":[]},
  "visualProfile":"balanced",
  "comparison":{"threshold":0.12,"maxDiffRatio":0.10,"includeAA":false,"ignore":[]}
}
```

操作文件：

```json
{"version":1,"name":"shared-input","viewport":{"width":390,"height":844},"steps":[
  {"type":"tap","input":"touch","x":150,"y":200},
  {"type":"checkpoint","name":"after-start"}
]}
```

按[所选方案](mobile-rendering.md)逐点验证。默认差异率不超过 0.10、业务状态一致、运行错误为零。不把多个画面的平均值作为过关依据；不把差异率换算成“还原度百分比”。没有接入状态接口时明确标为未检查，不能宣称状态一致。

默认通过相同 CSS 视口坐标发送输入。需要动态寻找按钮时，只从参考页测量，再把同一个坐标发给两端。不得给候选单独挪点位、直接改状态绕过原本要检查的交互、屏蔽失败区域或放宽既定阈值。

页面矩阵可使用相同 fixture 和业务跳转建立覆盖，但另做真实点击、滚动、拖动的流程，避免仅验证函数调用。动画需检查运动、时序和最终状态；静止截图或 reduced-motion 通过不证明动效全部等价。

平台安全区、分享和激励视频属于平台适配的行为差异，单独记录和验证。原版视觉回归与平台适配检查分别报告，不能把测试配置中关闭平台调整的结果称作生产版全部画面已与原图完全一致。

原生验证至少加载实际 `game.js`，在无 `document`、`Image`、`Audio`、浏览器存储和网络能力的环境启动，禁用字符串代码生成，测试触摸、输入、持久化、前后台和奖励成功/取消。浏览器截图、这个模拟测试与 Yoola 真机结果分别标记。

保留参考图、候选图、热图、叠加图、布局、状态、操作 JSON、诊断和旧失败报告。CLI：0 通过，1 门禁失败，2 执行异常。失败要返回非零退出码。

连续触摸可使用分开的 `touch` 操作，phase 为 start/move/end/cancel，每步仍用同一 CSS 坐标。按下后允许插入 wait/checkpoint，录制可以以按住结束，便于检查 pressed 状态；禁止无 start 的 move/end/cancel。文件中的 `timing.afterActionMs` 被 CLI、回放和组件导出复用，0 不得被默认值覆盖。

`{ "type":"reload" }` 是显式操作：重载两端实际页面，保留各自生产存储，重等实际 ready/字体/资源，并重新建立参考动效采样。该动作不能夹在未释放的 touch 中，且不会重新调用 fixture/prepare。初始 storage 只在本会话首次导航注入；刷新后读到什么必须由真实保存结果决定。要验保存，请使用生产预览存储入口；baseline 的隔离内存会随页面重建，不等同于持久化。不要只录一个名为 reload 的检查点而漏掉真正刷新动作。

受控时钟下的真实IndexedDB I/O按墙钟完成：回放器跟踪open及transaction complete/abort，在两端实际I/O结束后再推进下一受控帧；保留真实记录、存档时间、错误和超时，不按一侧延迟毫秒数修图、不忽略savedAt。该屏障不等待业务计时器、广告或网络成功，也不用于realtime性能，后者应保留真实异步耗时。

确定性JS rAF不仅统一回调时间戳，也必须统一投递网格。受控回放在两端采用相同Date起点的16ms测试网格，并同步cancel；原浏览器测试时钟的内部performance原点可因页面不同而相差1ms，仅重写回调timestamp仍会造成取消/收取/计时状态偶发差异。报告记录controlledRafQuantumMs=16；该设置只在像素/状态确定性回放使用，生产、realtime性能和真机保留真实rAF。不得取整或忽略业务倒计时来掩盖调度差异。

布局回归要覆盖未显式设字号的 h1–h6、隐式 grid 自动轨道对明确子项宽度的最小尺寸、固定高列 flex 中匿名文本的最小行高，以及 inline-flex 在 min-height 下的基线和交叉轴对齐。组件截图的尺寸/位置差先修实时排版，再重新导出材质；不得对某个页面写死偏移。运动上下文材质覆盖 transform 关键帧及 transition，两者都必须确认真实活动期间、几何与实时透明度。

嵌套纯文本 inline 的布局行盒与元素字形盒分开：每行按父 strut 与子样式各自的 baseline 合并最大 ascent/descent，再推进下一行；元素可见盒使用字体 fontBoundingBox 与实际换行范围，不把父 line-height 直接当子元素高度。用原浏览器 Range 的多行矩形与隔离字体探针验证基线，含小号中日韩文字和单位行高。固定高 flex 的普通文字元素也遵循非滚动内容最小尺寸，不能只保护匿名 text；内联 SVG 默认 overflow:hidden 时允许压缩，显式作者声明仍优先。

覆盖页面不能只看检查点名字。名为home的点若真实activeView仍是market，它验证的是market。每个页面/弹窗记录实际显示状态及原始入口操作；遗漏的页面追加真实点击和进入断言，保留原有点，不重命名或删除失败后把覆盖表涂绿。完整矩阵实际跑完后才能更新当前指纹下的覆盖；不可达项必须有源代码/原页面操作证据，不能强行show或模拟服务成功。
