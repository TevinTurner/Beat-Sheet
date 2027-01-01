import os
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest

from beat_sheet_worker import transcript
from beat_sheet_worker.transcript import lines_from_segments, run_transcript

seg = lambda start, end, text, no_speech=0.1: SimpleNamespace(  # noqa: E731
    start=start, end=end, text=text, no_speech_prob=no_speech
)


def test_segments_become_tidy_lines_and_non_speech_is_dropped():
    lines = lines_from_segments(
        [
            seg(1.1704, 3.17, "  Who keeps   a key like this? "),
            seg(3.5, 4.0, " Thank you.", no_speech=0.9),  # Whisper's own guess: not speech
            seg(4.2, 4.2, "ghost"),  # no length
            seg(5.0, 5.5, "   "),
            seg(5.7, 7.7, "Nobody. That's the point."),
        ]
    )
    assert lines == [
        {"start": 1.17, "end": 3.17, "text": "Who keeps a key like this?"},
        {"start": 5.7, "end": 7.7, "text": "Nobody. That's the point."},
    ]


class FakeDb:
    def __init__(self, file):
        self.row = file
        self.saved: list[dict] = []

    def file(self, file_id):
        return self.row

    def save_transcript(self, file, fields):
        self.saved.append(fields)

    def download(self, path, dst):
        dst.write_bytes(b"video")
        return dst


EPISODE = {
    "id": "f1",
    "owner_id": "o1",
    "kind": "episode",
    "status": "ready",
    "deleted_at": None,
    "source_file_id": None,
    "storage_path": "o1/f1/ep.mp4",
}


def test_an_episode_is_transcribed_and_saved():
    db = FakeDb(EPISODE)
    result = {"tool": "t", "language": "en", "lines": [{"start": 0.0, "end": 1.0, "text": "Hi."}]}
    assert run_transcript(db, "f1", find=lambda src: result) == "done"
    assert db.saved[0] == {"status": "working", "error": None}
    assert db.saved[-1] == {"status": "done", "error": None, "result": result, "tool": "t"}


def test_a_failure_is_saved_in_plain_words():
    def broken(src):
        raise ValueError("decoder")

    db = FakeDb(EPISODE)
    with pytest.raises(RuntimeError):
        run_transcript(db, "f1", find=broken)
    assert db.saved[-1] == {"status": "failed", "error": "The dialogue couldn't be heard.", "result": None}


@pytest.mark.parametrize(
    "change",
    [{"kind": "song"}, {"status": "uploading"}, {"deleted_at": "2027-01-01"}, {"source_file_id": "f0"}],
)
def test_only_ready_original_episodes_are_transcribed(change):
    db = FakeDb({**EPISODE, **change})
    assert run_transcript(db, "f1", find=lambda src: {}) == "skipped"
    assert db.saved == []


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs ffmpeg")
def test_a_clip_with_no_sound_has_no_lines(tmp_path):
    clip = tmp_path / "silent.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=64x64:r=10:d=1", str(clip)],
        check=True,
    )
    assert transcript.transcribe(clip, model_dir=Path("/does/not/matter")) == {
        "tool": transcript.TOOL,
        "language": None,
        "lines": [],
    }


MODEL = os.environ.get("BEAT_SHEET_WHISPER_DIR")


@pytest.mark.skipif(not (MODEL and shutil.which("espeak-ng")), reason="needs the Whisper model and espeak-ng")
def test_real_speech_is_heard_word_for_word(tmp_path):
    speech = tmp_path / "line.wav"
    subprocess.run(["espeak-ng", "-s", "150", "-w", str(speech), "Who keeps a key like this?"], check=True)
    clip = tmp_path / "ep.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=64x64:r=10:d=3",
         "-i", str(speech), "-c:a", "aac", "-shortest", str(clip)],
        check=True,
    )  # fmt: skip
    result = transcript.transcribe(clip, model_dir=Path(MODEL))
    assert [line["text"] for line in result["lines"]] == ["Who keeps a key like this?"]
    assert result["language"] == "en"
