# 引擎包适配 Yoola 指南

适用于创作者已经在 Unity / Cocos / LayaAir / 白鹭等引擎内开发完成、导出了包体，只需要接入快手 Yoola 的情况。Skill 不参与引擎内开发，也不代做玩法。

## 触发场景

创作者说「我导出了个 Cocos 包，帮我适配一下 Yoola」「这个 Unity 包接一下快手」「帮我接快手广告」时走本流程；说「校验这个导出包」时只执行校验步骤，不重复补齐。

## 引擎枚举与适配状态

枚举与 Yoola 上传页的引擎识别/纠错选项一致，以下引擎均已适配：

| 引擎 | `engine_type` | 平台可识别 | Skill 补齐文件 | Skill 校验 | 状态 |
|------|---------------|------------|----------------|------------|------|
| Cocos | `cocos` | 是 | 是 | 文件存在性 | 已适配 |
| Unity | `unity` | 是 | 是 | 文件存在性 | 已适配 |
| LayaAir | `layaair` | 是 | 是 | 文件存在性 | 已适配 |
| 白鹭 | `egret` | 是 | 是 | 文件存在性 | 已适配 |
| 其他 | `other` | 是 | 是 | 文件存在性 | 已适配 |

如果后续新增引擎，先在上表登记并补齐该引擎的适配约定，再对外声明已适配。

## 模板包判断

本地只判断「是不是模板包」，用来决定走模板流程还是引擎包流程；**不识别具体引擎类型，最终引擎识别与门禁以 Yoola 服务端为准**。

```bash
node scripts/engine-detect.mjs --dir <EXPORT_DIR>
```

- 模板包特征：`gameplay/`、`kwaiStandard/main.js`、`index.html` 同时存在。
- 不是模板包时按引擎包处理，引擎类型由创作者从 Unity / Cocos / LayaAir / 白鹭 / 其他 中选择，不本地猜测。

## 快手端必要文件

引擎包进入快手运行环境至少需要以下文件，全部相对 `package/`：

| 文件 | 作用 | 缺失时 |
|------|------|--------|
| `game.js` | 快手端唯一入口，先引入适配层与广告配置，再启动引擎 | 从 `Template/game.js` 复制并按引擎启动方式接入 |
| `game.json` | 平台配置：横竖屏、分包声明 | 从 `Template/game.json` 复制最小配置后按需修改 |
| `project.config.json` | 项目配置，`engine_type` 必须与真实引擎一致 | 从 `Template/project.config.json` 复制并写入 `engine_type` |
| `kwaiadapter.js` | 快手运行环境适配层，把平台能力注入引擎运行时 | 从 `Template/kwaiadapter.js` 复制 |
| `kwaiStandard/core/kwai-ad-config.js` | 广告位 ID 配置 | 从 `Template/kwaiStandard/core/kwai-ad-config.js` 复制 |

补齐原则：

- **只补缺失，不覆盖**。引擎包已有的 `game.js`、`game.json`、`project.config.json` 等文件一律保留引擎原内容。
- `game.js` 已存在时，只检查是否引入了 `./kwaiadapter.js` 与 `./kwaiStandard/core/kwai-ad-config.js`；缺失则在入口最前面补 `require`，不改动引擎启动逻辑。
- `project.config.json` 已存在时只修正 `engine_type` 字段，其余字段保留。
- 补齐完成后输出清单：已存在 / 已补齐 / 需人工确认，不要静默改动。

## 广告位使用说明（只提示，不实现业务）

Skill 只保证广告相关文件存在、配置项齐全，不在引擎业务代码里设计广告点位或实现发奖逻辑。向创作者说明以下内容：

1. `kwaiStandard/core/kwai-ad-config.js` 暴露 `window.KwaiAdConfig`，三个广告位 ID：
   - `rewardedAdUnitId`：激励视频
   - `interstitialAdUnitId`：插屏（当前仅预留配置，`KwaiAd` 封装未实现）
   - `bannerAdUnitId`：Banner（当前仅预留配置，`KwaiAd` 封装未实现）
2. 默认值 `__REWARDED_AD_UNIT_ID__` 等是占位符，需要填入真实广告位 ID；占位符不会自动变成真实广告，未配置时不会展示真实广告。正式上线前必须配置真实 ID，否则 `showRewarded` 会直接触发发奖但没有任何广告收益。
3. 业务侧调用激励广告使用 `KwaiAd.showRewarded(onRewarded, onCancel)`；仅在 `onRewarded` 中发奖，`onCancel` 不发奖。广告位为占位符或非快手环境时不展示广告，直接触发 `onRewarded`。
4. 插屏与 Banner 需要引擎侧自行调用 `ks.createInterstitialAd` / `ks.createBannerAd`，或先扩展 `kwaiOpenApi/kwai-ad.js`。
5. 广告按钮文案不得出现「广告」二字，按钮不要放在界面最顶部左右两侧（避开快手返回键与胶囊按钮）。
6. 如果创作者需要具体点位设计，引导其参考 [../platform/ad-placement-guide.md](../platform/ad-placement-guide.md)；但本流程不替引擎包实现这些点位。

## 校验范围

引擎包模式只做必要文件存在性检查：

```bash
node scripts/validate-package.mjs --dir <EXPORT_DIR> [--engine <cocos|unity|layaair|egret|other>]
```

- 检查上表 5 个文件是否齐备。
- 检查 `project.config.json`、`game.json` 可解析。
- 检查 `game.js` 是否引入 `./kwaiadapter.js` 与 `./kwaiStandard/core/kwai-ad-config.js`。
- 不做体积、分包、模板哈希、DOM/ks 静态扫描等模板专属规则；这些规则对引擎 runtime 会大量误报。
- 引擎类型由 `--engine` 指定；未指定且无法判断为模板包时，要求显式传入，禁止猜测。

## 上传

创作者用引擎导出的 ZIP 直接登录 [Yoola 平台](https://open.kuaishou.com/platform/minigame/yoola) 上传。服务端会独立识别引擎并按对应规则校验，本地文件存在性检查不替代服务端门禁。
