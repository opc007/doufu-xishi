# 离线素材优化与静态预算

超限先[分包或去重](dy-interactive.md#自动拆包)。PNG 无损压缩后须更小且尺寸、像素、透明度和色彩不变。避免反复转存 JPEG。缩图、降低视频码率或帧率、模型量化前，先说明影响并取得用户同意。

移动端 H5 默认保留 GLB 顶点，贴图只做外置和去重。**有损压缩默认关闭**。仍需缩小整包且用户同意时，将 `openplay.json` 的 `slim.lossyTextures` 设为 `true`。对比同一场景的文字、细线和材质，细节受损就关闭。

## 颜色图清单

面向支持 `slim.colorEdges` 的移动 H5 CLI。生成器从素材绑定记录同步产出工程外 JSON 数组，每行为构建前的相对路径、用途和目标长边，例如 `[["assets/paper.jpg","uv",768],["detail/assets/bg.png","fit",1024],["assets/atlas.png","keep",0]]`。同一资源所有消费者都须满足契约。仅整图色彩 UV 用 uv，仅目标尺寸由布局给定的五参数绘制用 fit。三或九参数绘制、依赖原图像素的布局、读回、裁剪、数组层、图集、数据或不明用途一律 keep。声明须随代码重新生成。

从 Skill 目录执行 `bash scripts/optimize-images.sh audit 项目目录 清单.json` 核对尺寸和 RGBA8，再用 `bash scripts/optimize-images.sh batch 项目目录 清单.json` 生成配置片段。输出只到标准输出。只替换工程副本中 `openplay.json` 的 `slim.colorEdges` 字段，保留其他设置，不与 `lossyTextures` 并用。按最大显示尺寸选长边，单次最多减半，2 的幂纹理按整级缩放。实际压缩在 CLI 构建目录完成。长边填 0 表示保留。仅无图的自包含 GLB 可与独立颜色图同批。遇到其他模型、图表、别名、特殊色彩信息或无字节收益可能保留原图，核对打包结果。

存量游戏先按上文取得范围授权，不明用途不猜测。对比相同输入下的透明边缘、细线、材质、文字、布局、命中、返回和恢复。出现差异或路径未覆盖时移除相应声明并从原素材重建。

## 记录基线

对同一份工程运行 `pack <目录> --out before.zip --json > before.json`。`before.json` 和 ZIP 放在工程目录外。按 `asset_budget.packages` 的 `root` 找主包、`detail` 和自定义分包。`largest_images` 按纹理估算值或解码像素量排序，最多显示 10 项。`file_bytes` 是单文件或 GLB 内图片字节数，ZIP 字节数用 `package` 字段。

- `decoded_rgba8_bytes` 按宽高和每像素 4 字节计算。普通 H5 散图只提供该值，未识别出 GPU 纹理配置时 `estimated_gpu_bytes` 为 `null`。
- glTF/GLB 核心材质贴图按 RGBA8 和采样器 mipmap 设置估算。同一模型内同源、同采样器且颜色空间相同的引用计一次。Three.js 未跟踪到材质引用的散图按完整 mipmap 链估算，可能高于作品实际使用。
- `unestimated` 列出可定位的未覆盖项和原因。动态 Canvas、运行时生成纹理、渲染目标和实际加载、释放时机不在文件扫描覆盖范围内。分包数值用于定位素材和对照版本，真机峰值取决于同一时刻实际驻留的资源。

### 原生引擎导出产物

- Cocos Creator 和 LayaAir 的抖音小游戏产物可用 `check --json` 或 `pack --json` 统计每个包内散图的尺寸、文件大小和 RGBA8 解码量。KTX2、PVR 等纹理格式和原生模型内嵌贴图列入 `unestimated`。
- Godot 的互动内容产物可用相同命令扫描。Go 版 `godot-to-douyin export|convert --json` 也输出 `asset_budget`。扫描器读取 PCK v2/v3 和同内容 BIN 中的散图及二维 `.ctex`。常见 8 位导入纹理按 RGBA8 和已存储的 mip 层数估算，原始 GPU 压缩块按字节数统计，前提是运行设备支持对应格式。加密索引和 Basis 等格式列入 `unestimated`。如果导出包同时包含多个平台纹理变体，报告会逐项统计。

## 生成副本

图像脚本用本机 `ffmpeg` 和 `ffprobe`。从 Skill 目录运行下面的脚本，输出使用新的文件名。验图后再在待打包的工程副本里替换对应素材。原生引擎在源工程中替换素材后重新导入和导出。以下材质绑定和 Canvas 采样诊断示例对应 H5。

### 大图

```bash
bash scripts/optimize-images.sh resize terrain.png terrain-smaller.png 1024
```

按最大边等比缩小静态 PNG/JPG。已有小图直接复制原文件，有透明像素的索引色 PNG 缩放前会展开为 RGBA。目标尺寸按使用场景确定。透明 UI 保持 PNG，JPEG 仅用于已有不透明彩色图。检查画面、透明边缘和纹理细节，再比较最终 ZIP。H5 默认将 WebP 转成 PNG。

### 帧图集

使用 `drawImage` 源矩形、SpriteSheet 元数据或帧坐标表的图集，先确认行列、边距和帧尺寸。缩小规则网格图集时按整数帧尺寸生成整图，同步按新尺寸计算源坐标和帧大小，保持原目标绘制尺寸和帧序。像素画图集同时核对索引色和原采样方式。暂时无法更新帧坐标时，保留图集分辨率。

`check --json` 和 `pack --json` 的容器探针会报告实际观察到的包内 PNG/JPG 源矩形越界，规则为 `container.canvas-source-rect-clipped`。告警带图片路径、实际尺寸和采样矩形。Feed 和详情各自补采样，补采样异常通过 `container.canvas-atlas-sample-incomplete` 提醒。探针只采样有限帧，改图集后仍要在模拟器对比同一动画帧并验证完整动画。

### ORM

```bash
bash scripts/optimize-images.sh orm ao.png roughness.png metalness.png orm.png
```

输入须是同尺寸 8 位单通道线性 PNG。脚本按 R=AO、G=粗糙度、B=金属度逐像素合并。先确认输入的 UV、纹理变换和采样方式兼容。在 glTF 中让 `occlusionTexture.index` 和 `pbrMetallicRoughness.metallicRoughnessTexture.index` 指向同一纹理，保留材质强度及系数。独立 Three.js 材质使用 `aoMap`、`roughnessMap`、`metalnessMap` 时复用同一个线性 `Texture`。校对三路材质效果，确认旧图无引用后从打包工程副本移出。已有 glTF 的 metallic-roughness 合图时，先考虑复用其空闲 R 通道。

### 模型

有内嵌贴图的 `.glb` 输出到单独的目录，再从外置 PNG/JPG 中挑大图缩小。仅外置贴图可用 `copy`。几何体需要压缩时试做 `KHR_mesh_quantization`，下例将量化和贴图外置放在一次导出中。源模型使用 Draco、Meshopt 或 KTX2 时，先按容器转换配方处理。 [贴图外置与扩展适配](threejs/threejs-recipes.md#gltf-textures)

```bash
mkdir optimized-model
npx @gltf-transform/cli@4.5.1 quantize terrain.glb optimized-model/terrain.gltf
```

把模型入口改为 `.gltf` 后保留新目录内的相对引用。对照节点、动画、蒙皮和材质，还要验证碰撞、射线拾取等使用几何坐标的代码。

## 对比与复测

用同样的 CLI 和配置对优化副本执行 `pack <目录> --out after.zip --json > after.json`，再运行 `perf compare-package before.json after.json --json`。分别记录 ZIP、主包、各分包的字节变化，以及 `asset_budget` 中相同分包的纹理估算变化。核对 Feed 首屏、点按、进详情、额外包按需加载及目标材质。需要判定启动、帧率或内存收益时，在同设备、版本和缓存条件下补前后真机采样。
