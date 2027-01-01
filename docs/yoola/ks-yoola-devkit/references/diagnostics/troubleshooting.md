# 排障指南

## 常见兼容问题

| 现象 | 根因 | 解决 |
|---|---|---|
| 白屏 | `game.js` 的 require 路径与 `gameplay/` 下文件名不匹配 | 检查 `game.js` require 块路径，确保与实际文件名一致 |
| `document is not defined` | 快手环境无完整 DOM | 改用 `window.document`（仅可访问 `canvas`/`img` 节点）或 `window.canvas` |
| `performance.now` 报错 | 快手环境不支持 | 改用 `AIGCUtils._now()` |
| 触摸无响应 | 事件监听未加 `{ passive: false }` | `canvas.addEventListener('touchstart', fn, { passive: false })` |
| 视频黑屏 | 互动视频类玩法（underView）未加白，或视频路径错误 | 互动视频类作品需单独联系平台加白；同时检查视频路径是否正确 |
| 广告不展示 | 广告位 ID 未注入 | 广告位 ID 由 yoola 平台在审核通过后统一注入，本地预览时广告回调仍会触发（静默降级）|
| 分包加载失败 | `game.json` 中 `name` 与代码中 `KwaiSubpackage.load` 的 `name` 不一致 | 两处 `name` 保持完全一致，`root` 路径以 `/` 结尾 |
| `require` 报错 | 在 `play/`、`render/` 等子文件中写了 `require` | 所有 `require` 只允许写在根目录 `game.js`，子文件通过 `AIGCUtils.*` 访问其他模块 |
| 快手端蓝屏、H5 正常 | 业务模块加载前未取得主画布，或只运行了模板清屏循环 | 先初始化 `window.canvas`，再加载业务模块；检查 [../platform/render-api.md](../platform/render-api.md#帧循环) 的同帧绘制挂接是否成功 |
| 图片不显示 | 直接用 `new Image()` | 改用 `KwaiRender.loadImage` / `KwaiMedia.Image.load()` |
| 内存持续增长 | 切换场景时未释放资源 | 离开场景时及时销毁/释放不再使用的图片、音频、视频资源 |
| 网络请求被拦截 | 作品必须本地独立运行，任何网络行为都会被拦截 | 移除 `fetch` / `XMLHttpRequest` / `axios` / `WebSocket` 等网络调用，改为本地计算 |

## 本地预览问题

**H5 预览（`scaffold-preview.mjs`）：**
- 快手专属 API（广告、登录、录制等）在 H5 中静默降级，不报错
- 快手端 `game.js` 用 `kshelper.GetMainCanvas('canvas')` 获取 `window.canvas`；H5 的 `index.html` 用 `document.getElementById('game')` 设置画布
- 控制台看到 `[KwaiBase] 非快手环境，返回空值` 属正常日志，不影响作品主要玩法逻辑

## 包体超限

运行 `node scripts/validate-package.mjs --dir <GAME_DIR>` 检查解压后的主包、单个子包和总包计量大小，再运行 `node scripts/build-zip.mjs --dir <GAME_DIR>` 检查压缩 ZIP 是否超过 200 MiB。各项统计口径见 `references/delivery/subpackage-rules.md`。

超限时，先看报错对应 ZIP、主包、单个子包还是总包。主包 CDN 扣除只适用于 `res/Image/`、`res/Audio/`、`res/Video/` 下指定扩展名；相同资源放在子包时仍按原始大小计入。优先排查：

- 分包配置错误导致资源未进入预期分包（非首屏资源应放入分包）
- 代码 / 数据文件本身过大（见 performance-budget.md）

## WebGL 渲染异常

- **画面不更新**：检查模板主循环是否触发、`renderFrame(gl)` 是否实现及挂接成功；避免业务循环与模板循环互相清屏
- **纹理显示异常**：纹理尺寸建议为 2 的幂次（256/512/1024/2048），非 POT 纹理在部分设备性能较差
- **`gl` 为 null**：确认 `canvas.getContext('webgl')` 调用是否在 `KwaiRender.init()` 之后；如仍失败，联系 Yoola 平台侧排查

### 图片、纹理或 UV 显示异常

先用一张带有上下、左右标记的图片绘制完整纹理，再检查 UV；纹理方向由 `UNPACK_FLIP_Y_WEBGL` 和顶点 UV 共同决定，单看开关值无法判断正倒。

| 表现 | 优先检查 |
|---|---|
| 图片上下倒置或左右镜像 | 图片原始方向、`UNPACK_FLIP_Y_WEBGL` 与四边形顶点 UV 是否匹配；只改其中一项会改变方向 |
| 精灵图取错行列、切片倒置 | 子图 UV 的起止范围、行号方向，以及图集像素坐标到 0–1 UV 的换算 |
| 图片空白或未显示 | 图片加载回调、资源路径、`texImage2D()` 是否成功及 `gl.getError()` |
| 子图边缘串色、出现细线 | UV 是否越过子图边界，纹理过滤方式，以及图集中子图之间是否留有透明 padding |
| 图片颜色/透明度异常 | `UNPACK_PREMULTIPLY_ALPHA_WEBGL`、纹理与 shader 的 alpha 混合方式 |
| 图片和纯色画面都翻转/旋转 | 顶点着色器坐标变换、视口、画布尺寸和 CSS 展示方向 |
