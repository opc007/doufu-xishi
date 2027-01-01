# 快手剧游 Canvas UI 规范

本规范用于 DevKit 脚手架 工程中的竖屏人物驱动剧游。目标是一次生成即可演示：第一次生成就具备明确主题、真实材质、完整状态和稳定布局，而不是独立网页壳。剧情以 `SCRIPT.md` 为准，项目视觉以 `UI.md` 为准，运行时以 `docs/scaffold.md` 为最高约束。

## 1. 工程与运行时边界

- 业务代码只写入 `package/gameplay/`，媒体只写入 `package/res/`。
- 使用 `window.canvas`、Canvas 2D、ES5、IIFE 和 `window.AIGCUtils`。
- 禁止 React、JSX、DOM 组件树、npm、CDN、外部字体及现代语法。
- 平台媒体能力使用 `KwaiMedia`；其他能力优先使用 scaffold 的 `Kwai*` 封装。
- `index.html` 只同步脚本标签；`game.js` 只同步 require 声明，scaffold 允许的绘制接入点仍在模板主循环内。

```js
(function () {
  var AIGCUtils = window.AIGCUtils;
  var canvas = window.canvas;
  var ctx = canvas.getContext('2d');
  AIGCUtils.DramaUI = { draw: draw, hitTest: hitTest };
  function draw() { /* 按状态绘制当前节点 */ }
  function hitTest(x, y) { /* 返回命中的选择或控件 */ }
})();
```

## 2. 9:16 舞台、安全区和 UI 无遮挡

媒体设计域为 720×1280，运行时按 `AIGCUtils.Layout.w/h` 等比换算。内容顶部从 `AIGCUtils.Layout.safeTop` 开始，底部预留系统手势区。角色表演区优先保护脸、视线、手势、关键道具和动作落点；字幕安全区与选择区必须在 `UI.md` 写出实际边界。

画面层级从后到前为：世界背景、媒体与角色表演区、关系反馈、字幕与选择、暂停/loading/错误/结局。标准屏与窄屏都要验证文字框、选项和 HUD 不遮脸、不截断、不越界。

## 3. L3 拟物

L3 拟物是最低交付线。核心组件至少包含底材、环境投影与接触阴影、高光、描边、纹理/剧情装饰五层，材质必须属于当前世界观。

```js
function shade(hex, percent) {
  var value = parseInt(hex.replace('#', ''), 16);
  var target = percent < 0 ? 0 : 255;
  var amount = Math.abs(percent) / 100;
  function channel(shift) {
    var source = (value >> shift) & 255;
    return Math.round((target - source) * amount + source);
  }
  var rgb = (channel(16) << 16) | (channel(8) << 8) | channel(0);
  var result = rgb.toString(16);
  while (result.length < 6) result = '0' + result;
  return '#' + result;
}
```

Canvas 卡片应依次绘制接触阴影、环境阴影、渐变底材、描边、高光和局部纹理；不得用默认网页按钮或单色矩形代替。

## 4. 状态、字幕和选择

对话框、选择和关键控件必须覆盖 `idle / hover / pressed / disabled / selected / enter / exit`。触屏以 pressed 为主，hover 只作为 H5 调试增强。点击目标最终显示尺寸不小于约 44×44 逻辑像素。

- 用真实最长字幕、最大选项数和最长角色名验收。
- 文案放不下时扩展容器或分页，不用省略号吞剧情。
- 选择出现不能盖住人物反应；selected 状态立即可见。
- 关系变化必须在人物态度、可见状态或后续剧情中兑现。
- loading、暂停、媒体失败、重试、结局和重玩均应可进入。

## 5. 时间、输入和动画

所有动画统一使用 `AIGCUtils._now()`，不得使用浏览器专属时间源。触摸监听使用 `{ passive: false }`，坐标通过 canvas 显示尺寸换算。每次节点变化递增序列号，使旧动画和延迟回调失效。

```js
function createSequenceGuard() {
  var runId = 0;
  return {
    begin: function () { runId += 1; return runId; },
    valid: function (id) { return id === runId; },
    cancel: function () { runId += 1; }
  };
}
```

主题化 cursor、粒子、震屏、浮分只按玩法或叙事需要使用。人物剧游通常以人物反应、关系变化、局部光效和音效组成反馈。

```js
function drawParticleBurst(ctx, particles, now) {
  var i;
  for (i = 0; i < particles.length; i += 1) {
    var p = particles[i];
    var t = Math.min(1, (now - p.start) / p.duration);
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x + p.dx * t, p.y + p.dy * t, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}
```

正式音频由 Media Director 登记并通过 `KwaiMedia` 播放；静音不能阻断剧情。禁止用浏览器 `AudioContext` fallback 冒充交付音频。

## 6. 第一次打开与剧情收束

首屏一秒内建立主题、主要人物/事件和明确入口。媒体 loading、失败和重试使用相同占位尺寸，避免字幕与选择跳位。结局不能突然结束或只弹提示，必须有角色反应、关系兑现、关键物落位、章节题签或重玩 CTA 构成的剧情收束仪式。

### 5 分钟自测

全部为“是”才能进入 UI Critic：

```text
□ 5 秒内能理解人物处境和下一步操作吗？
□ 静音后关键操作的视觉与状态反馈仍清楚吗？
□ 声音在增强情绪而不是机械重复吗？
□ 标准屏和窄屏都没有遮脸、截断、越界或不可点区域吗？
□ 如果今天就是 demo day，首屏、选择、异常态和结局敢直接展示吗？
```

第一次打开即可演示；任一答案为“否”立即自动补强，不能把基础质量留给用户后续补做。

## 7. 浏览器验收与证据

在 `package/index.html` 的真实浏览器预览中检查首屏、loading、最长字幕、最大选项、关键表演、选择、结局和重玩。保存标准/窄屏截图、关键状态截图、Canvas 命中区和必要的 DOM 几何。控制台无阻塞错误，资源失败有恢复路径，真实媒体替换占位图后必须重新截图。

UI Critic 默认复用这些证据；证据不足时最多启动一次浏览器做代表节点抽样，不扩张成全分支试玩。
