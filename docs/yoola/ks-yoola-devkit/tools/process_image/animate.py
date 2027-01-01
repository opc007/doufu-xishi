#!/usr/bin/env python3
from __future__ import annotations

import argparse
import math
import os
import tempfile
from pathlib import Path
from typing import Any, Dict, Tuple

from PIL import Image, ImageDraw, ImageOps


def animate_webp(source: Path, output: Path, *, size: Tuple[int, int] = (720, 1280), frames: int = 24, duration_ms: int = 4000) -> Path:
    if frames < 2 or duration_ms <= 0:
        raise ValueError("animation requires at least two frames and positive duration")
    source = Path(source).expanduser().resolve()
    output = Path(output).expanduser().resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as raw:
        base = ImageOps.fit(raw.convert("RGB"), size, method=Image.Resampling.LANCZOS)
    rendered = []
    for index in range(frames):
        phase = 2 * math.pi * index / frames
        zoom = 1.0 + 0.025 * (0.5 - 0.5 * math.cos(phase))
        scaled = base.resize((round(size[0] * zoom), round(size[1] * zoom)), Image.Resampling.LANCZOS)
        left = (scaled.width - size[0]) // 2
        top = (scaled.height - size[1]) // 2
        frame = scaled.crop((left, top, left + size[0], top + size[1]))
        # A tiny moving highlight keeps flat-color inputs from being collapsed
        # into one frame by the WebP encoder.
        draw = ImageDraw.Draw(frame)
        x = round((size[0] - 2) * index / max(frames - 1, 1))
        draw.point((x, 0), fill=(254 - index % 2, 254, 254))
        rendered.append(frame)
    descriptor, temporary = tempfile.mkstemp(prefix=f".{output.name}.", suffix=".webp", dir=str(output.parent))
    os.close(descriptor)
    try:
        rendered[0].save(temporary, format="WEBP", save_all=True, append_images=rendered[1:], duration=round(duration_ms / frames), loop=0, quality=70, method=4)
        Path(temporary).replace(output)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise
    return output


def inspect_animation(path: Path) -> Dict[str, Any]:
    data = Path(path).read_bytes()
    encoded_durations = []
    offset = 12
    while offset + 8 <= len(data):
        fourcc = data[offset : offset + 4]
        length = int.from_bytes(data[offset + 4 : offset + 8], "little")
        payload = offset + 8
        if fourcc == b"ANMF" and payload + 15 <= len(data):
            encoded_durations.append(int.from_bytes(data[payload + 12 : payload + 15], "little"))
        offset = payload + length + (length % 2)
    with Image.open(path) as image:
        frames = image.n_frames
        return {"frames": frames, "durationMs": sum(encoded_durations), "loop": image.info.get("loop")}


def main() -> int:
    parser = argparse.ArgumentParser(description="Turn one image into a looping animated WebP")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--width", type=int, default=720)
    parser.add_argument("--height", type=int, default=1280)
    parser.add_argument("--frames", type=int, default=24)
    parser.add_argument("--duration-ms", type=int, default=4000)
    args = parser.parse_args()
    print(animate_webp(args.source, args.output, size=(args.width, args.height), frames=args.frames, duration_ms=args.duration_ms))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
