"""Key art's frames: kept at the video's own size, and blurred ones told apart."""

import subprocess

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


def test_a_frame_is_kept_at_full_size(tmp_path, monkeypatch):
    monkeypatch.setattr(cv2.FaceDetectorYN, "create", lambda *a: None)
    monkeypatch.setattr(k, "faces_in", lambda image, det: [k_box(72, 128, 360, 320)])
    cv2.imwrite(str(tmp_path / "s.png"), picture())
    still = (tmp_path / "s.png").rename(tmp_path / "source0")  # downloads have no extension
    video = tmp_path / "v.mp4"
    args = [
        FFMPEG,
        "-v",
        "error",
        "-f",
        "image2",
        "-loop",
        "1",
        "-i",
        str(still),
        "-t",
        "1",
        "-pix_fmt",
        "yuv420p",
        str(video),
    ]
    subprocess.run(args, check=True)
    for src, at in ((still, None), (video, 0.5)):
        dst, found = k.keep_frame(src, at, tmp_path / "out.jpg")
        assert cv2.imread(str(dst)).shape == (1280, 720, 3)
        assert (found["width"], found["height"], found["blurry"]) == (720, 1280, False)
        small = cv2.imread(str(k.shrink(dst, tmp_path / "small.jpg")))
        assert small.shape == (896, 504, 3)
        assert found["faces"] == [{"x": 0.1, "y": 0.1, "w": 0.5, "h": 0.25}]


def k_box(x, y, w, h):
    from beat_sheet_worker.placement import Box

    return Box(x, y, w, h)
