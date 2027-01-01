#!/usr/bin/env python3
from __future__ import annotations

import argparse
import io
import json
import wave
from pathlib import Path
from typing import Any, Dict


def inspect_wav_bytes(value: bytes) -> Dict[str, Any]:
    try:
        with wave.open(io.BytesIO(value), "rb") as audio:
            frames = audio.getnframes()
            sample_rate = audio.getframerate()
            return {
                "format": "wav",
                "channels": audio.getnchannels(),
                "sampleWidthBytes": audio.getsampwidth(),
                "sampleRate": sample_rate,
                "frameCount": frames,
                "durationSec": round(frames / sample_rate, 6) if sample_rate else 0,
                "compression": audio.getcomptype(),
            }
    except (wave.Error, EOFError) as exc:
        raise ValueError(f"invalid WAV: {exc}") from exc


def inspect_wav(path: Path) -> Dict[str, Any]:
    source = Path(path).expanduser().resolve()
    result = inspect_wav_bytes(source.read_bytes())
    result["path"] = str(source)
    result["sizeBytes"] = source.stat().st_size
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect WAV technical metadata")
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    print(json.dumps(inspect_wav(args.source), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
