# 导出与发布边界

已有原Yoroll工程且可用时，其本地导出工具为：

```sh
python3 server/template/generate_game_zip.py /path/to/project.json --name example-drama --appid USER_APP_ID --out /path/to/output
```

命令在用户自己的Yoroll根目录执行；本包不提供server目录或端上模板。先检查脚本help、模板存在及用户自己的AppID；不沿用原工程默认测试ID。缺失时改用本包ks-yoola-devkit脚手架并显式实现剧情适配。

原导出映射：project.id/title→meta；chapters→章节；scene.id→nodeId；有video则视频节点，否则image；next/options.target→nextNodeId；scene.image可作首帧；入口为首章首节点。homepage.image保持包内相对路径并写入实际封面，不能覆盖成空串；竖封面优先，图片内容与扩展名一致。

原映射存在边界：多状态可能只支持单favor数值；条件/广告未自动完整实现；qte可能降为按钮；缺视频/图片可能仅warning；首末帧不一定齐备。交付时这些应是阻断项：缺媒体先补，条件与QTE真实实现后测试，不静默接受弱化。平台广告配置必须用用户自己的配置，不能带默认标识。

preview.py/预览二维码涉及向平台上传开发包，只在用户已有相应授权时执行，使用`--no-open`避免打开浏览器；扫码需要用户设备。原工程正式发布渠道未接入，不能把预览成功当正式上线。

若导出目标是Yoola：以ks-yoola-devkit的Canvas、资源路径、模块、分包和校验为准；Yoroll旧模板的远程URL或DOM机制不能直接照搬。输出适配差异、包体校验、测试版本及真机结果，最后由用户按平台流程正式发布。
