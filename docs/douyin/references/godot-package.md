# Godot 打包与拆包

> 仅在用户明确强行要求使用 Godot 或主动提供已有 Godot 工程时参考本文；从 0 到 1 新建互动内容请使用 Canvas 2D 或 Three.js，非用户明确要求不要主动提起 Godot。

需要 Python 3.10+ 和 Godot 4.5。令 `TOOL` 指向本 skill 的 `scripts/godot_package.py`，`PROJECT` 指向含 `project.godot` 的工程，`OUT` 指向工程外的新目录。可通过环境变量 `GODOT_BIN` 指定 Godot 可执行文件。

## 导出互动内容

```sh
python3 "$TOOL" prepare --project "$PROJECT"
python3 "$TOOL" export --project "$PROJECT" --output "$OUT"
```

已有 AppID 时，在 prepare 加 `--app-id "$APP_ID"`。prepare 会安装 TTSDK 和资源优化插件并准备导出预设。export 从预设读取自定义模板，或从模板服务获取匹配版本。导出完成后对含 `game.js` 和 `game.json` 的目录运行抖音小站CLI的 `check` 和[无头自检](preview-selftest.md)；打 ZIP 时对该目录运行 `pack`。

主入口见[主入口规范](container.md#32-按钮与主入口)。`godot-to-douyin` 单独提供（本仓库可执行 `make -C cli build-godot` 生成 `./cli/bin/godot-to-douyin`）。

## 默认加载进度页

每个 Godot 互动内容包都使用同一套加载页。从 Feed 或详情页冷启动时，Godot 启动器拿到互动内容画布便绘制进度条，按引擎报告的实际进度更新。宿主拉起互动内容子进程、下载主包发生在此之前。启动器报告加载完成或 Godot 绘出首帧后，加载页停止绘制。工程无需提供封面、修改启动场景或额外注入脚本。

`godot-to-douyin` 与本 skill 的 `export` 都会生成该启动逻辑。已有标准 Godot 导出目录通过本版本抖音小站CLI的 `pack` 重新打包时也会接入。验收时分别冷启动 Feed 和详情页，确认首帧后进度条消失，切页后仍能看到互动内容画面。

## Feed 主包与详情分包

在 Godot 的导出设置里为 Feed 建立 `tt-minigame` 预设，为详情建立 `tt-minigame-subpackage` 预设。两者都选择「导出选中的场景」或「导出选中的资源」。前者选启动场景和 Feed 入口，后者选详情场景及详情专用资源，并把后者的 `douyin/subpackage_name` 设为 `detail`。Feed 中通过字符串路径延迟加载详情，引用详情的 preload 或场景静态依赖会将其带入主包。

```sh
python3 "$TOOL" export --project "$PROJECT" --preset Feed --detail-preset Detail --output "$OUT"
```

将命令中的 Feed、Detail 换成实际预设名称。导出器会检查详情根资源只出现在详情包中。导出后核对 `game.json` 的 `subpackages`、`godot/main.bin` 和 `detail/detail.bin`。互动内容运行时在 Feed 首帧后预加载详情，直接进入详情或切页时再按下文挂载资源。分别验证冷启动直达详情和从 Feed 进入详情。

通过抖音小站CLI打包时，在启动场景的 `_ready()` 里同步调用 `DouyinSceneEvents.defer_detail_ready()`，并连接 `DouyinSceneEvents.detail_page_ready` 来加载详情。详情场景挂载并接好交互后调用 `DouyinSceneEvents.report_detail_ready()`，确认详情首屏就绪。分别核对直达详情和 Feed 启动时的首屏出画与交互。更改需要重新导出 Godot 工程。

保留 Feed 和详情预设后，可为后续内容创建自己的 `tt-minigame-subpackage` 预设。每个预设使用唯一的 `douyin/subpackage_name`，在上述导出命令后追加 `--extra-preset Lake --extra-preset Forest` 等参数。开发者决定额外包的内容和加载时机。可以在详情首屏可交互后预取，再在玩家进入后续区域时加载场景。

### 挂载分包资源

使用 CLI 内置 Godot Web 模板时，将返回的 PCK 字节写入 `/tmp` 的内存文件系统。Android 真机曾在 `user://` 写临时 PCK 时遇到宿主 `openSync` 失败，`/tmp` 由 Godot Web 运行时处理。以下示例挂载详情包，额外包传入自己的名字和包内路径，例如 `lake` 和 `lake/lake.bin`。

```gdscript
func mount_package(package_name: String, package_path: String) -> bool:
	var reply := await Dy.load_package_file(package_name, package_path)
	if not reply.get("ok", false):
		return false
	var path := "/tmp/%s.pck" % package_name
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return false
	var written := file.store_buffer(reply["data"])
	file.close()
	return written and ProjectSettings.load_resource_pack(path, false)
```

挂载成功后再用 `ResourceLoader.load()` 读取 `res://` 场景。同包的预取与切页应共用一次挂载，重复进入时复用已挂载资源。文件随实例结束释放，资源仍可能被读取时保留对应的 PCK。

## 检查和解出包内文件

```sh
python3 "$TOOL" inspect-pack "$OUT/godot/main.bin" --entries 10
python3 "$TOOL" inspect-pack "$OUT/detail/detail.bin" --entries all
python3 "$TOOL" inspect-pack "$OUT/godot/main.bin" --extract-to "$WORK/feed-files" --output "$WORK/feed.json"
```

`WORK` 是工程外的工作目录。支持可挂载的 Godot PCK 和使用相同格式的 BIN。JSON 含全部条目、资源类型、字节数和可识别的源路径；文本 Top N 从全包选取。解包目录必须是新目录，保留导出时的路径和字节，包括导入后的纹理、二进制场景和 remap 文件。原始 PNG、可编辑场景和脚本源码能否取得取决于包中实际保存的内容。只有互动内容 ZIP 时，先解开外层 ZIP，再对各 BIN 分别执行命令。

## 资源分析工具

导出报告提供总包、主包和分包字节数；`inspect-pack` 可列出 BIN 中的资源。`resource_optimization.json` 支持配置纹理预设和匹配路径；资源调整与否由作品需求、平台限制和实际观测决定。

```sh
python3 "$TOOL" scan-unused-resource --project "$PROJECT" --output "$WORK/resources.json"
python3 "$TOOL" config-export-resources --project "$PROJECT"
```

在工程的 `export_resources.json` 中，`simple` 只适用于已确认可排除的文件；`aggressive` 根据 keep 根资源及其依赖计算候选。先补齐动态加载、JSON 路径、默认字体与详情场景，再应用规则。已有的规则文件由工程维护。应用规则时会保留预设显式选择的 Feed 场景和资源。分包工程还需检查公共数据文件的 include 配置，避免将详情独有数据带入 Feed。重新导出到新目录，用相同口径比较前后字节数，并验证受影响的场景。
