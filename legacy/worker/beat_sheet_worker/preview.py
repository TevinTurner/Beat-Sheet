"""Makes an episode's preview copy with ffmpeg: small enough to play a cut on the beat sheet without
streaming the original. Kept free of Modal so it can be tested on its own.

The long side is PREVIEW_SIZE pixels (a vertical episode comes out 360 by 640), H.264 with a keyframe
every half second so jumping from shot to shot is quick, AAC sound, and the index at the front so
the browser can start playing before it has the whole file.
"""

import subprocess  # noqa: S404 (fixed ffmpeg arguments; no shell, no user text)
from pathlib import Path

from beat_sheet_worker.thumbs import FFMPEG, UUID

PREVIEW_SIZE = 640
KEYFRAME_SECONDS = 0.5
CRF = 30


def preview_path(storage_path: str, file_id: str) -> str:
    """Where the preview lives: in the owner's own folder, beside the thumbnails."""
    owner = storage_path.split("/", 1)[0]
    if not UUID.match(owner) or not UUID.match(file_id):
        raise ValueError("unexpected storage path or file id")
    return f"{owner}/previews/{file_id}.mp4"


def ffmpeg_args(src: Path, dst: Path) -> list[str]:
    s = PREVIEW_SIZE
    # Fit the long side to PREVIEW_SIZE and keep the shape; -2 keeps the other side even for H.264.
    scale = f"scale='if(gte(iw,ih),{s},-2)':'if(gte(iw,ih),-2,{s})':flags=bicubic"
    return [
        FFMPEG, "-nostdin", "-v", "error", "-y", "-i", str(src),
        "-map", "0:v:0", "-map", "0:a:0?",
        "-vf", f"{scale},fps=30",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", str(CRF), "-pix_fmt", "yuv420p",
        "-force_key_frames", f"expr:gte(t,n_forced*{KEYFRAME_SECONDS})",
        "-c:a", "aac", "-b:a", "96k", "-ac", "2",
        "-movflags", "+faststart",
        str(dst),
    ]  # fmt: skip


def make_preview(src: Path, dst: Path) -> Path:
    """Writes the preview to dst. Raises if ffmpeg fails or makes nothing."""
    out = subprocess.run(  # noqa: S603
        ffmpeg_args(src, dst), capture_output=True, text=True, timeout=1500, check=False
    )
    if out.returncode != 0 or not dst.exists() or dst.stat().st_size == 0:
        raise RuntimeError(f"ffmpeg couldn't make the preview: {out.stderr.strip()[:300]}")
    return dst
