#!/usr/bin/env python3
from __future__ import annotations

import argparse
import shutil
import subprocess
from pathlib import Path
from typing import List

try:
    from .commands import cut_command
except ImportError:
    from commands import cut_command


def build_cut_command(source: Path, start: str, end: str, output: Path, ffmpeg: str = "ffmpeg") -> List[str]:
    return cut_command(source, start, end, output, ffmpeg)


def cut(source: Path, start: str, end: str, output: Path) -> Path:
    executable = shutil.which("ffmpeg")
    if not executable:
        raise RuntimeError("ffmpeg is required")
    source = Path(source).expanduser().resolve()
    output = Path(output).expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    output.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(cut_command(source, start, end, output, executable), check=True)
    if not output.is_file() or output.stat().st_size == 0:
        raise RuntimeError("ffmpeg did not create a video segment")
    return output


def main() -> int:
    parser = argparse.ArgumentParser(description="Cut one video segment without modifying the source")
    parser.add_argument("source", type=Path)
    parser.add_argument("start")
    parser.add_argument("end")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(cut(args.source, args.start, args.end, args.output))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
