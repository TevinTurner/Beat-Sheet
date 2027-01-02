"""The daily tidy-up: files in Recently deleted for more than KEEP_DAYS are removed for good,
then deleted series that have waited that long and hold no files (their seasons and episodes go too).

Their stored file and thumbnail go first, then the row (its watermark jobs go with it). Copies
made from a removed original stay, unlinked. Matches KEEP_DAYS in web/src/lib/bulk.ts.
"""

from datetime import UTC, datetime, timedelta
from typing import Protocol

KEEP_DAYS = 30
BATCH = 100


class Db(Protocol):
    def expired_deleted(self, before: str, limit: int) -> list[dict]: ...
    def remove_objects(self, paths: list[str]) -> None: ...
    def delete_files(self, ids: list[str]) -> None: ...
    def delete_empty_series(self, before: str) -> int: ...


def purge_expired(db: Db, now: datetime | None = None) -> int:
    """Removes every file deleted more than KEEP_DAYS ago, a batch at a time. Returns how many."""
    before = ((now or datetime.now(UTC)) - timedelta(days=KEEP_DAYS)).isoformat()
    removed = 0
    while rows := db.expired_deleted(before, BATCH):
        paths = [
            p for r in rows for p in (r["storage_path"], r.get("thumb_path"), r.get("preview_path")) if p
        ]
        paths += [k["path"] for r in rows for k in r.get("key_art_frames") or [] if k.get("path")]
        db.remove_objects(paths)
        db.delete_files([r["id"] for r in rows])
        removed += len(rows)
        if len(rows) < BATCH:
            break
    # A deleted series' files are marked at the same moment, so they've just gone; then the series.
    db.delete_empty_series(before)
    return removed
