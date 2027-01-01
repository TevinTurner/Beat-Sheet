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

    def save_transcript(self, file: dict, fields: dict) -> None:
        """Creates or updates the episode's transcript row (status, result, error)."""
        res = self.http.post(
            f"{self.url}/rest/v1/transcripts",
            params={"on_conflict": "file_id"},
            json={
                "file_id": file["id"],
                "owner_id": file["owner_id"],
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

    def cut_context(self, cut_id: str) -> dict | None:
        """What Pick an angle and the first cut need: the cut, and for each of its episodes the
        newest ready original episode video with its shots and shot notes; the series' newest
        script reading and story notes; and the song's beats. Missing parts are None."""
        cut = self._one("cuts", cut_id)
        if not cut:
            return None
        ids = ",".join(cut["episode_ids"])
        episodes = self._rows("episodes", {"id": f"in.({ids})", "select": "id,number,title"})
        parts = []
        for ep in sorted(episodes, key=lambda e: e["number"]):
            videos = self._rows(
                "files",
                {
                    "episode_id": f"eq.{ep['id']}",
                    "kind": "eq.episode",
                    "status": "eq.ready",
                    "source_file_id": "is.null",
                    "deleted_at": "is.null",
                    "select": "id",
                    "order": "created_at.desc",
                    "limit": "1",
                },
            )
            file_id = videos[0]["id"] if videos else None
            shots = notes = None
            if file_id:
                got = self._rows(
                    "media_readings", {"file_id": f"eq.{file_id}", "status": "eq.done", "select": "result"}
                )
                shots = got[0]["result"] if got else None
                got = self._rows(
                    "shot_notes", {"file_id": f"eq.{file_id}", "status": "eq.done", "select": "notes"}
                )
                notes = got[0]["notes"] if got else None
            parts.append({"episode": ep, "file_id": file_id, "shots": shots, "notes": notes})
        scripts = self._rows(
            "files",
            {
                "series_id": f"eq.{cut['series_id']}",
                "kind": "eq.script",
                "status": "eq.ready",
                "source_file_id": "is.null",
                "deleted_at": "is.null",
                "select": "id",
                "order": "created_at.desc",
                "limit": "1",
            },
        )
        reading = story = None
        if scripts:
            got = self._rows("script_readings", {"file_id": f"eq.{scripts[0]['id']}", "select": "reading"})
            reading = got[0]["reading"] if got else None
            got = self._rows(
                "story_notes", {"file_id": f"eq.{scripts[0]['id']}", "status": "eq.done", "select": "notes"}
            )
            story = got[0]["notes"] if got else None
        song = None
        if cut.get("song_file_id"):
            got = self._rows(
                "media_readings",
                {"file_id": f"eq.{cut['song_file_id']}", "status": "eq.done", "select": "result"},
            )
            song = got[0]["result"] if got else None
        return {"cut": cut, "parts": parts, "reading": reading, "story_notes": story, "song": song}

    def save_cut_job(self, cut_id: str, fields: dict) -> None:
        """Reports the worker's progress on a cut's row."""
        res = self.http.patch(
            f"{self.url}/rest/v1/cuts",
            params={"id": f"eq.{cut_id}"},
            json={**fields, "job_updated_at": datetime.now(UTC).isoformat()},
            headers={"prefer": "return=minimal"},
        )
        res.raise_for_status()

    def latest_cut_version(self, cut_id: str) -> dict | None:
        """The newest version of a cut: {number, cut}."""
        got = self._rows(
            "cut_versions",
            {"cut_id": f"eq.{cut_id}", "select": "number,cut", "order": "number.desc", "limit": "1"},
        )
        return got[0] if got else None

    def add_cut_version(self, cut_id: str, owner_id: str, made_by: str, cut: dict) -> int:
        """Saves a new version of a cut, numbered after the newest, and marks the cut changed."""
        got = self._rows(
            "cut_versions",
            {"cut_id": f"eq.{cut_id}", "select": "number", "order": "number.desc", "limit": "1"},
        )
        number = (got[0]["number"] if got else 0) + 1
        res = self.http.post(
            f"{self.url}/rest/v1/cut_versions",
            json={"cut_id": cut_id, "owner_id": owner_id, "number": number, "made_by": made_by, "cut": cut},
            headers={"prefer": "return=minimal"},
        )
        res.raise_for_status()
        self.http.patch(
            f"{self.url}/rest/v1/cuts",
            params={"id": f"eq.{cut_id}"},
            json={"updated_at": datetime.now(UTC).isoformat()},
            headers={"prefer": "return=minimal"},
        ).raise_for_status()
        return number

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

    def missing_transcripts(self) -> list[str]:
        """Ready original episodes with no transcript yet."""
        res = self.http.get(
            f"{self.url}/rest/v1/files",
            params={
                "select": "id,transcripts(id)",
                "status": "eq.ready",
                "deleted_at": "is.null",
                "source_file_id": "is.null",
                "kind": "eq.episode",
                "transcripts": "is.null",
                "limit": "1000",
            },
        )
        res.raise_for_status()
        return [row["id"] for row in res.json()]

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

    def set_preview(self, file_id: str, fields: dict) -> None:
        """Records a preview's progress: preview_status, and preview_path once it's made."""
        res = self.http.patch(
            f"{self.url}/rest/v1/files",
            params={"id": f"eq.{file_id}"},
            json=fields,
            headers={"prefer": "return=minimal"},
        )
        res.raise_for_status()

    def expired_deleted(self, before: str, limit: int) -> list[dict]:
        res = self.http.get(
            f"{self.url}/rest/v1/files",
            params={
                "select": "id,storage_path,thumb_path,preview_path",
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
        """Removes series deleted before `before` that hold no files, and their fonts' stored files.
        Returns how many."""
        res = self.http.get(
            f"{self.url}/rest/v1/series",
            params={
                "select": "id,files(id),series_fonts(storage_path)",
                "deleted_at": f"lt.{before}",
                "files": "is.null",
                "limit": "100",
            },
        )
        res.raise_for_status()
        rows = res.json()
        ids = [row["id"] for row in rows]
        # Fonts' stored files first; their rows go with the series.
        self.remove_objects([f["storage_path"] for row in rows for f in row.get("series_fonts") or []])
        if ids:
            gone = self.http.delete(
                f"{self.url}/rest/v1/series",
                params={"id": f"in.({','.join(ids)})", "deleted_at": "not.is.null"},
                headers={"prefer": "return=minimal"},
            )
            gone.raise_for_status()
        return len(ids)
