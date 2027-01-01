# 豆腐西施 · 抖音小站适配

独立目录，不改仓库根目录原网页源码。

- 推荐流：`scenes/feed.js`，只用独立单击，按钮「上案板躲刀」进入详情。
- 详情页：`scenes/detail.js`，完整拖动、跳跃、反击、暂停、结算。
- 音频：由根目录 `src/audio.ts` 用 OfflineAudioContext 离线渲染，再转 44.1 kHz MP3，放在 `assets/audio/`。
- 本地预览：在本目录起静态服务后打开 `index.html`。`?scene=detail` 可直接进详情页。

官方 `douyin-interact-bridge-cli check/pack/preview` 需要登录抖音账号。当前云端未登录，因此这里交付的是可继续校验的 H5 工程和本地 ZIP，不是 CLI 转换后的 `game.js` 产物。
