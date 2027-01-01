"""The face finder looks at each picture as it is and mirrored; these check how the two are combined."""

import numpy as np

from beat_sheet_worker import faces


class FakeDetector:
    """Answers like YuNet: rows of x, y, w, h, ten landmark numbers, score."""

    def __init__(self, plain, mirrored):
        self.answers = [plain, mirrored]

    def setInputSize(self, size):  # noqa: N802 (OpenCV's name)
        self.size = size

    def detect(self, image):
        rows = self.answers.pop(0)
        return 1, np.array([[*r[:4], *[0] * 10, r[4]] for r in rows], dtype=np.float32) if rows else None


def test_a_face_seen_both_ways_counts_once():
    image = np.zeros((400, 600, 3), np.uint8)
    # A face at x=100 in the picture is at x=600-100-80=420 in the mirrored copy.
    found = faces.faces_in(image, FakeDetector([(100, 50, 80, 100, 0.9)], [(420, 52, 80, 100, 0.8)]))
    assert len(found) == 1 and found[0].x == 100


def test_a_face_only_the_mirrored_copy_finds_is_kept_in_place():
    image = np.zeros((400, 600, 3), np.uint8)
    found = faces.faces_in(image, FakeDetector([(100, 50, 80, 100, 0.9)], [(300, 60, 90, 100, 0.6)]))
    assert sorted(round(f.x) for f in found) == [100, 210]


def test_boxes_come_back_in_the_pictures_own_pixels():
    image = np.zeros((1280, 1280, 3), np.uint8)  # shrunk to 640 before looking
    found = faces.faces_in(image, FakeDetector([(100, 50, 80, 100, 0.9)], []))
    assert (found[0].x, found[0].w) == (200, 160)
