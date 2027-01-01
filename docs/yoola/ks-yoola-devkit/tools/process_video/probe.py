#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict


def classify(metrics: Dict[str, Any]) -> str:
    severe = sum((
        metrics.get("height", 0) < 480,
        metrics.get("bitrate", 0) < 300_000,
        metrics.get("blurScore", 100) < 35,
        metrics.get("blackFrameRatio", 0) > 0.10,
        metrics.get("freezeFrameRatio", 0) > 0.60,
    ))
    if severe >= 2 or metrics.get("height", 0) < 360:
        return "low-quality"
    if metrics.get("height", 0) >= 1080 and metrics.get("bitrate", 0) >= 1_200_000:
        return "clear"
    return "borderline"


def probe(source: Path) -> Dict[str, Any]:
    executable = shutil.which("ffprobe")
    if not executable:
        raise RuntimeError("ffprobe is required")
    source = Path(source).expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    result = subprocess.run([
        executable, "-v", "error",
        "-show_entries", "format=duration,bit_rate,size,format_name:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels",
        "-of", "json", str(source),
    ], check=True, capture_output=True, text=True)
    raw = json.loads(result.stdout)
    streams = raw.get("streams") or []
    video = next((item for item in streams if item.get("codec_type") == "video"), None)
    if not video:
        raise ValueError("source has no video stream")
    media_format = raw.get("format") or {}
    report = {
        "sourcePath": str(source),
        "durationSec": float(media_format.get("duration") or 0),
        "sizeBytes": int(media_format.get("size") or source.stat().st_size),
        "format": media_format.get("format_name"),
        "codec": video.get("codec_name"),
        "width": int(video.get("width") or 0),
        "height": int(video.get("height") or 0),
        "frameRate": video.get("r_frame_rate"),
        "bitrate": int(media_format.get("bit_rate") or 0),
        "hasAudio": any(item.get("codec_type") == "audio" for item in streams),
        "hasSubtitles": any(item.get("codec_type") == "subtitle" for item in streams),
    }
    report["classification"] = classify(report)
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Probe video technical metadata and baseline quality")
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    print(json.dumps(probe(args.source), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
