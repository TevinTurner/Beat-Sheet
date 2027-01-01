"""Runs one shots or beats job: fetch the file, mark it working, find, save the result or a plain
reason it failed. Kept free of Modal so it can be tested with a fake database.
"""

import tempfile
from collections.abc import Callable
from pathlib import Path

# What each kind of file gets.
WHAT_FOR_KIND = {"episode": "shots", "song": "beats"}


def run_reading(db, file_id: str, what: str, find: Callable[[Path], dict]) -> str:
    """Returns "done", "failed" or "skipped" (not a ready original of the right kind)."""
    file = db.file(file_id)
    if (
        not file
        or file.get("status") != "ready"
        or file.get("deleted_at")
        or file.get("source_file_id")  # a watermarked copy has the same shots as its original
        or WHAT_FOR_KIND.get(file.get("kind")) != what
    ):
        return "skipped"
    db.save_reading(file, what, {"status": "working", "error": None})
    try:
        with tempfile.TemporaryDirectory() as tmp:
            src = db.download(file["storage_path"], Path(tmp) / "source")
            result = find(src)
    except Exception as err:  # noqa: BLE001 (any failure is recorded for the owner, then re-raised for the logs)
        reason = "The song couldn't be read." if what == "beats" else "The video couldn't be read."
        db.save_reading(file, what, {"status": "failed", "error": reason, "result": None})
        raise RuntimeError(f"{what} failed for {file_id}") from err
    db.save_reading(
        file, what, {"status": "done", "error": None, "result": result, "tool": result.get("tool")}
    )
    return "done"
