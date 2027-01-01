"""Finds a song's beats and downbeats (the first beat of each bar) with Beat This!, a small
neural network that runs on the CPU. Kept free of Modal so it can be tested on its own.

ffmpeg decodes the song (any format the vault takes) to mono samples first, so the tool never
has to open the file itself. The model's weights are downloaded once when the worker's image is
built, and refused unless they match the checksum we tested with.
"""

import shutil
import subprocess  # noqa: S404 (fixed ffmpeg arguments; no shell, no user text)
from pathlib import Path
from statistics import mean, median

MODEL = Path("/models/beat_this-final0.ckpt")
MODEL_URL = "https://cloud.cp.jku.at/public.php/dav/files/7ik4RrBKTS273gp/final0.ckpt"
MODEL_SHA256 = "8c328b45f59d8dd3dff219253ff6a8d6482be57d0133a29140e2febbf8eb8331"
TOOL = "beat-this-1.1.0-final0"
SAMPLE_RATE = 22050  # what the model listens at
MAX_SECONDS = 15 * 60
FFMPEG = shutil.which("ffmpeg") or "/usr/bin/ffmpeg"


def tempo(beats: list[float]) -> float | None:
    """Beats per minute from the steady gaps between beats, or None with too few beats."""
    gaps = [b - a for a, b in zip(beats, beats[1:], strict=False) if b > a]
    if len(gaps) < 3:
        return None
    typical = median(gaps)
    # Average the steady gaps: the model times beats to 1/50 s, so one gap alone is rough.
    steady = [g for g in gaps if abs(g - typical) <= 0.25 * typical]
    return round(60 / mean(steady), 1)


def decode(path: Path):
    """The song as mono float32 samples at SAMPLE_RATE (at most MAX_SECONDS)."""
    import numpy as np

    out = subprocess.run(  # noqa: S603
        [
            FFMPEG,
            "-v",
            "error",
            "-i",
            str(path),
            "-t",
            str(MAX_SECONDS),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(SAMPLE_RATE),
            "-f",
            "f32le",
            "-",
        ],
        capture_output=True,
        timeout=300,
        check=False,
    )
    if out.returncode != 0 or not out.stdout:
        raise ValueError("ffmpeg couldn't read the song")
    return np.frombuffer(out.stdout, dtype=np.float32).astype(np.float64)


def find_beats(path: Path, model: Path = MODEL) -> dict:
    """{"duration", "bpm", "beats", "downbeats", "tool"}, times in seconds."""
    from beat_this.inference import Audio2Beats

    signal = decode(path)
    finder = Audio2Beats(checkpoint_path=str(model), device="cpu")
    beats, downbeats = finder(signal, SAMPLE_RATE)
    beats = [round(float(b), 3) for b in beats]
    return {
        "duration": round(len(signal) / SAMPLE_RATE, 3),
        "bpm": tempo(beats),
        "beats": beats,
        "downbeats": [round(float(d), 3) for d in downbeats],
        "tool": TOOL,
    }
