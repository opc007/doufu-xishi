# 快手互动作品分包规则

## 主包与子包

- **主包**：`package/` 根目录中不属于任何 `subpackages/<name>/` 的代码和资源。作品启动时先加载主包；入口代码、首屏逻辑和首屏必需资源放在这里。
- **子包**：在 `package/game.json` 的 `subpackages` 中声明、目录位于 `package/subpackages/<name>/` 的代码和资源。需要进入对应关卡或场景时，再加载对应子包。
- 主包素材放 `package/res/`；某个子包专用素材放 `package/subpackages/<name>/res/`。目录细则见 [../assets/resource-spec.md](../assets/resource-spec.md)。

## 体积限制

包体校验分为 ZIP 压缩大小和解压后的主包/分包大小，不能用一个总数代替：

| 检查项 | 上限 | 统计口径 |
|---|---:|---|
| 上传 ZIP | 200 MiB | ZIP 文件本身的压缩后大小，包含 `yoola-assets/` |
| 主包 | 6 MiB | 解压后主包文件；扣除 `yoola-assets/` 和符合条件的主包 CDN 资源 |
| 单个子包 | 6 MiB | 解压后对应子包目录下所有文件，按原始大小统计 |
| 主包与所有子包合计 | 30 MiB | 解压后文件总和；扣除 `yoola-assets/` 和符合条件的主包 CDN 资源，分包资源仍按原始大小计入 |

只有主包中同时满足**目录**和**扩展名**条件的文件，才会从主包及总包统计中扣除：

- 目录：`res/Image/`、`res/Audio/`、`res/Video/`
- 扩展名（不区分大小写）：`.png`、`.jpg`、`.jpeg`、`.webp`、`.gif`、`.bmp`、`.svg`、`.mp3`、`.wav`、`.ogg`、`.m4a`、`.aac`、`.mp4`
- 子包中的文件即使目录和扩展名匹配，也按原始大小计入该子包与总包。
- `yoola-assets/` 从主包和总包统计中扣除，但仍计入上传 ZIP 的压缩后大小。
- `res/home-asset/` 不属于上述可扣除目录，首页首帧资源仍计入主包和总包。

本地 `validate-package.mjs` 校验解压后的主包、各子包和总包计量大小；`build-zip.mjs` 校验最终 ZIP 的压缩大小。

分包用于组织非首屏代码和资源、按需加载；不要把总上传包上限与主包/子包的加载边界混为一谈。

## game.json 配置规范

```json
{
  "subpackages": [
    { "name": "level-2", "root": "subpackages/level-2/" },
    { "name": "level-3", "root": "subpackages/level-3/" }
  ],
  "parallelPreloadSubpackages": ["level-2"]
}
```

- `name` 仅允许字母、数字、`-`、`_`，与加载代码中的 `name` 完全一致
- `root` 必须以 `/` 结尾，不得与主包或其他子包路径重叠
- 子包入口固定为 `<root>/game.js`
- `parallelPreloadSubpackages` 列出需要预加载的分包名称（可选）

## 分包加载

通过 `AIGCUtils.SubpackageLoader`（`kwaiStandard/loaders/subpackage-loader.js` 封装），不直接调用裸 `KwaiSubpackage`：

```js
// game.js 中按需引入
require('./kwaiOpenApi/kwai-subpackage.js'); // 底层 API（SubpackageLoader 依赖）

// 玩法代码中加载分包
AIGCUtils.SubpackageLoader.load('level-2', {
  onSuccess: function () {
    enterLevel2(); // 分包加载完成后进入
  },
  onProgress: function (res) {
    updateLoadingBar(res.progress);
  },
  onFail: function (err) {
    console.warn('SubPkg.Load', '分包加载失败', err);
  },
});
```

## 分包资源规范

分包内资源路径以分包 root 为根：

```
subpackages/level-2/
  game.js          # 分包入口
  res/
    Image/         # 分包专属图片
    Audio/         # 分包专属音频
```

分包内加载图片：

```js
// 分包加载完成后，路径以 subpackages/<name>/ 开头
KwaiRender.loadImage({ src: 'subpackages/level-2/res/Image/level2-bg.png', success: function (res) {} });
```

## 分包校验

```bash
node scripts/validate-package.mjs --dir <GAME_DIR>
```

校验内容：`game.json` 配置合法性，以及解压后的主包、各子包和总包计量大小；压缩 ZIP 大小由 `build-zip.mjs` 检查。

## 分包决策建议

| 场景 | 建议 |
|---|---|
| 关卡较多或首屏资源较多 | 按关卡分包 |
| 特效/剧情资源集中 | 单独一个分包 |
| 首屏必需资源 | 始终在主包，不分包 |
| 视频资源 | 不分包，由平台上传阶段统一 CDN 化 |
