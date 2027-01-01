# 按体积目标优化 Canvas2D 资源

## 何时启用

仅优化包体时保留原玩法、触摸事件、动态时间线、画布分辨率、音频、缓存和暂停策略。先只读盘点原始导出，分别列出上传 ZIP 字节数、资源总量、CDN 数量、映射预估和运行时解码成本。1 MB 等于 1,000,000 字节，1 MiB 等于 1,048,576 字节。磁盘占用、解码内存和发热要分别评估。

* 默认先用导出器或 prepare-upload.mjs 完成无损合图及 CDN 检查。主包或映射超线时先解决目录、数量、合图和索引开销，单纯压小 CDN 文件未必有效。
* 只有用户接受图片压缩或指定轻量化目标且无损优化仍不足时才启用下述有损处理。原始 HTML 项目先走正常转换。保存未压缩的标准导出目录，至少含 package、resource-files.json、entry-modules.json、locked-files.json 和完整导出元数据。不要在第三方任意 ZIP 上直接运行。
* 若资源主要为音频、视频、非分块 PNG，或渲染器不支持图集映射，先报告实际瓶颈，单独评估格式和运行时兼容性。不要靠删除页面、替换媒体为静帧、降低 DPR 或更换基准达到体积目标。

## 创建候选

由 Codex 在工作目录执行，以下路径与数值仅为示例。输出路径必须全新，父目录要已存在。使用原始导出，不要以有损候选作为下一轮来源。

```sh
node "$SKILL/scripts/compact-resources.mjs" --project export --out candidate-a --allow-lossy --quality 76 --alpha-quality 90 --max-zip-bytes 60000000
```

只在需要约束最终 ZIP 时设置 --max-zip-bytes。候选的 lightweight.json 记录原始资源字节、编码参数、变更清单和强制重新验收标记。程序处理注册在图片目录的静态 WebP 和注册分块 PNG，跳过动画、方向需要变换的图和小型未保护 WebP。独立重编码仅在更小时采用。保持像素尺寸，保留音效及逻辑。混合图集会将保护区移到单独的无损图集，验证解码 RGBA，重写压缩映射，清空旧页对应像素，处理重叠区域时保留整页。检查额外图集的数量、预估主包余量和缓存占用。atlas-proof.json 只证明迁出的无损区域。若整体成本增加，退回原始版本。

## 诊断超线帧

按原路径、视口、DPR、随机种子、存档和时钟执行完整回放。发生运行错误、状态不一致或事件延迟时先排查逻辑。对像素超线帧，用指向压缩前导出的同路径配置重新执行，追踪实际绘制图像和皮肤的资源键。动作样本沿用原毫秒列表。

```sh
node "$SKILL/scripts/trace-protection.mjs" --config original.json --flow route.json --report failed/report.json --out protected-a.json
node "$SKILL/scripts/trace-protection.mjs" --config original-motion.json --flow strike.json --samples 0,16,32,80,160,190,280,360,450 --report motion/report.json --merge protected-a.json --out protected-b.json
node "$SKILL/scripts/compact-resources.mjs" --project export --out candidate-b --allow-lossy --protect protected-b.json --quality 72 --alpha-quality 86 --max-zip-bytes 60000000
```

也可重复指定 --checkpoint 选取高风险帧，使用 --dpr 1、2 或 3。保护清单为去重后的资源键字符串数组，可加入图集逻辑项、独立资源或虚拟大图键。大图会展开为每一块，包含已经合到图集中的切片。选择路径时保持宿主与游戏入口一致。诊断会释放绘制缓存并额外重绘，不能当成性能或截图验收。未覆盖的自定义流程、着色器或运行时渲染代理需由项目适配器在对应采样点调用 drawnKeys 或直接提供明确键列表。不要把项目的清单或专用脚本写回通用 Skill。

## 冻结和交付

1. 每次从未压缩导出重建，检查预估与图片尺寸，验证保护区、分块、清单引用和动画帧。超出目标时先处理大户和无关重复，再按小步调整质量。无法兼顾时保留达标的画质和功能，明确说明体积差距。
2. 固定输入清单并检查每组 candidate.root 均指向本轮候选。原版对本轮逐点比较，沿用 0.12 的像素阈值、所选模式的差异上限、includeAA=false、无屏蔽，状态相等且运行错误为零。重新检查动效时间点、快速跟指、实时输入到绘制、长帧、声音、连续操作、暂停释放及缓存满和重试路径。保留异常、复测值和可复现条件。
3. 使用 complete-conversion.mjs 核验候选的脚本、配置及 res/ 指纹，再审计并冻结打包。最终按实际 ZIP 字节数判定指定的体积上限。包体不达标时不会输出本轮上传 ZIP。将预览与实际 ZIP 的入口及资源逐文件对照，分离保存上传包、预览、报告和复现材料。保留平台预览、端内温升和设备复测状态，不从桌面指标推断手机实际表现。

```sh
node "$SKILL/scripts/complete-conversion.mjs" --plan acceptance-plan.json --project candidate-b --out deliverables/upload.zip
```
