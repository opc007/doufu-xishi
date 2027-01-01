# Canvas 2D API 索引

逐文件审阅时用本索引确认调用对象和参数形态，再查[能力矩阵](canvas2d-compat.md)确认目标环境是否能使用。下列分组覆盖 Android 调研中的 45 个上下文方法。同名重载合并计数，其他成员单列。

## `CanvasRenderingContext2D` 方法

| 类别 | 方法 | 审阅重点 |
|---|---|---|
| 上下文与状态 | `getContextAttributes`, `save`, `restore`, `reset`, `isContextLost` | 记录实际依赖的状态。`save/restore` 的对象范围和画布重置行为单验。 |
| 变换 | `scale`, `rotate`, `translate`, `transform`, `getTransform`, `setTransform`, `resetTransform` | `setTransform(a,b,c,d,e,f)` 和矩阵对象重载分开。命中转换与绘制同步。 |
| 渐变与纹理 | `createLinearGradient`, `createRadialGradient`, `createConicGradient`, `createPattern` | 核对渐变效果与 `createPattern` 的源类型和重复方式。锥形渐变查矩阵。 |
| 矩形 | `clearRect`, `fillRect`, `strokeRect` | 记录当前变换、透明区域和描边范围。拖动期间检查是否清整屏。 |
| 构造路径 | `beginPath`, `closePath`, `moveTo`, `lineTo`, `quadraticCurveTo`, `bezierCurveTo`, `arcTo`, `rect`, `roundRect`, `arc`, `ellipse` | 按真实圆角参数、半径、旋转及多段路径样例验收。 |
| 路径消费与焦点 | `fill`, `stroke`, `clip`, `isPointInPath`, `isPointInStroke`, `drawFocusIfNeeded` | 区分当前路径、`Path2D` 与 `evenodd`。裁剪、命中和 DOM 焦点路径按目标策略改造。 |
| 文本 | `fillText`, `strokeText`, `measureText` | `maxWidth`、宽度与精确边界字段分别记录。校验所用字体、字距及动态文字。 |
| 图像 | `drawImage` | 分开核对 `(source,dx,dy)`、目标缩放和九参数裁切。包内图片、普通临时画布及媒体帧分别验证。 |
| 像素 | `createImageData`, `getImageData`, `putImageData` | 核对像素尺寸、RGBA 读回、写回对象、脏矩形和大块写入。 |
| 虚线 | `setLineDash`, `getLineDash` | 验证数组、返回值、画布重置与状态栈，`lineDashOffset` 单独核对。 |

## 其他对象和属性

| 对象 | 常用调用与属性 |
|---|---|
| `Canvas` | `getContext('2d')`、`width/height`、`getBoundingClientRect()`。位图大小与 CSS 显示矩形分别使用。导出 `toDataURL()`、`toBlob()` 和 `captureStream()` 单独核验。 |
| `CanvasRenderingContext2D` 属性 | `globalAlpha`、`globalCompositeOperation`、`font`、`textAlign`、`lineDashOffset`、`filter`、`letterSpacing`。依赖实际像素结果时确认值确实生效。 |
| `CanvasGradient`、`CanvasPattern`、`ImageData`、`TextMetrics` | 按实际使用核对 `addColorStop()`、`setTransform()`、`data` 和 `width` 等成员。创建入口和返回成员分别取证。 |
| `PointerEvent` 与 H5 触控事件 | `pointerId`、`clientX/Y`（配合 `canvas.getBoundingClientRect()`；**严禁读取非契约字段 `event.canvasX/Y`**）。保证按下、移动、抬起和取消使用一致的坐标空间。 |
| `dy` | `createCanvas()`、`createImage()`、`watchSafeArea()`（及兼容接口 `getSafeArea()`/`onSafeAreaChange()`）、`onLifecycleChange()`、`deferFeedReady()`、`createInnerAudioContext()`、`loadArchive()` 和 `saveArchive()`。分别记录具体参数、返回、回调与出画或业务效果。外竖自绘入口调用 `dy.enterDetail()`；外横由平台主按钮触发。 |

专项报告的 `files[].uses` 包含能确认接收对象的调用名。逐文件补核无法静态确认的模块参数、重载和返回成员，使用[四阶段适配](canvas2d-adapt.md#逐文件核对)约定的记录格式。
