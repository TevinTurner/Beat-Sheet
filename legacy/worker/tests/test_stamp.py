import shutil
import subprocess
from pathlib import Path

import pytest
from PIL import Image

from beat_sheet_worker.placement import Box
from beat_sheet_worker.stamp import stamp_args, stamp_still, stamp_video, video_size

needs_ffmpeg = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not installed")


def make_logo(path: Path) -> Path:
    logo = Image.new("RGBA", (200, 80), (255, 255, 255, 0))
    logo.paste((255, 255, 255, 255), (20, 20, 180, 60))
    logo.save(path)
    return path


def test_stamps_only_inside_the_box(tmp_path):
    Image.new("RGB", (540, 960), (40, 30, 20)).save(tmp_path / "still.jpg", quality=95)
    box = Box(100, 500, 200, 80)
    out = stamp_still(tmp_path / "still.jpg", make_logo(tmp_path / "logo.png"), box, 50, tmp_path / "out.jpg")
    img = Image.open(out).convert("RGB")
    inside = img.getpixel((200, 540))
    outside = img.getpixel((50, 100))
    assert inside[0] > 120  # about halfway to white at 50%
    assert inside[0] < 200
    assert abs(outside[0] - 40) < 6
    assert img.size == (540, 960)


def test_png_stays_png(tmp_path):
    Image.new("RGB", (300, 300), (0, 0, 0)).save(tmp_path / "still.png")
    out = stamp_still(
        tmp_path / "still.png", make_logo(tmp_path / "logo.png"), Box(10, 10, 100, 40), 40, tmp_path / "o.png"
    )
    assert Image.open(out).format == "PNG"


def test_video_command_copies_sound_and_places_the_logo():
    args = stamp_args(Path("in.mp4"), Path("logo.png"), Box(10.4, 20.6, 300, 120), 38, Path("out.mp4"), 19)
    graph = args[args.index("-filter_complex") + 1]
    assert "overlay=10:21" in graph and "scale=300:120" in graph and "aa=0.38" in graph
    assert args[args.index("-c:a") + 1] == "copy"
    assert "0:a?" in args


@needs_ffmpeg
def test_watermarks_a_real_video(tmp_path):
    src = tmp_path / "in.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=0x281e14:s=360x640:d=1",
            "-pix_fmt",
            "yuv420p",
            str(src),
        ],
        check=True,
    )
    assert video_size(src) == (360, 640)
    out = stamp_video(src, make_logo(tmp_path / "logo.png"), Box(40, 300, 200, 80), 60, tmp_path / "out.mp4")
    frame = tmp_path / "f.png"
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(out), "-frames:v", "1", str(frame)], check=True)
    img = Image.open(frame).convert("RGB")
    assert img.getpixel((140, 340))[0] > 120
    assert img.getpixel((20, 20))[0] < 60
