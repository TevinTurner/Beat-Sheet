"""Transcribes an episode's dialogue, so captions and shot notes come from the episode itself.

Whisper (the faster-whisper build of OpenAI's open speech model) runs here in the worker: the audio
never goes to another company. The model is downloaded once when the image is built, at a pinned
revision. Each line keeps its start and end in the episode, so it can be matched to its shot.
Kept free of Modal so it can be tested with a fake database.
"""

import json
import subprocess  # noqa: S404 (fixed ffmpeg arguments; no shell, no user text)
import tempfile
from pathlib import Path

from beat_sheet_worker.thumbs import FFMPEG, FFPROBE

MODEL_REPO = "Systran/faster-whisper-small"
MODEL_REVISION = "536b0662742c02347bc0e980a01041f333bce120"
MODEL_DIR = Path("/models/whisper-small")
TOOL = "faster-whisper small"
RATE = 16000

MAX_LINES = 2000
MAX_TEXT = 500
# A segment Whisper itself thinks is probably not speech (music, breath, room tone) is dropped:
# over a score soundtrack it otherwise invents short lines like "Thank you."
NO_SPEECH = 0.6


def has_audio(src: Path) -> bool:
    out = subprocess.run(  # noqa: S603
        [
            FFPROBE,
            "-v",
            "error",
            "-select_streams",
            "a",
            "-show_entries",
            "stream=index",
            "-of",
            "json",
            str(src),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return bool(json.loads(out.stdout or "{}").get("streams"))


def read_audio(src: Path):
    """The soundtrack as 16 kHz mono float samples, which is what the model listens to.
    Decoded by ffmpeg, so the model never opens the file itself."""
    import numpy as np

    out = subprocess.run(  # noqa: S603
        [
            FFMPEG,
            "-nostdin",
            "-v",
            "error",
            "-i",
            str(src),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(RATE),
            "-f",
            "s16le",
            "-",
        ],
        capture_output=True,
        check=True,
        timeout=600,
    )
    return np.frombuffer(out.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def lines_from_segments(segments) -> list[dict]:
    """Whisper's segments as lines: start and end in seconds, the words tidied.
    Drops non-speech and empty ones."""
    lines: list[dict] = []
    for seg in segments:
        text = " ".join(str(seg.text).split())
        if not text or getattr(seg, "no_speech_prob", 0.0) > NO_SPEECH:
            continue
        start, end = round(float(seg.start), 3), round(float(seg.end), 3)
        if end <= start:
            continue
        lines.append({"start": start, "end": end, "text": text[:MAX_TEXT]})
        if len(lines) >= MAX_LINES:
            break
    return lines


def transcribe(src: Path, model_dir: Path = MODEL_DIR) -> dict:
    """Returns {"tool", "language", "lines": [{"start", "end", "text"}]}; no lines when nobody speaks."""
    if not has_audio(src):
        return {"tool": TOOL, "language": None, "lines": []}
    from faster_whisper import WhisperModel

    audio = read_audio(src)
    model = WhisperModel(str(model_dir), device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio,
        beam_size=5,
        vad_filter=True,
        # Each line is heard on its own, so one misheard line doesn't lead the next astray.
        condition_on_previous_text=False,
    )
    lines = lines_from_segments(segments)
    return {"tool": TOOL, "language": info.language if lines else None, "lines": lines}


def run_transcript(db, file_id: str, find=transcribe) -> str:
    """Transcribes a ready original episode. Returns "done", "failed" or "skipped"."""
    file = db.file(file_id)
    if (
        not file
        or file.get("status") != "ready"
        or file.get("deleted_at")
        or file.get("source_file_id")  # a watermarked copy says the same as its original
        or file.get("kind") != "episode"
    ):
        return "skipped"
    db.save_transcript(file, {"status": "working", "error": None})
    try:
        with tempfile.TemporaryDirectory() as tmp:
            src = db.download(file["storage_path"], Path(tmp) / "source")
            result = find(src)
    except Exception as err:  # noqa: BLE001 (recorded for the owner, then re-raised for the logs)
        db.save_transcript(
            file, {"status": "failed", "error": "The dialogue couldn't be heard.", "result": None}
        )
        raise RuntimeError(f"transcript failed for {file_id}") from err
    db.save_transcript(file, {"status": "done", "error": None, "result": result, "tool": result.get("tool")})
    return "done"
