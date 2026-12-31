"""The Modal app: the ping from milestone 0, then thumbnails and the watermark station (milestone 2).

The web app calls POST /thumbnail with a file id, or POST /watermark with a job id, plus the
shared secret; the worker answers at once and does the work in the background. Shots and beats
come next (docs/BUILD-ORDER.md).
"""

import modal

from beat_sheet_worker.faces import MODEL, MODEL_SHA256, MODEL_URL

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "curl")
    .pip_install(
        "fastapi[standard]==0.170.4",
        "anthropic==2.25.0",
        "httpx==0.29.0",
        "pillow==13.0.0",
        "numpy==2.6.0",
        "opencv-python-headless==5.1.0.95",
    )
    # The face finder's model: downloaded once when the image is built, and refused unless it
    # matches the checksum we tested with.
    .run_commands(
        f"mkdir -p {MODEL.parent}",
        f"curl -fsSL -o {MODEL} {MODEL_URL}",
        f"echo '{MODEL_SHA256}  {MODEL}' | sha256sum -c -",
    )
    .add_local_python_source("beat_sheet_worker")
)

app = modal.App("beat-sheet-worker", image=image)
secrets = [modal.Secret.from_name("beat-sheet")]


@app.function(timeout=60)
def ping() -> dict:
    """Confirms the worker starts and that ffmpeg is installed. Reads no secrets."""
    import shutil

    return {"ok": True, "ffmpeg": shutil.which("ffmpeg") is not None}


@app.function(secrets=secrets, timeout=300, retries=1)
def thumbnail(file_id: str) -> str:
    """Makes and stores one file's thumbnail, then records where it is."""
    import os
    import tempfile
    from pathlib import Path

    from beat_sheet_worker.supabase import Supabase
    from beat_sheet_worker.thumbs import THUMB_KINDS, make_thumbnail, thumb_path

    db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    file = db.file(file_id)
    if not file or file["status"] != "ready" or file["kind"] not in THUMB_KINDS:
        return "skipped"
    dest = thumb_path(file["storage_path"], file_id)
    with tempfile.TemporaryDirectory() as tmp:
        src = db.download(file["storage_path"], Path(tmp) / "source")
        made = make_thumbnail(file["kind"], src, Path(tmp) / "thumb.jpg")
        db.upload(dest, made)
    db.set_thumb(file_id, dest)
    return "made"


@app.function(secrets=secrets, timeout=1800, retries=0, cpu=4.0, memory=4096)
def watermark(job_id: str) -> str:
    """Runs one watermark job: finds faces, stamps the logo, saves the copy next to the original."""
    import os

    from beat_sheet_worker.supabase import Supabase
    from beat_sheet_worker.watermark import run_job

    return run_job(Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]), job_id)


@app.function(secrets=secrets, timeout=900, retries=0, cpu=2.0, memory=2048)
def faces(job_id: str) -> str:
    """For a file just chosen in the station: finds its faces so the logo can be placed live."""
    import os

    from beat_sheet_worker.supabase import Supabase
    from beat_sheet_worker.watermark import find_faces

    return find_faces(Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]), job_id)


@app.function(secrets=secrets, timeout=30)
@modal.asgi_app(label="beat-sheet-worker")
def web():
    """Entry point for the web app, with the x-worker-secret header:
    POST /thumbnail {"fileId"}, POST /faces {"jobId"} and POST /watermark {"jobId"}.

    Checks the shared secret, then queues the job and answers at once.
    """
    import os

    from fastapi import Body, FastAPI, Header
    from fastapi.responses import JSONResponse

    from beat_sheet_worker.security import shared_secret_ok
    from beat_sheet_worker.thumbs import UUID

    api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @api.post("/thumbnail")
    def request_thumbnail(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        if not shared_secret_ok(x_worker_secret, os.environ.get("WORKER_SHARED_SECRET")):
            return JSONResponse({"error": "not allowed"}, status_code=401)
        file_id = str(body.get("fileId", ""))
        if not UUID.match(file_id):
            return JSONResponse({"error": "unknown file"}, status_code=400)
        thumbnail.spawn(file_id)
        return {"queued": True}

    def queue_job(fn, body: dict, secret: str | None):
        if not shared_secret_ok(secret, os.environ.get("WORKER_SHARED_SECRET")):
            return JSONResponse({"error": "not allowed"}, status_code=401)
        job_id = str(body.get("jobId", ""))
        if not UUID.match(job_id):
            return JSONResponse({"error": "unknown job"}, status_code=400)
        fn.spawn(job_id)
        return {"queued": True}

    @api.post("/faces")
    def request_faces(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        return queue_job(faces, body, x_worker_secret)

    @api.post("/watermark")
    def request_watermark(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        return queue_job(watermark, body, x_worker_secret)

    return api


@app.function(secrets=secrets, timeout=1800)
def backfill() -> dict:
    """Makes a thumbnail for every ready file that doesn't have one yet, and waits for them.

    It waits (rather than queueing and returning) so it also works from `modal run`, whose
    temporary app would otherwise stop and cancel the queued jobs. Returns counts, never file data.
    """
    import os

    from beat_sheet_worker.supabase import Supabase
    from beat_sheet_worker.thumbs import THUMB_KINDS

    ids = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]).missing_thumbnails(
        THUMB_KINDS
    )
    results = list(thumbnail.map(ids, return_exceptions=True))
    made = sum(r == "made" for r in results)
    failed = sum(isinstance(r, BaseException) for r in results)
    return {"found": len(ids), "made": made, "skipped": len(ids) - made - failed, "failed": failed}


@app.function(secrets=secrets, timeout=900, schedule=modal.Cron("23 9 * * *"))
def tidy_deleted() -> int:
    """Once a day: removes files that have been in Recently deleted for more than 30 days."""
    import os

    from beat_sheet_worker.supabase import Supabase
    from beat_sheet_worker.tidy import purge_expired

    return purge_expired(Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]))


@app.local_entrypoint()
def main() -> None:
    print(ping.remote())


@app.function(secrets=secrets, timeout=120)
def setup() -> str:
    """Checks every secret is set and works (names and plain answers only). Spends nothing."""
    import os

    from beat_sheet_worker.setup_check import check_setup as run_checks
    from beat_sheet_worker.setup_check import report

    return report(run_checks(dict(os.environ)))


@app.local_entrypoint()
def check_setup() -> None:
    """`modal run -m beat_sheet_worker.app::check_setup`: is everything in Modal's beat-sheet secret right?"""
    print(setup.remote())


@app.local_entrypoint()
def catch_up() -> None:
    """`modal run -m beat_sheet_worker.app::catch_up`: runs the backfill and prints its counts."""
    print(backfill.remote())
