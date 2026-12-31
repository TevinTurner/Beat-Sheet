"""The few Supabase calls the worker makes, with the secret key from Modal → Secrets.

The secret key bypasses row-level rules, so every call here names one row by id (a file's
thumbnail, one watermark job, or the one watermarked copy that job makes), apart from the daily
tidy-up, which only ever touches files deleted more than 30 days ago.
"""

from datetime import UTC, datetime
from pathlib import Path

import httpx

BUCKET = "vault"


class Supabase:
    def __init__(self, url: str, secret_key: str):
        self.url = url.rstrip("/")
        self.http = httpx.Client(
            headers={"apikey": secret_key, "Authorization": f"Bearer {secret_key}"}, timeout=120
        )

    def file(self, file_id: str) -> dict | None:
        res = self.http.get(
            f"{self.url}/rest/v1/files",
            params={"id": f"eq.{file_id}", "select": "*"},
        )
        res.raise_for_status()
        rows = res.json()
        return rows[0] if rows else None

    def _one(self, table: str, row_id: str) -> dict | None:
        res = self.http.get(f"{self.url}/rest/v1/{table}", params={"id": f"eq.{row_id}", "select": "*"})
        res.raise_for_status()
        rows = res.json()
        return rows[0] if rows else None

    def job(self, job_id: str) -> dict | None:
        return self._one("watermark_jobs", job_id)

    def watermark(self, watermark_id: str) -> dict | None:
        return self._one("watermarks", watermark_id)

    def update_job(self, job_id: str, fields: dict) -> None:
        res = self.http.patch(
            f"{self.url}/rest/v1/watermark_jobs",
            params={"id": f"eq.{job_id}"},
            json={**fields, "updated_at": datetime.now(UTC).isoformat()},
            headers={"prefer": "return=minimal"},
        )
        res.raise_for_status()

    def save_reading(self, file: dict, what: str, fields: dict) -> None:
        """Creates or updates the file's shots or beats row (status, result, error)."""
        res = self.http.post(
            f"{self.url}/rest/v1/media_readings",
            params={"on_conflict": "file_id"},
            json={
                "file_id": file["id"],
                "owner_id": file["owner_id"],
                "what": what,
                **fields,
                "updated_at": datetime.now(UTC).isoformat(),
            },
            headers={"prefer": "resolution=merge-duplicates,return=minimal"},
        )
        res.raise_for_status()

    def reserve_ai(
        self,
        owner_id: str,
        purpose: str,
        label: str,
        file_id: str | None,
        model: str,
        batch: bool,
        estimate: float,
    ) -> str:
        """Reserves a Claude call's estimated cost. Raises CapReached if this month's cap won't allow it."""
        from beat_sheet_worker.usage import CapReached

        res = self.http.post(
            f"{self.url}/rest/v1/rpc/ai_reserve",
            json={
                "p_owner": owner_id,
                "p_purpose": purpose,
                "p_label": label,
                "p_file": file_id,
                "p_model": model,
                "p_batch": batch,
                "p_estimate": estimate,
            },
        )
        if res.status_code >= 400 and "ai_cap_reached" in res.text:
            raise CapReached()
        res.raise_for_status()
        return res.json()

    def settle_ai(self, usage_id: str, status: str, usage, cost: float, error: str | None) -> None:
        """Records what a reserved call really used and cost."""
        res = self.http.patch(
            f"{self.url}/rest/v1/ai_usage",
            params={"id": f"eq.{usage_id}", "status": "eq.reserved"},
            json={
                "status": status,
                "cost_usd": cost,
                "input_tokens": usage.input_tokens,
                "output_tokens": usage.output_tokens,
                "cache_read_tokens": usage.cache_read_tokens,
                "cache_write_tokens": usage.cache_write_tokens,
                "error": error,
                "settled_at": datetime.now(UTC).isoformat(),
            },
            headers={"prefer": "return=minimal"},
        )
        res.raise_for_status()

    def script_reading(self, file_id: str) -> dict | None:
        """A script's plain-code reading, only if the file is a ready script that isn't deleted."""
        file = self.file(file_id)
        if (
            not file
            or file.get("kind") != "script"
            or file.get("status") != "ready"
            or file.get("deleted_at")
        ):
            return None
        res = self.http.get(
            f"{self.url}/rest/v1/script_readings",
            params={"file_id": f"eq.{file_id}", "select": "owner_id,series_id,reading"},
        )
        res.raise_for_status()
        rows = res.json()
        return rows[0] if rows else None

    def save_story_notes(self, file_id: str, owner_id: str, series_id: str, fields: dict) -> None:
        """Creates or updates a script's story notes row."""
        res = self.http.post(
            f"{self.url}/rest/v1/story_notes",
            params={"on_conflict": "file_id"},
            json={
                "file_id": file_id,
                "owner_id": owner_id,
                "series_id": series_id,
                **fields,
                "updated_at": datetime.now(UTC).isoformat(),
            },
            headers={"prefer": "resolution=merge-duplicates,return=minimal"},
        )
        res.raise_for_status()

    def _rows(self, table: str, params: dict) -> list[dict]:
        res = self.http.get(f"{self.url}/rest/v1/{table}", params=params)
        res.raise_for_status()
        return res.json()

    def shot_notes_context(self, file_id: str) -> dict | None:
        """What shot notes need for one episode video, or None if it isn't a ready original episode
        in an episode: the file, its episode row, its shots, and the series' script with its reading
        and story notes (each None when missing). The web app checks these first; this re-checks."""
        file = self.file(file_id)
        if (
            not file
            or file.get("kind") != "episode"
            or file.get("status") != "ready"
            or file.get("deleted_at")
            or file.get("source_file_id")
            or not file.get("episode_id")
        ):
            return None
        episode = self._one("episodes", file["episode_id"])
        shots = self._rows(
            "media_readings", {"file_id": f"eq.{file_id}", "status": "eq.done", "select": "result"}
        )
        scripts = self._rows(
            "files",
            {
                "series_id": f"eq.{file['series_id']}",
                "kind": "eq.script",
                "status": "eq.ready",
                "season_id": "is.null",
                "source_file_id": "is.null",
                "deleted_at": "is.null",
                "select": "id",
                "order": "created_at.desc",
                "limit": "1",
            },
        )
        script_id = scripts[0]["id"] if scripts else None
        reading = outline = notes = None
        if script_id:
            got = self._rows("script_readings", {"file_id": f"eq.{script_id}", "select": "reading,outline"})
            reading = got[0]["reading"] if got else None
            outline = got[0]["outline"] if got else None
            got = self._rows(
                "story_notes", {"file_id": f"eq.{script_id}", "status": "eq.done", "select": "notes"}
            )
            notes = got[0]["notes"] if got else None
        return {
            "file": file,
            "episode": episode,
            "shots": shots[0]["result"] if shots else None,
            "script_id": script_id,
            "reading": reading,
            "outline": outline,
            "story_notes": notes,
        }

    def save_shot_notes(self, file_id: str, owner_id: str, fields: dict) -> None:
        """Creates or updates an episode video's shot notes row."""
        res = self.http.post(
            f"{self.url}/rest/v1/shot_notes",
            params={"on_conflict": "file_id"},
            json={
                "file_id": file_id,
                "owner_id": owner_id,
                **fields,
                "updated_at": datetime.now(UTC).isoformat(),
            },
            headers={"prefer": "resolution=merge-duplicates,return=minimal"},
        )
        res.raise_for_status()

    def missing_readings(self) -> list[dict]:
        """Ready originals (not watermarked copies) that are episodes or songs with no shots or beats yet."""
        res = self.http.get(
            f"{self.url}/rest/v1/files",
            params={
                "select": "id,kind,media_readings(id)",
                "status": "eq.ready",
                "deleted_at": "is.null",
                "source_file_id": "is.null",
                "kind": "in.(episode,song)",
                "media_readings": "is.null",
                "limit": "1000",
            },
        )
        res.raise_for_status()
        return [{"id": row["id"], "kind": row["kind"]} for row in res.json()]

    def insert_file(self, row: dict) -> None:
        res = self.http.post(f"{self.url}/rest/v1/files", json=row, headers={"prefer": "return=minimal"})
        res.raise_for_status()

    def missing_thumbnails(self, kinds: frozenset[str]) -> list[str]:
        res = self.http.get(
            f"{self.url}/rest/v1/files",
            params={
                "select": "id",
                "status": "eq.ready",
                "thumb_path": "is.null",
                "kind": f"in.({','.join(sorted(kinds))})",
                "limit": "1000",
            },
        )
        res.raise_for_status()
        return [row["id"] for row in res.json()]

    def download(self, path: str, dst: Path) -> Path:
        with self.http.stream("GET", f"{self.url}/storage/v1/object/{BUCKET}/{path}") as res:
            res.raise_for_status()
            with dst.open("wb") as out:
                for chunk in res.iter_bytes():
                    out.write(chunk)
        return dst

    def upload(self, path: str, src: Path, content_type: str = "image/jpeg") -> None:
        with src.open("rb") as body:
            res = self.http.post(
                f"{self.url}/storage/v1/object/{BUCKET}/{path}",
                content=body,
                headers={
                    "content-type": content_type,
                    "content-length": str(src.stat().st_size),
                    "x-upsert": "true",
                    "cache-control": "3600",
                },
                timeout=600,
            )
        res.raise_for_status()

    def set_thumb(self, file_id: str, path: str) -> None:
        res = self.http.patch(
            f"{self.url}/rest/v1/files",
            params={"id": f"eq.{file_id}"},
            json={"thumb_path": path},
            headers={"prefer": "return=minimal"},
        )
        res.raise_for_status()

    def expired_deleted(self, before: str, limit: int) -> list[dict]:
        res = self.http.get(
            f"{self.url}/rest/v1/files",
            params={
                "select": "id,storage_path,thumb_path",
                "deleted_at": f"lt.{before}",
                "order": "deleted_at",
                "limit": str(limit),
            },
        )
        res.raise_for_status()
        return res.json()

    def remove_objects(self, paths: list[str]) -> None:
        if not paths:
            return
        res = self.http.request("DELETE", f"{self.url}/storage/v1/object/{BUCKET}", json={"prefixes": paths})
        res.raise_for_status()

    def delete_files(self, ids: list[str]) -> None:
        res = self.http.delete(
            f"{self.url}/rest/v1/files",
            params={"id": f"in.({','.join(ids)})", "deleted_at": "not.is.null"},
            headers={"prefer": "return=minimal"},
        )
        res.raise_for_status()

    def delete_empty_series(self, before: str) -> int:
        """Removes series deleted before `before` that hold no files. Returns how many."""
        res = self.http.get(
            f"{self.url}/rest/v1/series",
            params={
                "select": "id,files(id)",
                "deleted_at": f"lt.{before}",
                "files": "is.null",
                "limit": "100",
            },
        )
        res.raise_for_status()
        ids = [row["id"] for row in res.json()]
        if ids:
            gone = self.http.delete(
                f"{self.url}/rest/v1/series",
                params={"id": f"in.({','.join(ids)})", "deleted_at": "not.is.null"},
                headers={"prefer": "return=minimal"},
            )
            gone.raise_for_status()
        return len(ids)
