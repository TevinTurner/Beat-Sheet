import subprocess
from pathlib import Path

import pytest

from beat_sheet_worker.thumbs import THUMB_WIDTH, ffmpeg_args, make_thumbnail, thumb_path

OWNER = "11111111-1111-4111-8111-111111111111"
FILE = "22222222-2222-4222-8222-222222222222"


def test_thumb_path_stays_in_the_owners_folder():
    assert thumb_path(f"{OWNER}/abc/still.jpg", FILE) == f"{OWNER}/thumbs/{FILE}.jpg"


@pytest.mark.parametrize("storage, file_id", [("../x/y.jpg", FILE), (f"{OWNER}/a.jpg", "../../etc")])
def test_thumb_path_refuses_odd_input(storage, file_id):
    with pytest.raises(ValueError):
        thumb_path(storage, file_id)


def test_no_thumbnail_for_scripts_or_songs():
    for kind in ("script", "song"):
        with pytest.raises(ValueError):
            ffmpeg_args(kind, Path("a"), Path("b"))


def test_video_starts_ten_percent_in_and_skips_black_frames():
    args = ffmpeg_args("episode", Path("in.mp4"), Path("out.jpg"), seconds=120)
    assert args[args.index("-ss") + 1] == "12.0"
    assert args[args.index("-vf") + 1].startswith("thumbnail=")


def _have_ffmpeg() -> bool:
    try:
        return subprocess.run(["ffmpeg", "-version"], capture_output=True, check=False).returncode == 0
    except FileNotFoundError:
        return False


def _size(path: Path) -> tuple[int, int]:
    out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "csv=p=0",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    w, h = out.stdout.strip().split(",")
    return int(w), int(h)


@pytest.mark.skipif(not _have_ffmpeg(), reason="ffmpeg not installed")
def test_makes_real_thumbnails(tmp_path):
    still = tmp_path / "still.png"
    video = tmp_path / "clip.mp4"
    # A 1080x1920 still, and a 4-second 9:16 clip that opens on black.
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=1080x1920",
            "-frames:v",
            "1",
            str(still),
        ],
        check=True,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=black:s=720x1280:d=1",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=720x1280:d=3",
            "-filter_complex",
            "[0][1]concat=n=2:v=1",
            "-pix_fmt",
            "yuv420p",
            str(video),
        ],
        check=True,
    )
    for kind, src in (("still", still), ("episode", video)):
        out = make_thumbnail(kind, src, tmp_path / f"{kind}.jpg")
        w, h = _size(out)
        assert w == THUMB_WIDTH and abs(h - THUMB_WIDTH * 16 / 9) <= 2
        assert out.stat().st_size < 120_000
