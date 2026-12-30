"""Puts the logo on a still (Pillow) or an episode (ffmpeg). The box comes from placement.py."""

import shutil
import subprocess  # noqa: S404 (fixed ffmpeg arguments; no shell, no user text)
from pathlib import Path

from beat_sheet_worker.placement import Box

FFMPEG = shutil.which("ffmpeg") or "/usr/bin/ffmpeg"
FFPROBE = shutil.which("ffprobe") or "/usr/bin/ffprobe"
MAX_BYTES = 50 * 1024 * 1024  # the vault's limit per file


def logo_size(logo: Path) -> tuple[int, int]:
    from PIL import Image

    with Image.open(logo) as img:
        return img.size


def stamp_still(src: Path, logo: Path, box: Box, opacity_pct: int, dst: Path) -> Path:
    """Writes the watermarked still to dst, as JPEG or PNG to match dst's ending."""
    from PIL import Image, ImageOps

    with Image.open(src) as opened:
        base = ImageOps.exif_transpose(opened).convert("RGBA")
    with Image.open(logo) as opened:
        mark = opened.convert("RGBA").resize(
            (max(1, round(box.w)), max(1, round(box.h))), Image.Resampling.LANCZOS
        )
    alpha = mark.getchannel("A").point(lambda a: round(a * opacity_pct / 100))
    mark.putalpha(alpha)
    base.alpha_composite(mark, (round(box.x), round(box.y)))
    if dst.suffix.lower() == ".png":
        base.save(dst, "PNG", optimize=True)
    else:
        base.convert("RGB").save(dst, "JPEG", quality=92, subsampling=0)
    return dst


def video_size(src: Path) -> tuple[int, int]:
    """The episode's displayed width and height (turned the right way up)."""
    out = subprocess.run(  # noqa: S603
        [
            FFPROBE,
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height:stream_side_data=rotation:stream_tags=rotate",
            "-of",
            "default=nw=1",
            str(src),
        ],
        capture_output=True,
        text=True,
        timeout=60,
        check=True,
    )
    values = dict(line.split("=", 1) for line in out.stdout.split() if "=" in line)
    w, h = int(values["width"]), int(values["height"])
    rotation = abs(int(float(values.get("rotation") or values.get("rotate") or 0))) % 180
    return (h, w) if rotation == 90 else (w, h)


def stamp_args(src: Path, logo: Path, box: Box, opacity_pct: int, dst: Path, crf: int) -> list[str]:
    a = opacity_pct / 100
    graph = (
        f"[1:v]scale={round(box.w)}:{round(box.h)}:flags=lanczos,format=rgba,"
        f"colorchannelmixer=aa={a:.2f}[wm];[0:v][wm]overlay={round(box.x)}:{round(box.y)}:format=auto,"
        "format=yuv420p[out]"
    )
    return [
        FFMPEG, "-nostdin", "-v", "error", "-y", "-i", str(src), "-i", str(logo),
        "-filter_complex", graph, "-map", "[out]", "-map", "0:a?",
        "-c:v", "libx264", "-preset", "medium", "-crf", str(crf),
        "-c:a", "copy", "-movflags", "+faststart", str(dst),
    ]  # fmt: skip


def stamp_video(src: Path, logo: Path, box: Box, opacity_pct: int, dst: Path) -> Path:
    """Writes the watermarked episode to dst (MP4). Sound is copied untouched.

    Starts at high quality; if the result is over the vault's limit, tries once more smaller.
    """
    for crf in (19, 25):
        args = stamp_args(src, logo, box, opacity_pct, dst, crf)
        run = subprocess.run(args, capture_output=True, timeout=1500, check=False)  # noqa: S603
        if run.returncode != 0 or not dst.exists():
            raise RuntimeError("ffmpeg couldn't watermark the episode")
        if dst.stat().st_size <= MAX_BYTES:
            return dst
    raise RuntimeError("the watermarked episode came out over 50 MB")
