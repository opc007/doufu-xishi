#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

try:
    from .probe import probe
except ImportError:
    from probe import probe


def _positive_number(value: Any, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        raise ValueError(f"{field} must be a positive number")
    return float(value)


def _nonnegative_number(value: Any, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
        raise ValueError(f"{field} must be a non-negative number")
    return float(value)


def _bounded_number(value: Any, field: str, minimum: float, maximum: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field} must be between {minimum} and {maximum}")
    number = float(value)
    if number < minimum or number > maximum:
        raise ValueError(f"{field} must be between {minimum} and {maximum}")
    return number


def _absolute_path(value: Any, field: str) -> Path:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} is required")
    path = Path(value).expanduser()
    if not path.is_absolute():
        raise ValueError(f"{field} must be an absolute path")
    return path.resolve()


def _fmt(value: float) -> str:
    return f"{value:.3f}".rstrip("0").rstrip(".")


def _paths_alias(first: Path, second: Path) -> bool:
    if first == second:
        return True
    if first.exists() and second.exists():
        return first.samefile(second)
    return False


@dataclass(frozen=True)
class Transition:
    name: str
    duration_sec: float


@dataclass(frozen=True)
class Clip:
    path: Path
    duration_sec: float
    trim_start_sec: float = 0.0
    trim_end_sec: Optional[float] = None
    transition: Optional[Transition] = None
    include_audio: bool = True
    native_audio_volume: float = 1.0
    native_audio_kind: str = "other"
    native_audio_duck_under_dialogue: bool = False

    @property
    def effective_duration_sec(self) -> float:
        end = self.duration_sec if self.trim_end_sec is None else self.trim_end_sec
        return end - self.trim_start_sec


@dataclass(frozen=True)
class AudioLayer:
    path: Path
    kind: str
    volume: float = 1.0
    start_sec: float = 0.0
    loop: bool = False
    duck_under_dialogue: bool = False


@dataclass(frozen=True)
class Subtitle:
    path: Path
    force_style: Optional[str] = None


@dataclass(frozen=True)
class Ducking:
    threshold: float = 0.03
    ratio: float = 8.0
    attack_ms: float = 20.0
    release_ms: float = 300.0


@dataclass(frozen=True)
class CompositionRequest:
    clips: Tuple[Clip, ...]
    audio_layers: Tuple[AudioLayer, ...] = ()
    subtitle: Optional[Subtitle] = None
    ducking: Ducking = Ducking()
    width: int = 720
    height: int = 1280
    fps: int = 30

    @classmethod
    def from_dict(cls, value: Dict[str, Any]) -> "CompositionRequest":
        if not isinstance(value, dict):
            raise ValueError("composition request must be an object")
        raw_clips = value.get("clips")
        if not isinstance(raw_clips, list) or len(raw_clips) < 2:
            raise ValueError("composition requires at least two reviewed clips")

        clips: List[Clip] = []
        for index, raw in enumerate(raw_clips):
            if not isinstance(raw, dict):
                raise ValueError(f"clips[{index}] must be an object")
            if raw.get("reviewed") is not True:
                raise ValueError(f"clips[{index}] must be caller-reviewed")
            duration = _positive_number(raw.get("durationSec"), f"clips[{index}].durationSec")
            trim_start = _nonnegative_number(raw.get("trimStartSec", 0), f"clips[{index}].trimStartSec")
            raw_trim_end = raw.get("trimEndSec")
            trim_end = None if raw_trim_end is None else _positive_number(raw_trim_end, f"clips[{index}].trimEndSec")
            effective_end = duration if trim_end is None else trim_end
            if effective_end > duration or trim_start >= effective_end:
                raise ValueError(f"clips[{index}] has an invalid trim range")

            transition = None
            raw_transition = raw.get("transition")
            if raw_transition is not None:
                if index == 0 or not isinstance(raw_transition, dict):
                    raise ValueError(f"clips[{index}].transition is invalid")
                name = raw_transition.get("name", "fade")
                if name not in {"fade", "dissolve"}:
                    raise ValueError(f"clips[{index}].transition.name must be fade or dissolve")
                transition_duration = _positive_number(
                    raw_transition.get("durationSec"),
                    f"clips[{index}].transition.durationSec",
                )
                previous_duration = clips[-1].effective_duration_sec
                if transition_duration >= min(previous_duration, effective_end - trim_start):
                    raise ValueError(f"clips[{index}].transition.durationSec is too long")
                transition = Transition(name=name, duration_sec=transition_duration)

            raw_native_audio = raw.get("nativeAudio")
            if raw_native_audio is not None and "includeAudio" in raw:
                raise ValueError(f"clips[{index}] cannot combine includeAudio and nativeAudio")
            if raw_native_audio is None:
                include_audio = raw.get("includeAudio", True)
                if not isinstance(include_audio, bool):
                    raise ValueError(f"clips[{index}].includeAudio must be boolean")
                native_audio_volume = 1.0
                native_audio_kind = "other"
                native_audio_duck = False
            else:
                if not isinstance(raw_native_audio, dict):
                    raise ValueError(f"clips[{index}].nativeAudio must be an object")
                include_audio = raw_native_audio.get("enabled", True)
                native_audio_kind = raw_native_audio.get("kind", "other")
                native_audio_duck = raw_native_audio.get("duckUnderDialogue", False)
                if not isinstance(include_audio, bool) or not isinstance(native_audio_duck, bool):
                    raise ValueError(f"clips[{index}].nativeAudio enabled and duckUnderDialogue must be boolean")
                if native_audio_kind not in {"dialogue", "bgm", "ambient", "foley", "other"}:
                    raise ValueError(f"clips[{index}].nativeAudio.kind is invalid")
                if native_audio_kind == "dialogue" and native_audio_duck:
                    raise ValueError(f"clips[{index}].nativeAudio dialogue cannot duck under dialogue")
                native_audio_volume = _nonnegative_number(
                    raw_native_audio.get("volume", 1),
                    f"clips[{index}].nativeAudio.volume",
                )
            clips.append(Clip(
                path=_absolute_path(raw.get("path"), f"clips[{index}].path"),
                duration_sec=duration,
                trim_start_sec=trim_start,
                trim_end_sec=trim_end,
                transition=transition,
                include_audio=include_audio,
                native_audio_volume=native_audio_volume,
                native_audio_kind=native_audio_kind,
                native_audio_duck_under_dialogue=native_audio_duck,
            ))

        layers: List[AudioLayer] = []
        raw_layers = value.get("audioLayers", [])
        if not isinstance(raw_layers, list):
            raise ValueError("audioLayers must be an array")
        for index, raw in enumerate(raw_layers):
            if not isinstance(raw, dict):
                raise ValueError(f"audioLayers[{index}] must be an object")
            kind = raw.get("kind", "other")
            if kind not in {"dialogue", "bgm", "ambient", "foley", "other"}:
                raise ValueError(f"audioLayers[{index}].kind is invalid")
            loop = raw.get("loop", False)
            duck = raw.get("duckUnderDialogue", False)
            if not isinstance(loop, bool) or not isinstance(duck, bool):
                raise ValueError(f"audioLayers[{index}] loop and duckUnderDialogue must be boolean")
            if kind == "dialogue" and duck:
                raise ValueError(f"audioLayers[{index}] dialogue cannot duck under dialogue")
            layers.append(AudioLayer(
                path=_absolute_path(raw.get("path"), f"audioLayers[{index}].path"),
                kind=kind,
                volume=_nonnegative_number(raw.get("volume", 1), f"audioLayers[{index}].volume"),
                start_sec=_nonnegative_number(raw.get("startSec", 0), f"audioLayers[{index}].startSec"),
                loop=loop,
                duck_under_dialogue=duck,
            ))

        subtitle = None
        raw_subtitle = value.get("subtitle")
        if raw_subtitle is not None:
            if not isinstance(raw_subtitle, dict):
                raise ValueError("subtitle must be an object")
            force_style = raw_subtitle.get("forceStyle")
            if force_style is not None and not isinstance(force_style, str):
                raise ValueError("subtitle.forceStyle must be a string")
            subtitle = Subtitle(
                path=_absolute_path(raw_subtitle.get("path"), "subtitle.path"),
                force_style=force_style,
            )

        raw_ducking = value.get("ducking", {})
        if not isinstance(raw_ducking, dict):
            raise ValueError("ducking must be an object")
        ducking = Ducking(
            threshold=_bounded_number(raw_ducking.get("threshold", 0.03), "ducking.threshold", 0.000976563, 1),
            ratio=_bounded_number(raw_ducking.get("ratio", 8), "ducking.ratio", 1, 20),
            attack_ms=_bounded_number(raw_ducking.get("attackMs", 20), "ducking.attackMs", 0.01, 2000),
            release_ms=_bounded_number(raw_ducking.get("releaseMs", 300), "ducking.releaseMs", 0.01, 9000),
        )

        has_dialogue = any(
            clip.include_audio and clip.native_audio_kind == "dialogue"
            for clip in clips
        ) or any(layer.kind == "dialogue" for layer in layers)
        has_ducked_track = any(
            clip.include_audio and clip.native_audio_duck_under_dialogue
            for clip in clips
        ) or any(layer.duck_under_dialogue for layer in layers)
        if has_ducked_track and not has_dialogue:
            raise ValueError("duckUnderDialogue requires a dialogue track")

        dimensions = {}
        for field, default in (("width", 720), ("height", 1280), ("fps", 30)):
            item = value.get(field, default)
            if isinstance(item, bool) or not isinstance(item, int) or item <= 0:
                raise ValueError(f"{field} must be a positive integer")
            dimensions[field] = item

        return cls(
            clips=tuple(clips),
            audio_layers=tuple(layers),
            subtitle=subtitle,
            ducking=ducking,
            **dimensions,
        )

    @property
    def duration_sec(self) -> float:
        duration = sum(clip.effective_duration_sec for clip in self.clips)
        duration -= sum(
            clip.transition.duration_sec
            for clip in self.clips
            if clip.transition is not None
        )
        return duration

    def source_paths(self) -> Tuple[Path, ...]:
        paths = [clip.path for clip in self.clips]
        paths.extend(layer.path for layer in self.audio_layers)
        if self.subtitle is not None:
            paths.append(self.subtitle.path)
        return tuple(paths)


def _subtitle_filter(subtitle: Subtitle) -> str:
    path = str(subtitle.path).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
    result = f"subtitles='{path}'"
    if subtitle.force_style:
        style = subtitle.force_style.replace("'", "\\'")
        result += f":force_style='{style}'"
    return result


def build_ffmpeg_command(
    request: CompositionRequest,
    output: Path,
    ffmpeg: str = "ffmpeg",
) -> List[str]:
    output = Path(output).expanduser()
    if not output.is_absolute():
        raise ValueError("output must be an absolute path")

    command: List[str] = [ffmpeg, "-v", "error"]
    for clip in request.clips:
        command.extend(["-i", str(clip.path)])
    for layer in request.audio_layers:
        if layer.loop:
            command.extend(["-stream_loop", "-1"])
        command.extend(["-i", str(layer.path)])

    filters: List[str] = []
    for index, clip in enumerate(request.clips):
        trim = f"trim=start={_fmt(clip.trim_start_sec)}:duration={_fmt(clip.effective_duration_sec)},"
        filters.append(
            f"[{index}:v]{trim}setpts=PTS-STARTPTS,"
            f"scale={request.width}:{request.height}:force_original_aspect_ratio=decrease,"
            f"pad={request.width}:{request.height}:(ow-iw)/2:(oh-ih)/2,"
            f"fps={request.fps},format=yuv420p,settb=AVTB[v{index}]"
        )

    video_label = "v0"
    timeline_starts = [0.0]
    accumulated = request.clips[0].effective_duration_sec
    for index in range(1, len(request.clips)):
        transition = request.clips[index].transition
        next_label = f"vx{index}"
        if transition is None:
            timeline_starts.append(accumulated)
            filters.append(f"[{video_label}][v{index}]concat=n=2:v=1:a=0[{next_label}]")
            accumulated += request.clips[index].effective_duration_sec
        else:
            offset = accumulated - transition.duration_sec
            filters.append(
                f"[{video_label}][v{index}]xfade=transition={transition.name}:"
                f"duration={_fmt(transition.duration_sec)}:offset={_fmt(offset)}[{next_label}]"
            )
            timeline_starts.append(offset)
            accumulated = offset + request.clips[index].effective_duration_sec
        video_label = next_label

    if request.subtitle is not None:
        filters.append(f"[{video_label}]{_subtitle_filter(request.subtitle)}[vout]")
        video_label = "vout"

    audio_tracks: List[Tuple[str, str, bool]] = []
    for index, clip in enumerate(request.clips):
        if not clip.include_audio:
            continue
        delay_ms = round(timeline_starts[index] * 1000)
        label = f"ca{index}"
        filters.append(
            f"[{index}:a]atrim=start={_fmt(clip.trim_start_sec)}:"
            f"duration={_fmt(clip.effective_duration_sec)},volume={_fmt(clip.native_audio_volume)},"
            "asetpts=PTS-STARTPTS,"
            f"adelay={delay_ms}|{delay_ms}[{label}]"
        )
        audio_tracks.append((label, clip.native_audio_kind, clip.native_audio_duck_under_dialogue))

    audio_input_offset = len(request.clips)
    for index, layer in enumerate(request.audio_layers):
        label = f"la{index}"
        delay_ms = round(layer.start_sec * 1000)
        chain = f"[{audio_input_offset + index}:a]volume={_fmt(layer.volume)}"
        if layer.loop:
            chain += ",aloop=loop=-1:size=2147483647"
        chain += f",asetpts=PTS-STARTPTS,adelay={delay_ms}|{delay_ms}[{label}]"
        filters.append(chain)
        audio_tracks.append((label, layer.kind, layer.duck_under_dialogue))

    dialogue_indices = [
        index for index, (_, kind, _) in enumerate(audio_tracks)
        if kind == "dialogue"
    ]
    duck_indices = [
        index for index, (_, _, duck) in enumerate(audio_tracks)
        if duck
    ]
    if dialogue_indices and duck_indices:
        dialogue_inputs = "".join(f"[{audio_tracks[index][0]}]" for index in dialogue_indices)
        if len(dialogue_indices) == 1:
            dialogue_bus = audio_tracks[dialogue_indices[0]][0]
        else:
            dialogue_bus = "dialoguebus"
            filters.append(
                f"{dialogue_inputs}amix=inputs={len(dialogue_indices)}:"
                f"duration=longest:dropout_transition=0[{dialogue_bus}]"
            )
        split_labels = ["dialoguemix"] + [f"dialogueside{index}" for index in range(len(duck_indices))]
        filters.append(
            f"[{dialogue_bus}]asplit={len(split_labels)}"
            + "".join(f"[{label}]" for label in split_labels)
        )
        mix_layer_labels = ["dialoguemix"]
        for side_index, track_index in enumerate(duck_indices):
            ducked_label = f"ducked{track_index}"
            ducking = request.ducking
            filters.append(
                f"[{audio_tracks[track_index][0]}][dialogueside{side_index}]"
                f"sidechaincompress=threshold={_fmt(ducking.threshold)}:ratio={_fmt(ducking.ratio)}:"
                f"attack={_fmt(ducking.attack_ms)}:release={_fmt(ducking.release_ms)}"
                f"[{ducked_label}]"
            )
            mix_layer_labels.append(ducked_label)
        excluded = set(dialogue_indices + duck_indices)
        mix_layer_labels.extend(
            label for index, (label, _, _) in enumerate(audio_tracks)
            if index not in excluded
        )
    else:
        mix_layer_labels = [label for label, _, _ in audio_tracks]

    audio_labels = mix_layer_labels

    audio_label = None
    if audio_labels:
        audio_label = "aout"
        joined_inputs = "".join(f"[{label}]" for label in audio_labels)
        filters.append(
            f"{joined_inputs}amix=inputs={len(audio_labels)}:duration=longest:"
            f"dropout_transition=0,atrim=duration={_fmt(request.duration_sec)}[{audio_label}]"
        )

    command.extend(["-filter_complex", ";".join(filters), "-map", f"[{video_label}]"])
    if audio_label is not None:
        command.extend(["-map", f"[{audio_label}]", "-c:a", "aac", "-b:a", "192k"])
    command.extend([
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-r", str(request.fps),
        "-t", _fmt(request.duration_sec),
        "-movflags", "+faststart",
        "-y", str(output),
    ])
    return command


def _run_ffmpeg(command: List[str]) -> None:
    subprocess.run(command, check=True)


def _ffmpeg_has_filter(executable: str, name: str) -> bool:
    result = subprocess.run(
        [executable, "-hide_banner", "-filters"],
        check=True,
        capture_output=True,
        text=True,
    )
    return f" {name} " in result.stdout


def _validate_composed_media(
    request: CompositionRequest,
    report: Dict[str, Any],
) -> None:
    tolerance = max(0.15, 2 / request.fps)
    if abs(report["durationSec"] - request.duration_sec) > tolerance:
        raise ValueError(
            "composed duration does not match request: "
            f"expected {request.duration_sec:.3f}s, got {report['durationSec']:.3f}s"
        )
    if report["width"] != request.width or report["height"] != request.height:
        raise ValueError(
            "composed dimensions do not match request: "
            f"expected {request.width}x{request.height}, "
            f"got {report['width']}x{report['height']}"
        )
    expects_audio = any(clip.include_audio for clip in request.clips) or bool(request.audio_layers)
    if report["hasAudio"] is not expects_audio:
        raise ValueError(
            f"composed audio presence does not match request: expected {expects_audio}"
        )


def compose(request_path: Path, output: Path) -> Dict[str, Any]:
    executable = shutil.which("ffmpeg")
    if not executable:
        raise RuntimeError("ffmpeg is required")
    request_path = Path(request_path).expanduser().resolve()
    if not request_path.is_file():
        raise FileNotFoundError(request_path)
    raw = json.loads(request_path.read_text(encoding="utf-8"))
    request = CompositionRequest.from_dict(raw)
    for source in request.source_paths():
        if not source.is_file():
            raise FileNotFoundError(source)
    if request.subtitle is not None and not _ffmpeg_has_filter(executable, "subtitles"):
        raise RuntimeError(
            "ffmpeg with a libass-enabled subtitles filter is required for SRT burn-in"
        )
    for index, clip in enumerate(request.clips):
        clip_probe = probe(clip.path)
        if clip.include_audio and not clip_probe["hasAudio"]:
            raise ValueError(f"clips[{index}] requested native audio but has no audio stream")

    output = Path(output).expanduser()
    if not output.is_absolute():
        raise ValueError("output must be an absolute path")
    output = output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_name(output.stem + ".partial" + output.suffix)
    protected_inputs = request.source_paths() + (request_path,)
    for source in protected_inputs:
        if _paths_alias(output, source) or _paths_alias(temporary, source):
            raise ValueError(f"output must not alias an input: {source}")
    try:
        _run_ffmpeg(build_ffmpeg_command(request, temporary, executable))
        report = probe(temporary)
        _validate_composed_media(request, report)
        temporary.replace(output)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise
    report["sourcePath"] = str(output)
    return {
        "outputPath": str(output),
        "durationSec": request.duration_sec,
        "probe": report,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Compose reviewed video clips with audio and subtitles")
    parser.add_argument("request", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(compose(args.request, args.output), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
