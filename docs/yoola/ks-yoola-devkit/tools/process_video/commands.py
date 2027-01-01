from __future__ import annotations

from pathlib import Path
from typing import List


def extract_command(source: Path, timestamp: str, output: Path, ffmpeg: str = "ffmpeg") -> List[str]:
    return [ffmpeg, "-v", "error", "-ss", timestamp, "-i", str(source), "-frames:v", "1", "-y", str(output)]


def cut_command(source: Path, start: str, end: str, output: Path, ffmpeg: str = "ffmpeg") -> List[str]:
    return [ffmpeg, "-v", "error", "-ss", start, "-to", end, "-i", str(source), "-map", "0:v:0", "-map", "0:a?", "-c", "copy", "-y", str(output)]
