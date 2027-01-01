#!/usr/bin/env python3
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any, Dict

from PIL import Image


def deterministic_upscale(source: Path, output: Path, minimum_dimension: int = 1024) -> Dict[str, Any]:
    source = Path(source).expanduser().resolve()
    output = Path(output).expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    if source == output:
        raise ValueError("output must not overwrite the source Master")
    with Image.open(source) as image:
        image.load()
        scale = max(1.0, minimum_dimension / min(image.size))
        size = (round(image.width * scale), round(image.height * scale))
        resized = image.convert("RGB").resize(size, Image.Resampling.LANCZOS)
        output.parent.mkdir(parents=True, exist_ok=True)
        resized.save(output, format="PNG")
    provenance = output.with_suffix(output.suffix + ".json")
    report = {"sourcePath": str(source), "outputPath": str(output), "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
              "size": list(size), "method": "Pillow LANCZOS", "identityAnchor": False,
              "provenancePath": str(provenance)}
    provenance.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Create a deterministic working copy; never an identity Anchor")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--minimum-dimension", type=int, default=1024)
    args = parser.parse_args()
    print(json.dumps(deterministic_upscale(args.source, args.output, args.minimum_dimension), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
