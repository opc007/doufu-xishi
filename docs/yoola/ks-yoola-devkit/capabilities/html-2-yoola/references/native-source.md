# 原生脚本与 ZIP 复验

两种渲染路径都检查最终脚本。直绘路径在 build-native 时检查打包后的业务引擎，兼容路径在 compile-html 时检查编译产物。修改源码后重新构建、导出并复验 ZIP。

从旧工程迁移时在新目录重新运行 compile-html 和 export-engine。保留同一份原始 HTML、素材、操作和存档。仅替换 Skill、重新导出旧引擎或再次压缩旧包，都不会修复已经写进引擎的接口。旧包可单独离线诊断。

```sh
node scripts/cdn-budget.mjs --zip "/path/upload.zip" --out "/path/inspection.json"
node scripts/audit-package.mjs --project "/path/export" --out "/path/audit.json"
```

- 编译阶段扫描实际生成的引擎，包括传递依赖。失败时读构建目录下的 source-errors.json。项目预检看 cdn-preflight.json。最终包看 ZIP 旁的 .preflight.json 或上面的 inspection.json。sourceAudit.checked 列出已扫描的原生脚本，sdk 列出与内置 SDK 路径和 SHA-256 同时匹配的脚本。观察 errors 中的 file、line、column、token 与上下文。行列从 1 开始，压缩产物中的列号可能很大。报告中可能含源代码片段，保留在本地。
- 针对 .js、.mjs、.cjs 遍历实际文件，包括根目录、引擎、广告模块、子包和未在清单列出的文件。复查 ZIP 中实际字节。发现残留就阻止提交。H5 宿主只内联进预览入口。原生包里额外的同名脚本仍受检查。
- 原始文本按内置 SDK 的五类规则核查。文档查询与创建、HTML 读写、增删节点与类、部分内联样式、HTML 标签都有可能触发。即使只是无害数据、注释或字符串，也可能触发文本规则。额外做语法、作用域、可选链及部分静态属性检查。不能保证覆盖远端未公开规则或所有动态表达式。
- 能确认接收者是场景节点时，转换为场景树的查询、挂载、移除、标记及绘制操作。未知对象不盲改。遇到封装函数、动态属性、整节点替换等未支持写法，先把逻辑改为明确的场景操作，保持业务数据和存档格式，验证点击与状态。第三方库只引入需要的只读解析能力。禁止改名混淆、拆字符串或忽略整个目录来躲避检查。
- 浏览器试玩广告由预览宿主提供。快手端走 SDK 激励回调。取消、拖出按钮和缺少配置均不得发奖。测试原生启动时移除浏览器全局变量，验证输入和奖励分支。预览通过后仍单独确认平台与真机结果。
- 截图回放与验收计划默认使用 `"visualProfile": "balanced"`。每个检查点要求 threshold 0.12、maxDiffRatio 0.10、includeAA false、ignore []。仅在明确要求 strict 时才用 0.005。保留状态、错误、动效与性能检查。使用同路径、同倍率和相同时间点复验，任何被改动的运行文件都需要重新验收。
- 使用 complete-conversion.mjs 完成本地验收和打包。已有 ZIP 可用上述命令单独复查。交付时说明平台结果待上传后确认。
