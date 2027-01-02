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


def energy_marks(signal, downbeats: list[float], rate: int = SAMPLE_RATE) -> dict:
    """Where a slow intro ends and where the song drops, both on a downbeat, from how loud each bar is.

    The intro ends at the first bar at least 40% as loud as the typical one (a verse is often half a
    chorus). The drop is the biggest step up between the four bars before a downbeat and the
    four after. None when there's too little to go on, or nothing in the song steps up.
    """
    import numpy as np

    bars = []
    for a, b in zip(downbeats, downbeats[1:], strict=False):
        part = signal[int(a * rate) : int(b * rate)]
        bars.append(float(np.sqrt(np.mean(np.square(part)))) if len(part) else 0.0)
    if len(bars) < 8 or max(bars) <= 0:
        return {"intro_ends_at": None, "drop_at": None}
    typical = median(bars)
    intro = next((i for i, v in enumerate(bars) if v >= 0.4 * typical), 0)
    steps = [(mean(bars[i : i + 4]) - mean(bars[i - 4 : i]), i) for i in range(4, len(bars) - 3)]
    step, at = max(steps) if steps else (0.0, 0)
    return {
        "intro_ends_at": downbeats[intro],
        "drop_at": downbeats[at] if step >= 0.15 * typical else None,
    }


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
    """{"duration", "bpm", "beats", "downbeats", "intro_ends_at", "drop_at", "tool"}, times in seconds."""
    from beat_this.inference import Audio2Beats

    signal = decode(path)
    finder = Audio2Beats(checkpoint_path=str(model), device="cpu")
    beats, downbeats = finder(signal, SAMPLE_RATE)
    beats = [round(float(b), 3) for b in beats]
    downbeats = [round(float(d), 3) for d in downbeats]
    return {
        "duration": round(len(signal) / SAMPLE_RATE, 3),
        "bpm": tempo(beats),
        "beats": beats,
        "downbeats": downbeats,
        **energy_marks(signal, downbeats),
        "tool": TOOL,
    }
