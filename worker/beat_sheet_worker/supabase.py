"""The few Supabase calls the worker makes, with the secret key from Modal → Secrets.

The secret key bypasses row-level rules, so every call here names one file by id and
writes only that file's thumbnail.
"""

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
            params={"id": f"eq.{file_id}", "select": "id,kind,status,storage_path,thumb_path"},
        )
        res.raise_for_status()
        rows = res.json()
        return rows[0] if rows else None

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

    def upload(self, path: str, src: Path) -> None:
        res = self.http.post(
            f"{self.url}/storage/v1/object/{BUCKET}/{path}",
            content=src.read_bytes(),
            headers={"content-type": "image/jpeg", "x-upsert": "true", "cache-control": "3600"},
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
