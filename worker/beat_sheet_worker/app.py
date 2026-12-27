"""The Modal app. Milestone 0: an image with ffmpeg and a ping, so the deploy path is proven.

Jobs (watermarking, shots, beats, rendering) arrive from milestone 2 (docs/BUILD-ORDER.md).
"""

import modal

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg")
    .add_local_python_source("beat_sheet_worker")
)

app = modal.App("beat-sheet-worker", image=image)


@app.function(timeout=60)
def ping() -> dict:
    """Confirms the worker starts and that ffmpeg is installed. Reads no secrets."""
    import shutil

    return {"ok": True, "ffmpeg": shutil.which("ffmpeg") is not None}


@app.local_entrypoint()
def main() -> None:
    print(ping.remote())
