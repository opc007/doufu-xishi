#!/usr/bin/env python3
from __future__ import annotations

import argparse
import os
import tempfile
from pathlib import Path
from typing import Tuple

from PIL import Image, ImageOps


def normalize_png(source: Path, output: Path, size: Tuple[int, int] = (720, 1280)) -> Path:
    source = Path(source).expanduser().resolve()
    output = Path(output).expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    output.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=f".{output.name}.", suffix=".png", dir=str(output.parent))
    os.close(descriptor)
    try:
        with Image.open(source) as raw:
            normalized = ImageOps.fit(raw.convert("RGB"), size, method=Image.Resampling.LANCZOS)
            normalized.save(temporary, format="PNG", optimize=True)
        Path(temporary).replace(output)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise
    return output


def main() -> int:
    parser = argparse.ArgumentParser(description="Normalize an image to an exact PNG canvas")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--width", type=int, default=720)
    parser.add_argument("--height", type=int, default=1280)
    args = parser.parse_args()
    print(normalize_png(args.source, args.output, (args.width, args.height)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
