## 引擎包适配流程（Unity / Cocos / LayaAir / 白鹭）

详细约定见 [../delivery/engine-package-guide.md](../delivery/engine-package-guide.md)。本流程只处理快手端接入，不参与引擎内玩法开发。

「核心约束」中与模板脚手架相关的要求（H5 预览入口同步、模板锁定文件、默认广告点位设计）不适用于引擎包；引擎包以本节 E1–E6 为准。

### E1 — 收包与定位

- 接收创作者提供的 ZIP 或目录。ZIP 解压到独立目录，不得覆盖来源包。
- 确认包根为包含 `package/` 的目录；若创作者给的是导出产物上层目录，先定位到 `package/` 所在层级并与创作者确认。

### E2 — 确认是引擎包并选择引擎类型

- 先判断是不是模板包：

```bash
node scripts/engine-detect.mjs --dir <EXPORT_DIR>
```

- `isTemplatePackage: true`：说明这是模板包，应走模板开发流程；若创作者仍要按引擎包处理，先确认再继续。
- 不是模板包：按引擎包处理，让创作者从上传页同款枚举里选引擎类型，不本地猜测。
- 引擎枚举与上传页一致：`Unity → unity`、`Cocos → cocos`、`LayaAir → layaair`、`白鹭 → egret`、`其他 → other`。
- 本地只判断「是不是模板包」，不识别具体引擎；最终引擎识别与校验以 Yoola 服务端为准。

### E3 — 检查并补齐快手端必要文件

```bash
# 体检并按需补齐，输出 已存在 / 已补齐 / 需人工确认 清单
node scripts/prepare-engine-package.mjs --dir <EXPORT_DIR> --engine <cocos|unity|layaair|egret|other>
```

`--engine` 取 E2 中创作者确认的引擎类型。

必要文件（相对 `package/`）：

- `game.js`：快手端入口，引入 `kwaiadapter.js` 与 `kwaiStandard/core/kwai-ad-config.js` 后启动引擎
- `game.json`：横竖屏、分包配置
- `project.config.json`：`engine_type` 必须与真实引擎一致
- `kwaiadapter.js`：快手运行环境适配层
- `kwaiStandard/core/kwai-ad-config.js`：广告位 ID 配置

补齐原则：**只补缺失、不覆盖引擎已有文件**；`game.js` 已存在时只补缺失的 `require`，不改引擎启动逻辑。补齐后向创作者复述清单，不静默改动。

### E4 — 说明广告位使用方法

只做提示，不在引擎业务代码里实现广告点位或发奖逻辑。按下面这段原样告知创作者：

```text
广告位使用方式：
1. 广告位 ID 配置在 package/kwaiStandard/core/kwai-ad-config.js：
   - rewardedAdUnitId：激励视频
   - interstitialAdUnitId：插屏（当前仅预留配置，封装未实现）
   - bannerAdUnitId：Banner（当前仅预留配置，封装未实现）
2. 激励视频统一调用 KwaiAd.showRewarded(onRewarded, onCancel)：
   - 看完后触发 onRewarded，在这里发奖；
   - 用户中途关闭触发 onCancel，不发奖；
   - 广告位 ID 为空/占位符，或当前不在快手运行环境时，不展示广告，直接触发 onRewarded，方便本地调试。
3. 当前 KwaiAd 封装只实现激励视频；插屏和 Banner 需要引擎侧自行调用 ks.createInterstitialAd / ks.createBannerAd，或先扩展 kwai-ad.js。
4. 广告按钮文案不要出现「广告」二字，按钮不要放在界面最顶部左右两侧，避免和快手返回键、胶囊按钮重叠。
5. 广告接入文件由 Skill 保证存在，具体广告点位、展示时机和发奖逻辑需要引擎侧自行实现。
```

需要具体点位设计参考时，指向 [../platform/ad-placement-guide.md](../platform/ad-placement-guide.md)，但本流程不替引擎包实现。

### E5 — 上传前文件校验

文件体检前按[扩展信息规范](../delivery/creator-report.md)收集摘要、玩法、AI 工具、制作来源与验收状态。首次执行 `yoola.mjs report --dir <EXPORT_DIR> --init`，补齐后 `--stage upload` 同源生成两份清单。引擎包也需此信息，不能用 --engine 绕过清单门禁。

```bash
node scripts/validate-package.mjs --dir <EXPORT_DIR> --engine <cocos|unity|layaair|egret|other>
```

- 引擎包模式校验：扩展清单完整且同源；5 个必要文件存在、`project.config.json` / `game.json` 可解析、`game.js` 引用了 `./kwaiadapter.js` 与 `./kwaiStandard/core/kwai-ad-config.js`。仅文件体检，不代表实际功能、平台或真机通过。
- 不跑体积、分包、模板哈希、DOM/ks 静态扫描等模板专属规则，避免引擎 runtime 误报。
- 文件缺失时指出缺哪个、按 [../delivery/engine-package-guide.md](../delivery/engine-package-guide.md) 补齐后重新校验。

### E6 — 上传

重打引擎 ZIP 时也必须把两份当前清单放在根目录并回读比较，交付正文展示完整摘要和清单；不要把旧引擎 ZIP 当作本次已更新上传包。

创作者用引擎导出的 ZIP 登录 [Yoola 平台](https://open.kuaishou.com/platform/minigame/yoola) 上传；服务端独立识别引擎并校验，本地检查不替代服务端门禁。

交付收尾时必须再次输出 E4 的「广告位使用方式」提示，确保创作者知道广告位配置在哪、怎么调用、以及 Skill 只保证文件存在。

