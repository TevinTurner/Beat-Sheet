"""Runs only where the YuNet model is present (the worker's image, or YUNET_MODEL=/path/to/model).

The model is downloaded when the worker's image is built, checked against MODEL_SHA256, and
never kept in the repo.
"""

import hashlib
import os
from pathlib import Path

import pytest

from beat_sheet_worker.faces import MODEL, MODEL_SHA256, still_faces

model = Path(os.environ.get("YUNET_MODEL", MODEL))
pytestmark = pytest.mark.skipif(not model.exists(), reason="YuNet model not present")


def test_model_is_the_one_we_checked():
    assert hashlib.sha256(model.read_bytes()).hexdigest() == MODEL_SHA256


def test_no_faces_in_a_plain_frame(tmp_path):
    from PIL import Image

    Image.new("RGB", (540, 960), (40, 30, 20)).save(tmp_path / "plain.jpg")
    w, h, found = still_faces(tmp_path / "plain.jpg", model)
    assert (w, h, found) == (540, 960, [])


def test_finds_a_face(tmp_path):
    skimage = pytest.importorskip("skimage")  # its sample photo is public domain (NASA)
    from PIL import Image

    Image.fromarray(skimage.data.astronaut()).save(tmp_path / "face.jpg")
    _, _, found = still_faces(tmp_path / "face.jpg", model)
    assert len(found) == 1
    face, weight = found[0]
    assert 150 < face.x < 210 and 40 < face.y < 90 and weight == 1.0
