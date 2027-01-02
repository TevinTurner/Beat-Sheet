"""Key art's frames: one picture at full quality, with how sharp it is and where its faces are."""

import subprocess  # noqa: S404 (fixed ffmpeg arguments; no shell, no user text)
from pathlib import Path

from beat_sheet_worker.faces import MODEL, faces_in
from beat_sheet_worker.stamp import FFMPEG
from beat_sheet_worker.thumbs import UUID

MEASURE_WIDTH = 512  # sharpness depends on size, so every picture is measured at this width
TOO_SOFT = 12.0  # below this the whole picture is out of focus or smeared; Claude judges the rest
MAX_SIDE = 3840
LOOK_SIDE = 896  # what Claude is sent: plenty to judge a frame by


def frame_path(owner_id: str, file_id: str, at: float) -> str:
    """Where an episode's frame is kept. The web app works out the same path (key-art-data.ts)."""
    if not UUID.match(owner_id) or not UUID.match(file_id):
        raise ValueError("unexpected id")
    return f"{owner_id}/keyart/{file_id}/{round(at * 1000)}.jpg"


def sharpness(image) -> float:
    """How much fine detail a BGR picture has: near zero when it's blurred."""
    import cv2

    h, w = image.shape[:2]
    grey = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    size = (MEASURE_WIDTH, max(1, round(h * MEASURE_WIDTH / w)))
    return float(cv2.Laplacian(cv2.resize(grey, size, interpolation=cv2.INTER_AREA), cv2.CV_64F).var())


def keep_frame(src: Path, at: float | None, dst: Path, model: Path = MODEL) -> tuple[Path, dict]:
    """The frame at `at` seconds, or a whole still when `at` is None, as a high-quality JPEG."""
    import cv2

    if at is None:
        image = cv2.imread(str(src), cv2.IMREAD_COLOR)
        if image is not None:
            cv2.imwrite(str(dst), image, [cv2.IMWRITE_JPEG_QUALITY, 90])
    else:
        fit = f"scale='min(iw,{MAX_SIDE})':'min(ih,{MAX_SIDE})':force_original_aspect_ratio=decrease"
        subprocess.run(  # noqa: S603
            [
                FFMPEG, "-nostdin", "-v", "error", "-ss", f"{at:.3f}", "-i", str(src),
                "-frames:v", "1", "-vf", fit, "-q:v", "2", "-y", str(dst),
            ],
            check=True,
            capture_output=True,
            timeout=60,
        )  # fmt: skip
        image = cv2.imread(str(dst), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("couldn't read the picture")
    h, w = image.shape[:2]
    sharp = sharpness(image)
    detector = cv2.FaceDetectorYN.create(str(model), "", (320, 320), 0.55, 0.3, 50)
    faces = [
        {"x": round(f.x / w, 4), "y": round(f.y / h, 4), "w": round(f.w / w, 4), "h": round(f.h / h, 4)}
        for f in faces_in(image, detector)
    ]
    return dst, {
        "width": w,
        "height": h,
        "sharpness": round(sharp, 1),
        "blurry": sharp < TOO_SOFT,
        "faces": faces[:20],
    }


def shrink(src: Path, dst: Path) -> Path:
    """A copy of a picture small enough to send to Claude. Not ffmpeg: it can't seek in a single JPEG."""
    import cv2

    image = cv2.imread(str(src), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("couldn't read the picture")
    h, w = image.shape[:2]
    k = min(1, LOOK_SIDE / max(w, h))
    small = cv2.resize(image, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(dst), small, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return dst
