# JavaScript 语言兼容性与验收证据

`check`、`pack`、`upload` 的最终产物检查，CLI 的现成目录/ZIP 预览，以及浏览器导入，都检查已登记的目标运行时语言差异。它与 Canvas/WebGL/Audio API 合同独立；语法合法、编译成功或 Chrome 出画都不能证明真机支持。

## 当前基线

规则数据：仓库 `cli/assets/runtime/check/language-policy.json`，profile 为 `douyin-portable-js-v1`。当前只登记 Unicode 属性正则。证据来自 2026-12-06 的 Xiaomi 2201122C / Android 15 / 抖音 41.5.0：`\p{L}` 报 `Invalid property name`。这是保守兼容性基线，不代表所有 Android/iOS 版本都不支持，也不据此禁用尚未验证的其他语言特性。

- `language.regexp-unicode-property`：扫描所有包内 JS/MJS/CJS，包含主包、详情分包和依赖。发现带 u/v 的 `\p{…}`、`\P{…}` 字面量或可静态确定的 RegExp 调用时阻断。
- 识别直接的 `RegExp()`、`new RegExp()` 和全局对象成员访问，处理常量字符串拼接；局部同名绑定、注释、普通字符串不会按该规则阻断。
- 带 catch 的构造器调用只标记 `requires_review`，需要验证失败后的兼容实现。正则字面量不能靠同一个脚本的 try/catch 保证解析安全。
- 动态参数标记待验证，间接调用不能由静态扫描完全确定。Node 探针和浏览器模拟器的原生 RegExp 构造入口还会模拟该基线的异常，用于实际触发动态路径和降级分支；它不是抵抗反射或篡改内建对象的隔离机制。
- `language.analysis` 表示无法完成代码分析，不能当作兼容性通过。

修复应回到源代码，使用覆盖范围等价的字符集合或经验证的降级函数，再重打包。不能直接删除 u/v 标志，不能把中文或多语言匹配随意替换为 `[a-z]`，也不能仅降低 esbuild target：它可能只将字面量变成 `new RegExp()`，保留相同运行时依赖。

## 报告的含义

- `language_compatibility.status`：passed / requires_review / failed。通过仅表示没有命中已登记规则；结合 limitations 看静态分析边界。
- `container.status`：passed / incomplete / failed / skipped / not_applicable。Node 不存在时显示 skipped 和原因；探针异常退出、超时、输出无效为 failed。普通原生小游戏未接入 H5 探针时显示 not_applicable，语言静态检查仍执行。
- Node 探针记录 Node/V8 版本，其 Feed/详情帧数表示模拟帧回调，绘制调用不证明手机实际出画。
- 浏览器自检记录浏览器/JS 版本、CLI 版本/提交、规则版本和 `device_validation: not_verified`。启动后观察 1500 ms；Feed 往返/操作完成后再观察 1500 ms。`stability` 只覆盖该有限窗口，不证明之后不会报错。
- `--evidence` 目录包含 `selftest-report.json`，保留各 DPR、操作覆盖、原始运行报告和环境信息。无操作用例仍为未覆盖，详情冷启动仍需单独执行。

## 关联测试、上传和真机

1. 保留原始 ZIP/输入指纹与浏览器报告的 `report.build.source_hash`。
2. 对比 `report.build.language_compatibility.code_sha256` 与 check/pack/upload 输出的 `language_compatibility.code_sha256`，核对业务代码是否一致。该指纹按包内路径排序，对每个 JS 路径、原始字节分别写入 8 字节大端长度再计算 SHA-256；它不覆盖图片等资源，也不覆盖配置。
3. 资源和配置一致性仍由包指纹与变更核对保证。上传写入 appId 会改变 ZIP 哈希，不能直接要求上传前后 ZIP 哈希一致。upload 输出实际上传 ZIP 的 `package.sha256`，项目 state.json 同时记录上传 ZIP 指纹、代码指纹及语言规则版本。
4. 仅在产物、CLI/模拟器/规则版本、场景/DPR 和用例一致时复用测试结论；缺少证据明确标记，不把“平台处理成功”当成浏览器或真机验证通过。
5. 真机验证独立记录设备、系统、宿主版本、环境、作品/包版本、首帧截图和异常日志；使用修复后的同一版本复测 Feed 与详情。未验证的平台保持未验证。

`scripts/check-canvas2d.py` 专注 Canvas/API 的静态准入，不承担完整语言兼容性检查；必须结合上述公共产物检查与自检。
