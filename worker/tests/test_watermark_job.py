from pathlib import Path

import pytest
from PIL import Image

from beat_sheet_worker import watermark
from beat_sheet_worker.placement import Box

OWNER = "11111111-1111-4111-8111-111111111111"
FILE = "22222222-2222-4222-8222-222222222222"
MARK = "33333333-3333-4333-8333-333333333333"
JOB = "44444444-4444-4444-8444-444444444444"


class FakeDb:
    def __init__(self, tmp: Path, *, kind="still", mark=True):
        self.tmp = tmp
        Image.new("RGB", (540, 960), (40, 30, 20)).save(tmp / "src.jpg")
        logo = Image.new("RGBA", (200, 88), (255, 255, 255, 0))
        logo.paste((255, 255, 255, 255), (10, 10, 190, 78))
        logo.save(tmp / "logo.png")
        settings = {"placement": "action", "size_pct": 34, "opacity_pct": 38}
        job = {"id": JOB, "owner_id": OWNER, "file_id": FILE, "watermark_id": MARK, "status": "queued"}
        self.jobs = {JOB: {**job, **settings}}
        original = {
            "id": FILE,
            "owner_id": OWNER,
            "kind": kind,
            "status": "ready",
            "original_name": "Carter.jpg",
        }
        where = {"series_id": "s", "season_id": None, "episode_id": None, "folder_id": "f"}
        self.files = {FILE: {**original, **where, "storage_path": f"{OWNER}/{FILE}/Carter.jpg"}}
        self.marks = (
            {
                MARK: {
                    "id": MARK,
                    "owner_id": OWNER,
                    "storage_path": f"{OWNER}/watermarks/x.png",
                    "width_px": 200,
                }
            }
            if mark
            else {}
        )
        self.uploaded: dict[str, str] = {}
        self.inserted: list[dict] = []
        self.history: list[str] = []

    def job(self, i):
        return self.jobs.get(i)

    def file(self, i):
        return self.files.get(i)

    def watermark(self, i):
        return self.marks.get(i)

    def update_job(self, i, fields):
        self.jobs[i] = {**self.jobs[i], **fields}
        if "status" in fields:
            self.history.append(fields["status"])

    def download(self, path, dst):
        src = self.tmp / ("logo.png" if "watermarks" in path else "src.jpg")
        dst.write_bytes(src.read_bytes())
        return dst

    def upload(self, path, src, content_type):
        self.uploaded[path] = content_type

    def insert_file(self, row):
        self.inserted.append(row)


@pytest.fixture
def no_faces(monkeypatch):
    face = Box(200, 200, 100, 120)
    monkeypatch.setattr(watermark.face_finder, "still_faces", lambda src, model: (540, 960, [(face, 1.0)]))
    return face


def test_a_still_is_watermarked_and_filed_next_to_the_original(tmp_path, no_faces):
    db = FakeDb(tmp_path)
    assert watermark.run_job(db, JOB) == "done"
    assert db.history == ["working", "done"]
    row = db.inserted[0]
    assert row["source_file_id"] == FILE
    assert row["original_name"] == "Carter (watermarked).jpg"
    assert row["series_id"] == "s" and row["folder_id"] == "f"
    assert row["storage_path"].startswith(f"{OWNER}/") and row["storage_path"].endswith("/watermarked.jpg")
    assert db.uploaded[row["storage_path"]] == "image/jpeg"
    layout = db.jobs[JOB]["layout"]
    assert layout["faces"] and 0 < layout["box"]["w"] < 1
    assert db.jobs[JOB]["result_file_id"] == row["id"]


def test_a_removed_watermark_fails_with_a_plain_reason(tmp_path, no_faces):
    db = FakeDb(tmp_path, mark=False)
    assert watermark.run_job(db, JOB) == "failed"
    assert "Settings" in db.jobs[JOB]["error"]
    assert not db.inserted and not db.uploaded


def test_only_stills_and_episodes(tmp_path, no_faces):
    db = FakeDb(tmp_path, kind="song")
    assert watermark.run_job(db, JOB) == "failed"


def test_finished_jobs_are_left_alone(tmp_path, no_faces):
    db = FakeDb(tmp_path)
    db.jobs[JOB]["status"] = "done"
    assert watermark.run_job(db, JOB) == "skipped"
    assert db.history == []


def test_copy_names_and_paths():
    assert watermark.copy_name("a.b.png") == "a.b (watermarked).png"
    name, path, mime = watermark.copy_paths(f"{OWNER}/x/ep.mov", JOB, "episode", "Episode 1.mov")
    assert (name, path, mime) == (
        "Episode 1 (watermarked).mp4",
        f"{OWNER}/{JOB}/watermarked.mp4",
        "video/mp4",
    )
    with pytest.raises(ValueError):
        watermark.copy_paths("../etc/x.jpg", JOB, "still", "x.jpg")


def test_someone_elses_file_is_refused(tmp_path, no_faces):
    db = FakeDb(tmp_path)
    db.files[FILE]["owner_id"] = "55555555-5555-4555-8555-555555555555"
    assert watermark.run_job(db, JOB) == "failed"
    assert not db.uploaded and not db.inserted


def test_a_draft_gets_its_faces_and_nothing_is_made(tmp_path, no_faces):
    db = FakeDb(tmp_path)
    db.jobs[JOB]["status"] = "draft"
    assert watermark.find_faces(db, JOB) == "found"
    layout = db.jobs[JOB]["layout"]
    assert layout["width"] == 540 and layout["height"] == 960
    assert layout["faces"] == [{"x": 0.3704, "y": 0.2083, "w": 0.1852, "h": 0.125}]
    assert layout["weights"] == [1.0]
    assert layout["finder"] == 2
    assert db.jobs[JOB]["status"] == "draft"
    assert not db.uploaded and not db.inserted


def test_making_reuses_the_faces_found_earlier(tmp_path, monkeypatch):
    db = FakeDb(tmp_path)
    db.jobs[JOB]["layout"] = {
        "faces": [{"x": 0.37, "y": 0.21, "w": 0.19, "h": 0.13}],
        "weights": [1.0],
        "width": 540,
        "height": 960,
        "finder": 2,
    }

    def boom(*a, **k):
        raise AssertionError("looked for faces again")

    monkeypatch.setattr(watermark.face_finder, "still_faces", boom)
    assert watermark.run_job(db, JOB) == "done"
    layout = db.jobs[JOB]["layout"]
    assert layout["faces"] == [{"x": 0.37, "y": 0.21, "w": 0.19, "h": 0.13}] and "box" in layout


def test_find_faces_only_for_drafts(tmp_path, no_faces):
    db = FakeDb(tmp_path)
    assert watermark.find_faces(db, JOB) == "skipped"


def test_stored_faces_ignores_junk():
    assert watermark.stored_faces(None) is None
    assert watermark.stored_faces({"faces": [], "width": "x", "height": 3}) is None
    w, h, found = watermark.stored_faces(
        {"faces": [{"x": 0.5, "y": 0.5, "w": 0.1, "h": 0.1}], "width": 100, "height": 200, "finder": 2}
    )
    assert (w, h) == (100, 200) and found[0][0].x == 50 and found[0][1] == 1.0


def test_faces_from_an_older_finder_are_looked_for_again():
    old = {"faces": [{"x": 0.5, "y": 0.5, "w": 0.1, "h": 0.1}], "width": 100, "height": 200}
    assert watermark.stored_faces(old) is None
