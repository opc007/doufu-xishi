#!/usr/bin/env python3
"""Compress oversized completed Flash-drama MP4 assets without changing paths."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional


DEFAULT_SIZE_THRESHOLD_BYTES = 8 * 1024 * 1024
DEFAULT_BITRATE_THRESHOLD = 2_000_000
ASSET_RE = re.compile(r"^##\s+素材[：:]\s*(.+?)\s*$")
FIELD_RE = re.compile(r"^(类型|文件|状态)[：:]\s*(.*?)\s*$")
COMPLETED_STATUSES = {"完成", "已完成", "passed"}
VIDEO_TYPES = {"视频", "video"}


class CompressionError(RuntimeError):
    pass


@dataclass(frozen=True)
class VideoEntry:
    asset_id: str
    path: Path


@dataclass(frozen=True)
class VideoMetadata:
    duration: float
    width: int
    height: int
    bitrate: int
    codec: str
    pix_fmt: str
    has_audio: bool


def parse_video_entries(media_path: Path, run_dir: Path) -> List[VideoEntry]:
    media_path = Path(media_path).expanduser().resolve()
    run_dir = Path(run_dir).expanduser().resolve()
    entries: List[Dict[str, str]] = []
    current: Optional[Dict[str, str]] = None
    for raw in media_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        asset_match = ASSET_RE.match(line)
        if asset_match:
            current = {"id": asset_match.group(1)}
            entries.append(current)
            continue
        field_match = FIELD_RE.match(line)
        if current is not None and field_match:
            current[field_match.group(1)] = field_match.group(2).strip("` ")

    videos: List[VideoEntry] = []
    for entry in entries:
        if entry.get("类型") not in VIDEO_TYPES or entry.get("状态") not in COMPLETED_STATUSES:
            continue
        raw_path = entry.get("文件", "")
        if not raw_path:
            raise ValueError(f"completed video {entry['id']} has no file")
        source = Path(raw_path).expanduser()
        source = source.resolve() if source.is_absolute() else (run_dir / source).resolve()
        try:
            source.relative_to(run_dir)
        except ValueError as exc:
            raise ValueError(f"completed video must stay inside RUN_DIR: {source}") from exc
        if source.suffix.lower() != ".mp4":
            continue
        if not source.is_file():
            raise FileNotFoundError(source)
        videos.append(VideoEntry(entry["id"], source))
    return videos


def probe_video(path: Path, ffprobe: str = "ffprobe") -> VideoMetadata:
    command = [
        ffprobe,
        "-v",
        "error",
        "-show_entries",
        "format=duration,bit_rate:stream=codec_type,codec_name,pix_fmt,width,height,bit_rate",
        "-of",
        "json",
        str(path),
    ]
    try:
        completed = subprocess.run(command, check=True, capture_output=True, text=True)
        payload = json.loads(completed.stdout)
    except (OSError, subprocess.CalledProcessError, json.JSONDecodeError) as exc:
        detail = getattr(exc, "stderr", "") or str(exc)
        raise CompressionError(f"ffprobe failed for {path}: {detail}") from exc

    streams = payload.get("streams", [])
    video = next((stream for stream in streams if stream.get("codec_type") == "video"), None)
    if video is None:
        raise CompressionError(f"video stream missing: {path}")
    media_format = payload.get("format", {})
    bitrates = [media_format.get("bit_rate"), video.get("bit_rate")]
    bitrate = max((int(value) for value in bitrates if value not in {None, ""}), default=0)
    try:
        duration = float(media_format.get("duration") or 0)
        width = int(video.get("width") or 0)
        height = int(video.get("height") or 0)
    except (TypeError, ValueError) as exc:
        raise CompressionError(f"invalid ffprobe metadata for {path}") from exc
    if duration <= 0 or width <= 0 or height <= 0:
        raise CompressionError(f"incomplete ffprobe metadata for {path}")
    return VideoMetadata(
        duration=duration,
        width=width,
        height=height,
        bitrate=bitrate,
        codec=str(video.get("codec_name") or ""),
        pix_fmt=str(video.get("pix_fmt") or ""),
        has_audio=any(stream.get("codec_type") == "audio" for stream in streams),
    )


def compression_reasons(
    file_size: int,
    metadata: VideoMetadata,
    size_threshold_bytes: int = DEFAULT_SIZE_THRESHOLD_BYTES,
    bitrate_threshold: int = DEFAULT_BITRATE_THRESHOLD,
) -> List[str]:
    reasons = []
    if file_size > size_threshold_bytes:
        reasons.append("size")
    if metadata.bitrate > bitrate_threshold:
        reasons.append("bitrate")
    return reasons


def build_ffmpeg_command(
    source: Path,
    output: Path,
    metadata: VideoMetadata,
    ffmpeg: str = "ffmpeg",
) -> List[str]:
    command = [
        ffmpeg,
        "-v",
        "error",
        "-y",
        "-i",
        str(source),
        "-map",
        "0:v:0",
        "-map",
        "0:a?",
        "-vf",
        "scale='min(720,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease,"
        "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v",
        "libx264",
        "-profile:v",
        "main",
        "-pix_fmt",
        "yuv420p",
        "-b:v",
        "1200k",
        "-maxrate",
        "1500k",
        "-bufsize",
        "2400k",
    ]
    if metadata.has_audio:
        command.extend(["-c:a", "aac", "-b:a", "96k"])
    else:
        command.append("-an")
    command.extend(["-movflags", "+faststart", str(output)])
    return command


def validate_output(
    original: VideoMetadata,
    output: VideoMetadata,
    original_size: int,
    output_size: int,
) -> None:
    if abs(original.duration - output.duration) > 0.15:
        raise CompressionError("compressed duration changed by more than 0.15 seconds")
    if (original.width > original.height) != (output.width > output.height):
        raise CompressionError("compressed orientation changed")
    if output.width > original.width or output.height > original.height:
        raise CompressionError("compressed dimensions grew")
    if original.has_audio != output.has_audio:
        raise CompressionError("compressed audio track parity changed")
    if output.codec != "h264":
        raise CompressionError("compressed codec must be h264")
    if output.pix_fmt != "yuv420p":
        raise CompressionError("compressed pixel format must be yuv420p")
    if output_size >= original_size:
        raise CompressionError("compressed output is not smaller")


def compress_one(
    entry: VideoEntry,
    run_dir: Path,
    size_threshold_bytes: int = DEFAULT_SIZE_THRESHOLD_BYTES,
    bitrate_threshold: int = DEFAULT_BITRATE_THRESHOLD,
    ffmpeg: str = "ffmpeg",
    ffprobe: str = "ffprobe",
    probe_func: Callable[..., VideoMetadata] = probe_video,
    run_func: Callable[..., Any] = subprocess.run,
) -> Dict[str, Any]:
    run_dir = Path(run_dir).expanduser().resolve()
    source = Path(entry.path).resolve()
    original_size = source.stat().st_size
    original_metadata = probe_func(source, ffprobe=ffprobe)
    reasons = compression_reasons(
        original_size,
        original_metadata,
        size_threshold_bytes=size_threshold_bytes,
        bitrate_threshold=bitrate_threshold,
    )
    base_result: Dict[str, Any] = {
        "id": entry.asset_id,
        "path": str(source),
        "reasons": reasons,
        "beforeBytes": original_size,
        "beforeBitrate": original_metadata.bitrate,
    }
    if not reasons:
        return {**base_result, "status": "skipped", "reason": "below-threshold"}

    temporary = source.with_name(f".{source.stem}.video-compress.partial.mp4")
    try:
        command = build_ffmpeg_command(source, temporary, original_metadata, ffmpeg=ffmpeg)
        run_func(command, check=True, capture_output=True, text=True)
        if not temporary.is_file():
            raise CompressionError("ffmpeg did not create compressed output")
        output_metadata = probe_func(temporary, ffprobe=ffprobe)
        output_size = temporary.stat().st_size
        try:
            validate_output(original_metadata, output_metadata, original_size, output_size)
        except CompressionError as exc:
            if "not smaller" in str(exc):
                return {**base_result, "status": "skipped", "reason": "not-smaller", "afterBytes": output_size}
            raise

        relative = source.relative_to(run_dir)
        backup = run_dir / ".cache" / "video-originals" / relative
        backup.parent.mkdir(parents=True, exist_ok=True)
        if not backup.exists():
            shutil.copy2(source, backup)
        os.replace(temporary, source)
        return {
            **base_result,
            "status": "compressed",
            "afterBytes": output_size,
            "afterBitrate": output_metadata.bitrate,
            "backupPath": str(backup),
        }
    except subprocess.CalledProcessError as exc:
        detail = exc.stderr or exc.stdout or str(exc)
        raise CompressionError(f"ffmpeg failed for {source}: {detail}") from exc
    except OSError as exc:
        raise CompressionError(f"video compression failed for {source}: {exc}") from exc
    finally:
        if temporary.exists():
            temporary.unlink()


def compress_videos(
    media_path: Path,
    run_dir: Path,
    size_threshold_bytes: int = DEFAULT_SIZE_THRESHOLD_BYTES,
    bitrate_threshold: int = DEFAULT_BITRATE_THRESHOLD,
    report_path: Optional[Path] = None,
) -> Dict[str, Any]:
    results = []
    for entry in parse_video_entries(media_path, run_dir):
        try:
            results.append(
                compress_one(
                    entry,
                    run_dir,
                    size_threshold_bytes=size_threshold_bytes,
                    bitrate_threshold=bitrate_threshold,
                )
            )
        except Exception as exc:
            results.append({"id": entry.asset_id, "path": str(entry.path), "status": "failed", "error": str(exc)})
    report = {"ok": not any(item["status"] == "failed" for item in results), "videos": results}
    if report_path is not None:
        report_path = Path(report_path).expanduser().resolve()
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Compress oversized completed videos listed in Flash MEDIA.md")
    parser.add_argument("media", type=Path)
    parser.add_argument("--run-dir", required=True, type=Path)
    parser.add_argument("--size-threshold-mb", type=float, default=8.0)
    parser.add_argument("--bitrate-threshold", type=int, default=DEFAULT_BITRATE_THRESHOLD)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    report = compress_videos(
        args.media,
        args.run_dir,
        size_threshold_bytes=int(args.size_threshold_mb * 1024 * 1024),
        bitrate_threshold=args.bitrate_threshold,
        report_path=args.report,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
