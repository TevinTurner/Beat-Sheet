"""One watermark job, start to finish. Takes the database as an argument so it can be tested with a fake.

A job starts as a draft: as soon as a file is chosen, find_faces looks for faces and records them,
so the station can draw the logo live while settings change. Pressing Make queues the job, and
run_job makes the copy, reusing those faces:

1. Mark the job working.
2. Download the original and the logo.
3. Find faces, choose the box, stamp the logo.
4. Save the copy next to the original (same series, season, episode and folder), with a thumbnail.
5. Mark the job done, with where the logo went and the faces it avoided (so the station can show them).
Anything that goes wrong marks the job failed with a short, plain reason.
"""

import tempfile
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

from beat_sheet_worker import faces as face_finder
from beat_sheet_worker.placement import Box, place
from beat_sheet_worker.stamp import logo_size, stamp_still, stamp_video, video_size
from beat_sheet_worker.thumbs import UUID, make_thumbnail, thumb_path, video_seconds

KINDS = frozenset({"still", "episode"})
SUFFIX = " (watermarked)"


class Db(Protocol):
    def job(self, job_id: str) -> dict | None: ...
    def file(self, file_id: str) -> dict | None: ...
    def watermark(self, watermark_id: str) -> dict | None: ...
    def update_job(self, job_id: str, fields: dict) -> None: ...
    def download(self, path: str, dst: Path) -> Path: ...
    def upload(self, path: str, src: Path, content_type: str) -> None: ...
    def insert_file(self, row: dict) -> None: ...


class JobError(Exception):
    """A failure with a reason fit to show in the app."""


def copy_name(name: str) -> str:
    """'Carter.jpg' → 'Carter (watermarked).jpg'; episodes always come out as .mp4."""
    stem, dot, ext = name.rpartition(".")
    if not dot:
        stem, ext = name, ""
    stem = stem[: 255 - len(SUFFIX) - 5]
    return f"{stem}{SUFFIX}.{ext}" if ext else f"{stem}{SUFFIX}"


def copy_paths(storage_path: str, new_id: str, kind: str, name: str) -> tuple[str, str, str]:
    """The copy's name, vault path and content type. Stays in the owner's own folder."""
    owner = storage_path.split("/", 1)[0]
    if not UUID.match(owner) or not UUID.match(new_id):
        raise ValueError("unexpected storage path")
    if kind == "episode":
        out_name, ext, mime = copy_name(name.rsplit(".", 1)[0] + ".mp4"), "mp4", "video/mp4"
    else:
        ext = "png" if name.lower().endswith(".png") else "jpg"
        mime = "image/png" if ext == "png" else "image/jpeg"
        out_name = copy_name(name if name.lower().endswith((".png", ".jpg", ".jpeg")) else f"{name}.jpg")
    return out_name, f"{owner}/{new_id}/watermarked.{ext}", mime


def _norm(box: Box, w: int, h: int) -> dict:
    return {
        "x": round(box.x / w, 4),
        "y": round(box.y / h, 4),
        "w": round(box.w / w, 4),
        "h": round(box.h / h, 4),
    }


MAX_FACES = 300  # an episode can have many sightings; the strongest are kept


def faces_record(w: int, h: int, found: list[tuple[Box, float]]) -> dict:
    """Faces as shares of the frame, strongest first, with their weights, for the station to place live."""
    strongest = sorted(found, key=lambda f: -f[1])[:MAX_FACES]
    return {
        "faces": [_norm(f, w, h) for f, _ in strongest],
        "weights": [round(weight, 4) for _, weight in strongest],
        "width": w,
        "height": h,
        "finder": face_finder.VERSION,
    }


def stored_faces(layout: dict | None) -> tuple[int, int, list[tuple[Box, float]]] | None:
    """The faces find_faces recorded, back in pixels, or None if there are none yet (or they were
    found by an older version of the face finder)."""
    if not isinstance(layout, dict) or "faces" not in layout or layout.get("finder") != face_finder.VERSION:
        return None
    w, h = layout.get("width"), layout.get("height")
    if not isinstance(w, int) or not isinstance(h, int) or w <= 0 or h <= 0:
        return None
    faces = layout["faces"] if isinstance(layout["faces"], list) else []
    weights = layout.get("weights") or [1.0] * len(faces)
    found = [
        (Box(f["x"] * w, f["y"] * h, f["w"] * w, f["h"] * h), float(weight))
        for f, weight in zip(faces, weights, strict=False)
    ]
    return w, h, found


def _detect(file: dict, src: Path, model: Path) -> tuple[int, int, list[tuple[Box, float]]]:
    try:
        if file["kind"] == "still":
            return face_finder.still_faces(src, model)
        w, h = video_size(src)
        return w, h, face_finder.video_faces(src, video_seconds(src), model)
    except Exception as err:
        raise JobError("This file couldn't be read. Try uploading it again.") from err


def find_faces(db: Db, job_id: str, model: Path = face_finder.MODEL) -> str:
    """For a draft job: looks for faces in its file and records them. Makes nothing."""
    job = db.job(job_id)
    if not job or job["status"] != "draft":
        return "skipped"
    file = db.file(job["file_id"])
    if (
        not file
        or file["status"] != "ready"
        or file["kind"] not in KINDS
        or file.get("owner_id") != job.get("owner_id")
    ):
        db.update_job(job_id, {"error": "The original isn't in the library any more."})
        return "failed"
    try:
        with tempfile.TemporaryDirectory() as tmp:
            src = db.download(file["storage_path"], Path(tmp) / "source")
            w, h, found = _detect(file, src, model)
    except JobError as err:
        db.update_job(job_id, {"error": str(err)[:300]})
        return "failed"
    db.update_job(job_id, {"layout": faces_record(w, h, found), "error": None})
    return "found"


def run_job(db: Db, job_id: str, model: Path = face_finder.MODEL) -> str:
    job = db.job(job_id)
    if not job or job["status"] not in ("queued", "working"):
        return "skipped"
    db.update_job(job_id, {"status": "working", "error": None})
    try:
        result = _work(db, job, model)
    except JobError as err:
        db.update_job(job_id, {"status": "failed", "error": str(err)[:300]})
        return "failed"
    except Exception:
        db.update_job(
            job_id, {"status": "failed", "error": "Something went wrong making this one. Try again."}
        )
        raise
    db.update_job(job_id, {"status": "done", **result})
    return "done"


def _work(db: Db, job: dict, model: Path) -> dict:
    file = db.file(job["file_id"])
    if not file or file["status"] != "ready":
        raise JobError("The original isn't in the library any more.")
    if file["kind"] not in KINDS:
        raise JobError("Only stills and episodes can be watermarked.")
    mark = db.watermark(job["watermark_id"]) if job.get("watermark_id") else None
    if not mark or not mark.get("storage_path") or not mark.get("width_px"):
        raise JobError("That watermark was removed. Choose another in Settings.")
    # The secret key skips row-level rules, so check here that all three belong to the same person.
    if not (job.get("owner_id") == file.get("owner_id") == mark.get("owner_id")):
        raise JobError("That file or watermark isn't yours.")

    new_id = str(uuid.uuid4())
    name, path, mime = copy_paths(file["storage_path"], new_id, file["kind"], file["original_name"])
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        src = db.download(file["storage_path"], t / "source")
        logo = db.download(mark["storage_path"], t / "logo.png")
        lw, lh = logo_size(logo)
        out = t / Path(path).name
        # Reuse the faces found when the file was chosen, so the copy matches the live preview.
        w, h, found = stored_faces(job.get("layout")) or _detect(file, src, model)
        box = place(w, h, lw, lh, found, job["placement"], job["size_pct"])
        if file["kind"] == "still":
            stamp_still(src, logo, box, job["opacity_pct"], out)
        else:
            try:
                stamp_video(src, logo, box, job["opacity_pct"], out)
            except RuntimeError as err:
                raise JobError(f"Couldn't finish: {err}.") from err
        db.upload(path, out, mime)
        thumb = thumb_path(path, new_id)
        try:
            db.upload(thumb, make_thumbnail(file["kind"], out, t / "thumb.jpg"), "image/jpeg")
        except Exception:
            thumb = None  # the copy is fine without a picture; the backfill can add one later
        db.insert_file(
            {
                "id": new_id,
                "owner_id": file["owner_id"],
                "kind": file["kind"],
                "series_id": file["series_id"],
                "season_id": file["season_id"],
                "episode_id": file["episode_id"],
                "folder_id": file["folder_id"],
                "original_name": name,
                "storage_path": path,
                "mime_type": mime,
                "size_bytes": out.stat().st_size,
                "status": "ready",
                "source_file_id": file["id"],
                "thumb_path": thumb,
                "ready_at": datetime.now(UTC).isoformat(),
            }
        )
    return {"result_file_id": new_id, "layout": {**faces_record(w, h, found), "box": _norm(box, w, h)}}
