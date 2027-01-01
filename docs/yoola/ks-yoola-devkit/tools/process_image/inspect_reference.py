#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict

from PIL import Image, ImageFilter, ImageStat


def inspect_reference(source: Path) -> Dict[str, Any]:
    source = Path(source).expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    with Image.open(source) as image:
        width, height = image.size
        edges = image.convert("L").filter(ImageFilter.FIND_EDGES)
        detail = round(ImageStat.Stat(edges).stddev[0], 2)
    minimum = min(width, height)
    classification = "low-resolution" if minimum < 512 else ("low-detail" if detail < 8 else "clear")
    return {"sourcePath": str(source), "size": [width, height], "minDimension": minimum,
            "detailScore": detail, "classification": classification,
            "identityDecision": "requires Media Director visual review"}


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect a character reference without changing it")
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    print(json.dumps(inspect_reference(args.source), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
