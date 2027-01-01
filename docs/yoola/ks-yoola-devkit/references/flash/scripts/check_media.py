#!/usr/bin/env python3
from __future__ import annotations

import argparse
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import List


REPO_ROOT = Path(__file__).resolve().parents[3]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.inspect_audio.wav import inspect_wav
from tools.media_common.files import describe_file
try:
    from tools.process_image.animate import inspect_animation
except ModuleNotFoundError as error:
    if error.name != 'PIL':
        raise
    raise SystemExit("Flash 媒体检查需要 Pillow。请在当前 Python 环境运行 python3 -m pip install Pillow。") from None
from tools.process_video.probe import probe


ASSET_RE = re.compile(r"^##\s+素材[：:]\s*(.+?)\s*$")
FIELD_RE = re.compile(r"^(类型|文件|状态|首帧|尾帧|尾帧要求|PNG fallback|采样帧检查|音频策略|人声检测|来源)[：:]\s*(.*?)\s*$")
AUDIO_TYPES = {"音频", "audio", "BGM", "ambient", "环境声", "foley", "拟音", "native-video-audio"}
VISUAL_TYPES = {"视频", "video", "动态图片", "animated-image", "静态图片", "static-image"}


@dataclass
class MediaReport:
    errors: List[str]
    checked_count: int


def check_media(media_path: Path, run_dir: Path) -> MediaReport:
    media_path = Path(media_path).expanduser().resolve()
    run_dir = Path(run_dir).expanduser().resolve()
    entries = []
    current = None
    for raw in media_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        match = ASSET_RE.match(line)
        if match:
            current = {"id": match.group(1)}
            entries.append(current)
            continue
        field = FIELD_RE.match(line)
        if current is not None and field:
            current[field.group(1)] = field.group(2).strip("` ")

    errors: List[str] = []
    checked = 0
    for entry in entries:
        if entry.get("状态") not in {"完成", "已完成", "passed"}:
            continue
        checked += 1
        if not entry.get("文件"):
            errors.append(f"素材 {entry['id']} 标记完成但缺少文件")
            continue
        source = Path(entry["文件"]).expanduser()
        source = source.resolve() if source.is_absolute() else (run_dir / source).resolve()
        if not source.is_file():
            errors.append(f"素材 {entry['id']} 文件不存在：{source}")
            continue
        try:
            suffix = source.suffix.lower()
            media_type = entry.get("类型", "")
            if media_type in VISUAL_TYPES and not entry.get("音频策略"):
                errors.append(f"素材 {entry['id']} 完成但缺少音频策略")
            if media_type in AUDIO_TYPES and entry.get("人声检测") not in {"通过", "passed", "不适用"}:
                errors.append(f"素材 {entry['id']} 缺少通过或不适用的人声检测")
            if media_type in {"foley", "拟音"} and not entry.get("来源"):
                errors.append(f"素材 {entry['id']} 拟音缺少来源")
            if media_type in {"视频", "video"}:
                if not entry.get("首帧"):
                    errors.append(f"素材 {entry['id']} 视频完成但缺少首帧")
                else:
                    first_frame = Path(entry["首帧"]).expanduser()
                    first_frame = first_frame.resolve() if first_frame.is_absolute() else (run_dir / first_frame).resolve()
                    if not first_frame.is_file():
                        errors.append(f"素材 {entry['id']} 首帧不存在：{first_frame}")
                if entry.get("采样帧检查") not in {"通过", "passed"}:
                    errors.append(f"素材 {entry['id']} 缺少通过的采样帧检查")
                tail_required = entry.get("尾帧要求")
                if tail_required not in {"是", "否"}:
                    errors.append(f"素材 {entry['id']} 缺少明确的尾帧要求（是/否）")
                elif tail_required == "是":
                    if not entry.get("尾帧"):
                        errors.append(f"素材 {entry['id']} 要求尾帧但缺少尾帧")
                    else:
                        tail = Path(entry["尾帧"]).expanduser()
                        tail = tail.resolve() if tail.is_absolute() else (run_dir / tail).resolve()
                        if not tail.is_file():
                            errors.append(f"素材 {entry['id']} 尾帧不存在：{tail}")
            if media_type in {"动态图片", "animated-image"}:
                fallback_value = entry.get("PNG fallback", "")
                if not fallback_value:
                    errors.append(f"素材 {entry['id']} 动态图片缺少 PNG fallback")
                else:
                    fallback = Path(fallback_value).expanduser()
                    fallback = fallback.resolve() if fallback.is_absolute() else (run_dir / fallback).resolve()
                    if not fallback.is_file() or fallback.suffix.lower() != ".png":
                        errors.append(f"素材 {entry['id']} PNG fallback 无效：{fallback}")
                if suffix != ".webp":
                    errors.append(f"素材 {entry['id']} 动态图片必须使用 WebP")
                else:
                    animation = inspect_animation(source)
                    if animation["frames"] < 24 or animation["durationMs"] < 3900 or animation["durationMs"] > 4100:
                        errors.append(f"素材 {entry['id']} 动态图片必须为约 4 秒且至少 24 帧")
            if suffix in {".mp4", ".mov", ".webm", ".mkv"}:
                probe(source)
            elif suffix == ".wav":
                inspect_wav(source)
            elif suffix in {".png", ".jpg", ".jpeg", ".webp", ".mp3", ".m4a", ".ogg"}:
                describe_file(source)
            else:
                errors.append(f"素材 {entry['id']} 使用不支持的格式：{suffix or '无扩展名'}")
        except Exception as exc:
            errors.append(f"素材 {entry['id']} 技术检查失败：{exc}")
    if not entries:
        errors.append("MEDIA.md 中未找到“## 素材：id”")
    completed = [entry for entry in entries if entry.get("状态") in {"完成", "已完成", "passed"}]
    needs_external_audio = any(
        entry.get("类型") in VISUAL_TYPES
        and entry.get("音频策略", "").strip() not in {"", "无", "native-video-audio"}
        for entry in completed
    )
    has_completed_audio = any(entry.get("类型") in AUDIO_TYPES for entry in completed)
    if needs_external_audio and not has_completed_audio:
        errors.append("完成视觉素材声明了外部音频策略，但缺少已完成的音频素材覆盖")
    return MediaReport(errors, checked)


def main() -> int:
    parser = argparse.ArgumentParser(description="检查 MEDIA.md 中已完成素材的路径和技术规格")
    parser.add_argument("media", type=Path)
    parser.add_argument("--run-dir", type=Path)
    args = parser.parse_args()
    report = check_media(args.media, args.run_dir or args.media.parent)
    if report.errors:
        for error in report.errors:
            print(f"错误：{error}")
        return 1
    print(f"通过：已检查 {report.checked_count} 个完成素材")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
