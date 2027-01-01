#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path
from typing import Any, Dict, List

try:
    from .extract import extract
    from .probe import probe
except ImportError:
    from extract import extract
    from probe import probe


def sample_timestamps(duration: float) -> List[Dict[str, Any]]:
    if duration <= 0:
        raise ValueError("duration must be positive")
    return [{"percent": str(percent), "seconds": round(duration * fraction, 3)}
            for percent, fraction in ((0, 0), (25, .25), (50, .5), (75, .75), (100, .999))]


def extract_review_frames(source: Path, output_dir: Path) -> Dict[str, Any]:
    source = Path(source).expanduser().resolve()
    output_dir = Path(output_dir).expanduser().resolve()
    samples = sample_timestamps(probe(source)["durationSec"])
    # Last presentation time may be earlier than duration, especially on short clips.
    frames = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                             "-show_entries", "packet=pts_time", "-of", "csv=p=0", str(source)],
                            check=True, capture_output=True, text=True)
    pts = [float(line.split(",")[0]) for line in frames.stdout.splitlines()
           if line.split(",")[0] not in ("", "N/A")]
    if pts:
        last = int((max(pts) - min(pts)) * 1000) / 1000
        for item in samples:
            item["seconds"] = min(last, item["seconds"]) if item["percent"] != "100" else last
    output_dir.mkdir(parents=True, exist_ok=True)
    for item in samples:
        target = output_dir / f"frame-{item['percent'].zfill(3)}.png"
        extract(source, f"{item['seconds']:.3f}", target)
        item["file"] = str(target)
    return {"sourcePath": str(source), "samples": samples}


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract 0/25/50/75/100% review frames")
    parser.add_argument("source", type=Path)
    parser.add_argument("output_dir", type=Path)
    args = parser.parse_args()
    print(json.dumps(extract_review_frames(args.source, args.output_dir), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
