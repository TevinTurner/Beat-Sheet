"""The Modal app: the ping from milestone 0, thumbnails and the watermark station (milestone 2),
then shots and beats (milestone 3), then angles and the first cut, episode previews for the beat
sheet, each episode's dialogue, and Claude reading each episode from its frames and dialogue
(milestone 4).

The web app calls POST /thumbnail, /shots or /beats with a file id, or POST /watermark with a job
id, plus the shared secret; the worker answers at once and does the work in the background.
"""

import modal

from beat_sheet_worker import beats as beat_model
from beat_sheet_worker import transcript as speech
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
        "scenedetect==0.7.4",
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

# Beats need PyTorch (CPU build), so they get their own image and the others stay small.
beats_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "curl")
    .pip_install("torch==2.16.0", "torchaudio==2.11.1", index_url="https://download.pytorch.org/whl/cpu")
    .pip_install(
        "httpx==0.29.0",
        "numpy==2.6.0",
        "beat-this==1.1.0",
        "einops==0.8.2",
        "rotary-embedding-torch==0.9.2",
        "soxr==1.2.0",
    )
    # Beat This!'s model, checked against the checksum we tested with.
    .run_commands(
        f"mkdir -p {beat_model.MODEL.parent}",
        f"curl -fsSL -o {beat_model.MODEL} {beat_model.MODEL_URL}",
        f"echo '{beat_model.MODEL_SHA256}  {beat_model.MODEL}' | sha256sum -c -",
    )
    .add_local_python_source("beat_sheet_worker")
)

# Transcripts use Whisper (faster-whisper), so they get their own image too. The model is downloaded
# when the image is built, at a pinned revision, so every transcript comes from the same model.
transcript_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg")
    .pip_install("httpx==0.29.0", "numpy==2.6.0", "faster-whisper==1.2.1", "huggingface_hub==2.9.0")
    .run_commands(
        'python -c "from huggingface_hub import snapshot_download; '
        f"snapshot_download('{speech.MODEL_REPO}', revision='{speech.MODEL_REVISION}', "
        f"local_dir='{speech.MODEL_DIR}')\""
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
        # An inspiration file is a trailer or a picture: its type says which.
        video = str(file.get("mime_type") or "").startswith("video/")
        made = make_thumbnail("episode" if video else file["kind"], src, Path(tmp) / "thumb.jpg")
        db.upload(dest, made)
    db.set_thumb(file_id, dest)
    return "made"


@app.function(secrets=secrets, timeout=1800, retries=0, cpu=2.0, memory=2048)
def preview(file_id: str) -> str:
    """Makes an episode's small preview copy for the beat sheet, then records where it is."""
    import os
    import tempfile
    from pathlib import Path

    from beat_sheet_worker.preview import make_preview, preview_path
    from beat_sheet_worker.supabase import Supabase

    db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    file = db.file(file_id)
    if not file or file["status"] != "ready" or file["kind"] != "episode":
        return "skipped"
    dest = preview_path(file["storage_path"], file_id)
    db.set_preview(file_id, {"preview_status": "working"})
    try:
        with tempfile.TemporaryDirectory() as tmp:
            src = db.download(file["storage_path"], Path(tmp) / "source")
            made = make_preview(src, Path(tmp) / "preview.mp4")
            db.upload(dest, made, content_type="video/mp4")
    except Exception:
        db.set_preview(file_id, {"preview_status": "failed"})
        raise
    db.set_preview(file_id, {"preview_status": "done", "preview_path": dest})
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


@app.function(secrets=secrets, timeout=900, retries=0, cpu=2.0, memory=2048)
def shots(file_id: str) -> str:
    """Finds where each cut is in an episode and saves the shots."""
    import os

    from beat_sheet_worker.readings import run_reading
    from beat_sheet_worker.shots import find_shots
    from beat_sheet_worker.supabase import Supabase

    db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    result = run_reading(db, file_id, "shots", find_shots)
    if result == "done":
        shot_notes.spawn(file_id, True)  # reads the episode once its dialogue is heard too
    return result


@app.function(image=beats_image, secrets=secrets, timeout=900, retries=0, cpu=2.0, memory=4096)
def beats(file_id: str) -> str:
    """Finds a song's beats, downbeats and tempo and saves them."""
    import os

    from beat_sheet_worker.beats import find_beats
    from beat_sheet_worker.readings import run_reading
    from beat_sheet_worker.supabase import Supabase

    db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    return run_reading(db, file_id, "beats", find_beats)


@app.function(image=transcript_image, secrets=secrets, timeout=1800, retries=0, cpu=4.0, memory=4096)
def transcript(file_id: str) -> str:
    """Transcribes an episode's dialogue, each line with its start and end, and saves it."""
    import os

    from beat_sheet_worker.supabase import Supabase
    from beat_sheet_worker.transcript import run_transcript

    result = run_transcript(Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]), file_id)
    if result == "done":
        shot_notes.spawn(file_id, True)  # reads the episode once its shots are found too
    return result


@app.function(secrets=secrets, timeout=24 * 3600, retries=0, cpu=1.0, memory=2048)
def shot_notes(file_id: str, auto: bool = False) -> str:
    """Reads an episode with Claude: frames from each shot beside the transcript, through the Batch
    API at half price. Runs on its own (`auto`) once an episode's shots and transcript are both
    ready, at most once per episode video, or again when the owner presses Read again. The cost is
    reserved against the monthly cap first; nothing is sent if it won't fit. Waits for the batch
    (usually minutes, at most a day), then saves the checked notes."""
    import os

    import anthropic

    from beat_sheet_worker.shot_notes import run_shot_notes
    from beat_sheet_worker.supabase import Supabase

    db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"].strip(), max_retries=2, timeout=600)
    return run_shot_notes(db, file_id, client, auto=auto)


@app.function(secrets=secrets, timeout=600, retries=0)
def angles(cut_id: str) -> str:
    """Suggests two or three angles for a cut (when the owner presses Suggest angles). Text only,
    from the safe shots and story beats; the cost is reserved against the monthly cap first."""
    import os

    import anthropic

    from beat_sheet_worker.first_cut import run_angles
    from beat_sheet_worker.supabase import Supabase

    db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"].strip(), max_retries=2, timeout=300)
    return run_angles(db, cut_id, client)


@app.function(secrets=secrets, timeout=600, retries=0)
def first_cut(cut_id: str, ai: bool, take: bool = False) -> str:
    """Makes a cut's first cut and saves it as a new version: with Claude choosing the shots for the
    chosen angle (`ai`), or without AI help. Either way plain code fits them to the beats and every
    shot is checked against the spoiler rules."""
    import os

    import anthropic

    from beat_sheet_worker.first_cut import run_first_cut
    from beat_sheet_worker.supabase import Supabase

    db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    client = (
        anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"].strip(), max_retries=2, timeout=300)
        if ai
        else None
    )
    return run_first_cut(db, cut_id, client, ai, take=take)


@app.function(secrets=secrets, timeout=900, retries=0, cpu=2.0, memory=2048)
def director(job_id: str, request: dict) -> str:
    """Makes one of the creative director's Claude calls, under the monthly cap, and leaves the answer
    on the job's row for the web app to check."""
    import os

    import anthropic

    from beat_sheet_worker.director import run_director
    from beat_sheet_worker.supabase import Supabase

    db = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"].strip(), max_retries=2, timeout=600)
    return run_director(db, job_id, request, client)


@app.function(secrets=secrets, timeout=30)
@modal.asgi_app(label="beat-sheet-worker")
def web():
    """Entry point for the web app, with the x-worker-secret header:
    POST /thumbnail {"fileId"}, POST /shots {"fileId"}, POST /beats {"fileId"},
    POST /shot-notes {"fileId"}, POST /preview {"fileId"}, POST /angles {"cutId"},
    POST /first-cut {"cutId", "ai", "take"}, POST /director {"jobId", "request"}, POST /faces {"jobId"}
    and POST /watermark {"jobId"}.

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

    def queue_file(fn, body: dict, secret: str | None):
        if not shared_secret_ok(secret, os.environ.get("WORKER_SHARED_SECRET")):
            return JSONResponse({"error": "not allowed"}, status_code=401)
        file_id = str(body.get("fileId", ""))
        if not UUID.match(file_id):
            return JSONResponse({"error": "unknown file"}, status_code=400)
        fn.spawn(file_id)
        return {"queued": True}

    @api.post("/shots")
    def request_shots(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        return queue_file(shots, body, x_worker_secret)

    @api.post("/transcript")
    def request_transcript(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        return queue_file(transcript, body, x_worker_secret)

    @api.post("/beats")
    def request_beats(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        return queue_file(beats, body, x_worker_secret)

    @api.post("/preview")
    def request_preview(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        return queue_file(preview, body, x_worker_secret)

    @api.post("/shot-notes")
    def request_shot_notes(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        return queue_file(shot_notes, body, x_worker_secret)

    def check_cut(body: dict, secret: str | None):
        if not shared_secret_ok(secret, os.environ.get("WORKER_SHARED_SECRET")):
            return None, JSONResponse({"error": "not allowed"}, status_code=401)
        cut_id = str(body.get("cutId", ""))
        if not UUID.match(cut_id):
            return None, JSONResponse({"error": "unknown cut"}, status_code=400)
        return cut_id, None

    @api.post("/angles")
    def request_angles(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        cut_id, refused = check_cut(body, x_worker_secret)
        if refused:
            return refused
        angles.spawn(cut_id)
        return {"queued": True}

    @api.post("/first-cut")
    def request_first_cut(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        cut_id, refused = check_cut(body, x_worker_secret)
        if refused:
            return refused
        first_cut.spawn(cut_id, body.get("ai") is True, body.get("take") is True)
        return {"queued": True}

    @api.post("/director")
    def request_director(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)):  # noqa: B008
        if not shared_secret_ok(x_worker_secret, os.environ.get("WORKER_SHARED_SECRET")):
            return JSONResponse({"error": "not allowed"}, status_code=401)
        job_id, request = str(body.get("jobId", "")), body.get("request")
        if not UUID.match(job_id) or not isinstance(request, dict):
            return JSONResponse({"error": "unknown job"}, status_code=400)
        director.spawn(job_id, request)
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
    """Makes a thumbnail for every ready file that doesn't have one yet, finds shots and beats for
    every episode and song that has none yet, transcribes every episode without a transcript, and
    waits for them.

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

    # Shots and beats for episodes and songs uploaded before they existed.
    todo = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]).missing_readings()
    episodes = [f["id"] for f in todo if f["kind"] == "episode"]
    songs = [f["id"] for f in todo if f["kind"] == "song"]
    read = [*shots.map(episodes, return_exceptions=True), *beats.map(songs, return_exceptions=True)]
    # Transcripts for episodes uploaded before the app heard dialogue.
    unheard = Supabase(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]).missing_transcripts()
    heard = list(transcript.map(unheard, return_exceptions=True))
    return {
        "found": len(ids),
        "made": made,
        "skipped": len(ids) - made - failed,
        "failed": failed,
        "shots_and_beats": {
            "found": len(todo),
            "done": sum(r == "done" for r in read),
            "failed": sum(isinstance(r, BaseException) for r in read),
        },
        "transcripts": {
            "found": len(unheard),
            "done": sum(r == "done" for r in heard),
            "failed": sum(isinstance(r, BaseException) for r in heard),
        },
    }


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
