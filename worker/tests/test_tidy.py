from datetime import UTC, datetime

from beat_sheet_worker.tidy import BATCH, purge_expired


class FakeDb:
    def __init__(self, rows):
        self.rows = rows
        self.removed_paths: list[str] = []
        self.before = None
        self.series_before = None

    def expired_deleted(self, before, limit):
        self.before = before
        return self.rows[:limit]

    def remove_objects(self, paths):
        self.removed_paths += paths

    def delete_files(self, ids):
        self.rows = [r for r in self.rows if r["id"] not in ids]

    def delete_empty_series(self, before):
        assert self.rows == [], "series go only after their files"
        self.series_before = before
        return 0


def test_removes_stored_files_thumbnails_previews_and_rows():
    db = FakeDb(
        [
            {"id": "a", "storage_path": "o/a/x.jpg", "thumb_path": "o/a/t.jpg"},
            {"id": "b", "storage_path": "o/b/y.mp4", "thumb_path": None, "preview_path": "o/previews/b.mp4"},
        ]
    )
    assert purge_expired(db, datetime(2027, 2, 1, tzinfo=UTC)) == 2
    assert db.removed_paths == ["o/a/x.jpg", "o/a/t.jpg", "o/b/y.mp4", "o/previews/b.mp4"]
    assert db.rows == []
    assert db.before.startswith("2027-01-02")  # 30 days before


def test_works_through_more_than_one_batch():
    db = FakeDb([{"id": str(i), "storage_path": f"p{i}", "thumb_path": None} for i in range(BATCH + 5)])
    assert purge_expired(db) == BATCH + 5


def test_nothing_to_do():
    assert purge_expired(FakeDb([])) == 0


def test_then_removes_empty_deleted_series_with_the_same_cutoff():
    db = FakeDb([{"id": "a", "storage_path": "p", "thumb_path": None}])
    purge_expired(db, datetime(2027, 2, 1, tzinfo=UTC))
    assert db.series_before == db.before
