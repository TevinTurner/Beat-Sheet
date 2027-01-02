"""Makes a file's thumbnail with ffmpeg. Kept free of Modal so it can be tested on its own.

Stills and logos are shrunk; for video, ffmpeg looks about 10% in and picks the most typical
frame of the next few seconds, which skips black frames and title cards.
"""

import re
import shutil
import subprocess  # noqa: S404 (fixed ffmpeg arguments; no shell, no user text)
from pathlib import Path

# Kinds that get a picture. Scripts and songs keep their marked tiles in the app.
THUMB_KINDS = frozenset({"still", "episode", "logo", "inspo"})
THUMB_WIDTH = 480
VIDEO_POINT = 0.10
FFMPEG = shutil.which("ffmpeg") or "/usr/bin/ffmpeg"
FFPROBE = shutil.which("ffprobe") or "/usr/bin/ffprobe"
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def thumb_path(storage_path: str, file_id: str) -> str:
    """Where the thumbnail lives: in the owner's own folder, so the same private rules cover it."""
    owner = storage_path.split("/", 1)[0]
    if not UUID.match(owner) or not UUID.match(file_id):
        raise ValueError("unexpected storage path or file id")
    return f"{owner}/thumbs/{file_id}.jpg"


def video_seconds(src: Path) -> float | None:
    """The video's length in seconds, or None if ffprobe can't tell."""
    out = subprocess.run(  # noqa: S603
        [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(src)],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    try:
        seconds = float(out.stdout.strip())
    except ValueError:
        return None
    return seconds if seconds > 0 else None


def ffmpeg_args(kind: str, src: Path, dst: Path, seconds: float | None = None) -> list[str]:
    """The ffmpeg command for one thumbnail: a JPEG THUMB_WIDTH pixels wide, height to match."""
    if kind not in THUMB_KINDS:
        raise ValueError(f"no thumbnail for {kind}")
    scale = f"scale={THUMB_WIDTH}:-2:flags=lanczos"
    args = [FFMPEG, "-nostdin", "-v", "error", "-y"]
    if kind == "episode":
        start = round((seconds or 0) * VIDEO_POINT, 2)
        args += ["-ss", str(start), "-i", str(src), "-vf", f"thumbnail=90,{scale}"]
    else:
        args += ["-i", str(src), "-vf", scale]
    return [*args, "-frames:v", "1", "-q:v", "4", str(dst)]


def make_thumbnail(kind: str, src: Path, dst: Path) -> Path:
    """Writes the thumbnail to dst. Raises if ffmpeg fails or makes nothing."""
    seconds = video_seconds(src) if kind == "episode" else None
    run = subprocess.run(ffmpeg_args(kind, src, dst, seconds), capture_output=True, timeout=180, check=False)  # noqa: S603
    if run.returncode != 0 or not dst.exists() or dst.stat().st_size == 0:
        raise RuntimeError("ffmpeg couldn't make a thumbnail")
    return dst
