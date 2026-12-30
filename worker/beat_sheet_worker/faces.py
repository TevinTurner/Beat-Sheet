"""Finds faces with YuNet (OpenCV's small face detector), so the watermark never covers one.

Stills: one pass over the picture. Episodes: about one frame a second (at most MAX_SAMPLES),
and each face found counts for 1 / frames sampled, so a face that is on screen all episode weighs
1 and one that flashes past weighs little.
"""

import shutil
import subprocess  # noqa: S404 (fixed ffmpeg arguments; no shell, no user text)
import tempfile
from pathlib import Path

from beat_sheet_worker.placement import Box

MODEL = Path("/models/face_detection_yunet_2023mar.onnx")
MODEL_URL = (
    "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/"
    "face_detection_yunet/face_detection_yunet_2023mar.onnx"
)
MODEL_SHA256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"
SCORE = 0.7  # how sure YuNet must be that it's a face
DETECT_WIDTH = 640  # frames are shrunk to this width before looking, then boxes scaled back
MAX_SAMPLES = 60
FFMPEG = shutil.which("ffmpeg") or "/usr/bin/ffmpeg"


def _detector(model: Path):
    import cv2

    return cv2.FaceDetectorYN.create(str(model), "", (320, 320), SCORE, 0.3, 50)


def faces_in(image, detector) -> list[Box]:
    """Face boxes in a BGR picture (numpy array), in that picture's pixels."""
    import cv2

    h, w = image.shape[:2]
    scale = min(1.0, DETECT_WIDTH / w)
    small = cv2.resize(image, (round(w * scale), round(h * scale))) if scale < 1 else image
    detector.setInputSize((small.shape[1], small.shape[0]))
    _, found = detector.detect(small)
    if found is None:
        return []
    return [
        Box(float(x) / scale, float(y) / scale, float(bw) / scale, float(bh) / scale)
        for x, y, bw, bh in found[:, :4]
    ]


def still_faces(src: Path, model: Path = MODEL) -> tuple[int, int, list[tuple[Box, float]]]:
    """The still's width, height and faces (each with weight 1)."""
    import cv2

    image = cv2.imread(str(src), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("couldn't read the picture")
    h, w = image.shape[:2]
    return w, h, [(face, 1.0) for face in faces_in(image, _detector(model))]


def sample_frames(src: Path, out_dir: Path, seconds: float | None) -> list[Path]:
    """About one frame a second, at most MAX_SAMPLES, spread across the whole video."""
    rate = 1.0 if not seconds or seconds <= MAX_SAMPLES else MAX_SAMPLES / seconds
    subprocess.run(  # noqa: S603
        [
            FFMPEG,
            "-nostdin",
            "-v",
            "error",
            "-i",
            str(src),
            "-vf",
            f"fps={rate:.4f}",
            "-frames:v",
            str(MAX_SAMPLES),
            "-q:v",
            "3",
            str(out_dir / "f%03d.jpg"),
        ],
        capture_output=True,
        timeout=600,
        check=True,
    )
    return sorted(out_dir.glob("f*.jpg"))


def video_faces(src: Path, seconds: float | None, model: Path = MODEL) -> list[tuple[Box, float]]:
    """Faces across the video, each weighted by its share of the sampled frames."""
    import cv2

    detector = _detector(model)
    with tempfile.TemporaryDirectory() as tmp:
        frames = sample_frames(src, Path(tmp), seconds)
        if not frames:
            return []
        weight = 1 / len(frames)
        found: list[tuple[Box, float]] = []
        for frame in frames:
            image = cv2.imread(str(frame), cv2.IMREAD_COLOR)
            if image is not None:
                found += [(face, weight) for face in faces_in(image, detector)]
        return found
