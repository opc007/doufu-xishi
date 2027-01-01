#!/usr/bin/env python3
from __future__ import annotations

import argparse
import shutil
import subprocess
from pathlib import Path
from typing import List

try:
    from .commands import extract_command
except ImportError:
    from commands import extract_command


def build_extract_command(source: Path, timestamp: str, output: Path, ffmpeg: str = "ffmpeg") -> List[str]:
    return extract_command(source, timestamp, output, ffmpeg)


def extract(source: Path, timestamp: str, output: Path) -> Path:
    executable = shutil.which("ffmpeg")
    if not executable:
        raise RuntimeError("ffmpeg is required")
    source = Path(source).expanduser().resolve()
    output = Path(output).expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    output.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(extract_command(source, timestamp, output, executable), check=True)
    if not output.is_file() or output.stat().st_size == 0:
        raise RuntimeError("ffmpeg did not create a frame")
    return output


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract one frame without modifying the source video")
    parser.add_argument("source", type=Path)
    parser.add_argument("timestamp")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(extract(args.source, args.timestamp, args.output))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
