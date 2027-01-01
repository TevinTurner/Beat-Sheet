import json
import subprocess
from pathlib import Path

import pytest

from beat_sheet_worker.preview import PREVIEW_SIZE, make_preview, preview_path

OWNER = "11111111-1111-4111-8111-111111111111"
FILE = "22222222-2222-4222-8222-222222222222"


def _have_ffmpeg() -> bool:
    try:
        return subprocess.run(["ffmpeg", "-version"], capture_output=True, check=False).returncode == 0
    except FileNotFoundError:
        return False


def test_the_preview_lives_beside_the_thumbnails():
    assert preview_path(f"{OWNER}/{FILE}/episode.mp4", FILE) == f"{OWNER}/previews/{FILE}.mp4"
    with pytest.raises(ValueError):
        preview_path("../etc/episode.mp4", FILE)


def _probe(path: Path, entries: str, stream: str = "v:0") -> list[str]:
    out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            stream,
            "-show_entries",
            entries,
            "-of",
            "csv=p=0",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return [x for x in out.stdout.strip().splitlines() if x]


@pytest.mark.skipif(not _have_ffmpeg(), reason="ffmpeg not installed")
@pytest.mark.parametrize(("w", "h", "want"), [(1080, 1920, (360, 640)), (1920, 1080, (640, 360))])
def test_a_preview_fits_the_long_side_keeps_sound_and_has_frequent_keyframes(tmp_path, w, h, want):
    src = tmp_path / "in.mp4"
    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-y",
            "-f", "lavfi", "-i", f"testsrc2=size={w}x{h}:rate=24:duration=3",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
            "-c:v", "libx264", "-g", "240", "-c:a", "aac", "-shortest", str(src),
        ],
        check=True,
    )  # fmt: skip
    out = make_preview(src, tmp_path / "out.mp4")
    size = _probe(out, "stream=width,height")[0].split(",")
    assert (int(size[0]), int(size[1])) == want and max(want) == PREVIEW_SIZE
    assert _probe(out, "stream=codec_name", "a:0") == ["aac"]
    frames = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "frame=key_frame",
            "-of",
            "json",
            str(out),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    key_times = [f for f in json.loads(frames.stdout)["frames"] if f.get("key_frame") == 1]
    assert len(key_times) >= 6  # one every half second over 3 s
    assert out.stat().st_size < src.stat().st_size


@pytest.mark.skipif(not _have_ffmpeg(), reason="ffmpeg not installed")
def test_a_video_without_sound_still_makes_a_preview(tmp_path):
    src = tmp_path / "in.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=720x1280:rate=24:duration=1",
            str(src),
        ],
        check=True,
    )
    assert make_preview(src, tmp_path / "out.mp4").exists()
