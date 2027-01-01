"""Shots and beats: the plain rules always; the real tools when they're installed."""

import os
import shutil
import subprocess
from pathlib import Path

import pytest

from beat_sheet_worker.beats import tempo
from beat_sheet_worker.readings import run_reading
from beat_sheet_worker.shots import tidy_shots

FFMPEG = shutil.which("ffmpeg")


def test_tidy_shots_covers_the_whole_video_and_drops_flickers():
    shots = tidy_shots([3.0, 3.1, 5.5, 5.5, -1, 10.4, 12], duration=10.5)
    assert shots == [
        {"start": 0.0, "end": 3.0},
        {"start": 3.0, "end": 5.5},
        {"start": 5.5, "end": 10.5},
    ]
    assert tidy_shots([], 4.2) == [{"start": 0.0, "end": 4.2}]
    assert tidy_shots([1.0], 0) == []


def test_tempo_averages_the_steady_gaps():
    beats = [round(i * 0.625 + (0.02 if i % 3 == 0 else 0), 2) for i in range(40)]
    assert tempo(beats) == pytest.approx(96, abs=0.5)
    assert tempo([0, 0.5, 1.0]) is None
    # One missed beat (a long gap) doesn't drag the tempo down.
    assert tempo([0, 0.5, 1.0, 1.5, 2.5, 3.0, 3.5]) == 120.0


class FakeDb:
    def __init__(self, file):
        self.row = file
        self.saved = []

    def file(self, file_id):
        return self.row

    def save_reading(self, file, what, fields):
        self.saved.append((what, fields["status"], fields.get("error")))

    def download(self, path, dst):
        dst.write_bytes(b"x")
        return dst


EPISODE = {"id": "f", "owner_id": "o", "kind": "episode", "status": "ready", "storage_path": "o/x/f.mp4"}


def test_run_reading_saves_working_then_done():
    db = FakeDb(EPISODE)
    assert run_reading(db, "f", "shots", lambda p: {"shots": [], "tool": "t"}) == "done"
    assert [s[1] for s in db.saved] == ["working", "done"]


def test_run_reading_records_a_plain_reason_when_it_fails():
    db = FakeDb({**EPISODE, "kind": "song"})

    def broken(path):
        raise ValueError("bad file")

    with pytest.raises(RuntimeError):
        run_reading(db, "f", "beats", broken)
    assert db.saved[-1] == ("beats", "failed", "The song couldn't be read.")


@pytest.mark.parametrize(
    "change",
    [{"status": "uploading"}, {"source_file_id": "orig"}, {"deleted_at": "2026-12-31"}, {"kind": "still"}],
)
def test_run_reading_skips_what_it_shouldnt_read(change):
    db = FakeDb({**EPISODE, **change})
    assert run_reading(db, "f", "shots", lambda p: {}) == "skipped"
    assert db.saved == []


@pytest.mark.skipif(not FFMPEG, reason="ffmpeg not installed")
def test_find_shots_on_a_made_up_video(tmp_path):
    pytest.importorskip("scenedetect")
    from beat_sheet_worker.shots import find_shots

    video = tmp_path / "ep.mp4"
    parts = ["testsrc2=", "color=c=red:", "color=c=blue:"]
    inputs = [arg for p in parts for arg in ("-f", "lavfi", "-i", f"{p}size=270x480:rate=24:duration=2")]
    subprocess.run(  # noqa: S603
        [
            FFMPEG,
            "-loglevel",
            "error",
            *inputs,
            "-filter_complex",
            "[0][1][2]concat=n=3:v=1[v]",
            "-map",
            "[v]",
            "-pix_fmt",
            "yuv420p",
            str(video),
        ],
        check=True,
    )
    found = find_shots(video)
    assert [s["start"] for s in found["shots"]] == [0.0, 2.0, 4.0]
    assert found["duration"] == pytest.approx(6.0, abs=0.05)


MODEL = Path(os.environ.get("BEAT_THIS_MODEL", "/models/beat_this-final0.ckpt"))


@pytest.mark.skipif(not FFMPEG or not MODEL.exists(), reason="ffmpeg or the Beat This! model not present")
def test_find_beats_on_a_made_up_drum_loop(tmp_path):
    np = pytest.importorskip("numpy")
    pytest.importorskip("beat_this")
    from beat_sheet_worker.beats import find_beats

    sr, per = 22050, 0.625  # 96 BPM
    y = np.zeros(sr * 20)
    rng = np.random.default_rng(1)
    for k in range(int(20 / per)):
        s, n = int(k * per * sr), int(0.2 * sr)
        i = np.arange(n)
        if k % 2 == 0:
            y[s : s + n] += (
                0.9
                * np.sin(2 * np.pi * (50 + 80 * np.exp(-i / (0.02 * sr))) * i / sr)
                * np.exp(-i / (0.08 * sr))
            )
        else:
            y[s : s + n] += 0.5 * rng.standard_normal(n) * np.exp(-i / (0.05 * sr))
    raw = tmp_path / "loop.f32"
    raw.write_bytes((y / np.abs(y).max() * 0.9).astype("float32").tobytes())
    song = tmp_path / "loop.wav"
    subprocess.run(  # noqa: S603
        [FFMPEG, "-loglevel", "error", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", str(raw), str(song)],
        check=True,
    )
    found = find_beats(song, MODEL)
    assert found["bpm"] == pytest.approx(96, abs=1)
    assert found["beats"][1] == pytest.approx(per, abs=0.03)
