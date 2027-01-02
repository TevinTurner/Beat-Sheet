"""Key art's frames: kept at the video's own size, and blurred ones told apart."""

import subprocess
from pathlib import Path

import numpy as np
import pytest

from beat_sheet_worker import key_art as k
from beat_sheet_worker.stamp import FFMPEG

cv2 = pytest.importorskip("cv2")
A = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa"


def picture(w=720, h=1280):
    rng = np.random.default_rng(1)
    return cv2.resize(
        rng.integers(0, 255, (h // 8, w // 8, 3), np.uint8), (w, h), interpolation=cv2.INTER_NEAREST
    )


def test_the_path_only_takes_real_ids():
    assert k.frame_path(A, A, 1.25) == f"{A}/keyart/{A}/1250.jpg"
    with pytest.raises(ValueError):
        k.frame_path("../x", A, 1)


def test_sharpness_drops_when_a_picture_is_blurred():
    sharp = picture()
    assert k.sharpness(sharp) > k.TOO_SOFT
    assert k.sharpness(cv2.GaussianBlur(sharp, (0, 0), 30)) < k.TOO_SOFT


@pytest.fixture
def still(tmp_path, monkeypatch):
    monkeypatch.setattr(cv2.FaceDetectorYN, "create", lambda *a: None)
    monkeypatch.setattr(k, "faces_in", lambda image, det: [k_box(72, 128, 360, 320)])
    cv2.imwrite(str(tmp_path / "s.png"), picture())
    return (tmp_path / "s.png").rename(tmp_path / "source0")  # downloads have no extension


def check(src, at, folder):
    dst, found = k.keep_frame(src, at, folder / "out.jpg")
    assert cv2.imread(str(dst)).shape == (1280, 720, 3)
    assert (found["width"], found["height"], found["blurry"]) == (720, 1280, False)
    assert found["faces"] == [{"x": 0.1, "y": 0.1, "w": 0.5, "h": 0.25}]
    assert cv2.imread(str(k.shrink(dst, folder / "small.jpg"))).shape == (896, 504, 3)


def test_a_still_is_kept_at_full_size_and_sent_small(still, tmp_path):
    check(still, None, tmp_path)


@pytest.mark.skipif(not Path(FFMPEG).exists(), reason="ffmpeg not installed")
def test_a_video_frame_is_kept_at_full_size_and_sent_small(still, tmp_path):
    video = tmp_path / "v.mp4"
    looped = ["-f", "image2", "-loop", "1", "-i", str(still), "-t", "1", "-pix_fmt", "yuv420p"]
    subprocess.run([FFMPEG, "-v", "error", *looped, str(video)], check=True)
    check(video, 0.5, tmp_path)


def k_box(x, y, w, h):
    from beat_sheet_worker.placement import Box

    return Box(x, y, w, h)
