# 显式字幕计划与本地工具

需要Python 3、ffmpeg/ffprobe；烧录字幕需libass和可用中文字库。所有正式处理（包括干净源仅加字幕）均需torch、numpy、opencv-python；去字另需用户自行取得的兼容LaMa TorchScript模型。包内不提供模型、下载器或模型服务接口。仅校验计划不加载去字模型。

```json
{
  "source": "input.mp4",
  "source_sha256": "REPLACE_WITH_ACTUAL_SHA256",
  "frame_size": [720, 1280],
  "text_evidence": "经原声及角色词表核对",
  "repairs": [{"start": 0, "end": 3.2, "roi": [32,800,656,250], "mask": [65,909,573,52]}],
  "captions": [{"start": 0, "end": 3.1, "text": "请先核对编号。"}],
  "style": {"font_name": "Noto Sans CJK SC", "font_size": 38, "margin_v": 318}
}
```

示例坐标仅为格式示意，必须按当前视频重新测量。source相对命令工作目录解析，建议写绝对路径。时间以当前实际切片零秒为原点；roi/mask为源像素[x,y,width,height]，mask须位于roi内。跨镜头分别设区间；修复区间左闭右开。

```sh
python3 scripts/repair.py plan.json --out repaired.mp4 --check-only
python3 scripts/repair.py plan.json --out repaired.mp4 --model /path/to/user-model.pt
python3 scripts/test_validation.py
```

需自选ffmpeg时加`--ffmpeg /path/to/ffmpeg`；先用`ffmpeg -filters`确认ass。`--check-only`仍需源视频、正确哈希和ffprobe。检查中文字体的实际字形，不能仅凭字体名通过。

干净源可以显式`source_is_clean:true`并省略repairs；不能把未知硬字幕冒认为干净。新增字幕时间及ASS舍入后的实际呈现帧必须全部处于去字覆盖范围。空间是否真正清除旧字仍靠图审。

脚本只处理CFR，VFR先显式规范化并保存时间映射。输出H264、复制原音轨，检查全解码、PCM音频哈希和帧数，生成`.report.json`；拒绝覆盖源和已有输出。缺失音轨等输入边界按脚本实际错误处理，不虚报完成。

先做2–3秒试片；检查残字、描边、人物/道具损伤、动态闪烁和字幕边界相邻帧，再处理全片。去字会重建像素，不是无损。选择停帧需使用同一末帧派生，不能换未来镜头；单独检查播放器实际停止帧与控件叠层。执行成功不代表视觉或故事通过。
