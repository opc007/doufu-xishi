#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, Iterable

from PIL import Image, ImageChops, ImageStat


def inspect_identity_continuity(frames: Iterable[Path]) -> Dict[str, Any]:
    paths = [Path(path).expanduser().resolve() for path in frames]
    if len(paths) < 2:
        raise ValueError("at least two frames are required")
    images = []
    for path in paths:
        if not path.is_file():
            raise FileNotFoundError(path)
        with Image.open(path) as image:
            images.append(image.convert("RGB").resize((64, 64)))
    baseline = images[0]
    differences = [round(sum(ImageStat.Stat(ImageChops.difference(baseline, image)).mean) / 3 / 255, 4)
                   for image in images[1:]]
    return {"frames": [str(path) for path in paths], "maxVisualDifference": max(differences),
            "requiresVisualReview": True, "identityApproved": False,
            "note": "Pixel similarity only flags drift; Media Director must compare identity features to approved Anchor."}


def main() -> int:
    parser = argparse.ArgumentParser(description="Flag visual drift across review frames; never auto-approve identity")
    parser.add_argument("frames", nargs="+", type=Path)
    args = parser.parse_args()
    print(json.dumps(inspect_identity_continuity(args.frames), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
