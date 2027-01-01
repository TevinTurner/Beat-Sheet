"""Shot notes with fake frames, a fake Claude and a fake database: no key, no network, no cost."""

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from beat_sheet_worker.shot_notes import (
    ENDING_NOTE,
    MAX_FRAMES,
    MAX_SHOTS,
    SCHEMA,
    STALE_NOTE,
    NotUsable,
    ask_batch,
    build_request,
    clean_reading,
    dialogue,
    frame_times,
    plan_frames,
    run_shot_notes,
    why_not,
)
from beat_sheet_worker.usage import CapReached, Usage

TRANSCRIPT = {
    "lines": [
        {"start": 0.5, "end": 1.5, "text": "You kept it."},
        {"start": 3.0, "end": 4.0, "text": "I never left."},
        {"start": 9.0, "end": 10.0, "text": "It was you all along."},
    ]
}
LINES = dialogue(TRANSCRIPT)
SHOTS = [{"start": 0.0, "end": 2.0}, {"start": 2.0, "end": 8.0}, {"start": 8.0, "end": 20.0}]


def shot(n, **over):
    return {
        "shot": f"sh{n}",
        "characters": [],
        "action": "a",
        "line": "",
        "charge": 3,
        "reveals": False,
        "why": "",
        **over,
    }


def test_long_shots_get_more_frames():
    assert frame_times(0, 2) == [1.0]
    assert len(frame_times(0, 6)) == 2
    assert frame_times(0, 20) == [5.0, 10.0, 15.0]


def test_too_many_frames_falls_back_to_one_per_shot():
    many = [{"start": i * 12.0, "end": i * 12.0 + 12} for i in range(50)]
    plan = plan_frames(many)
    assert sum(map(len, plan)) <= MAX_FRAMES and all(len(p) == 1 for p in plan)


def test_the_request_labels_lines_and_shots_and_sends_frames_as_images():
    frames = [[b"jpg"], [b"jpg", b"jpg"], [b"jpg"] * 3]
    req = build_request(LINES, SHOTS, frames)
    content = req["messages"][0]["content"]
    texts = " ".join(b["text"] for b in content if b["type"] == "text")
    assert "[d2] 3.00s: I never left." in texts and "script" not in texts.lower()
    assert "[sh2] 2.00s to 8.00s" in texts
    assert sum(b["type"] == "image" for b in content) == 6
    assert req["output_config"]["format"]["schema"] == SCHEMA
    assert "stream" not in req  # batch requests can't stream


def test_no_dialogue_is_said_plainly():
    req = build_request(dialogue({"lines": []}), SHOTS, [[b"j"]] * 3)
    assert "(nobody speaks)" in req["messages"][0]["content"][0]["text"]


def test_only_what_checks_out_is_kept():
    raw = {
        "shots": [
            shot(1, characters=["the woman in red", "the woman in red", ""], line="d1", charge=9),
            shot(2, line="d99"),
            shot(9),
        ],
        "beats": [],
        "ending_starts": "",
        "strong_lines": ["d1", "d42"],
    }
    out = clean_reading(raw, LINES, SHOTS)
    sh1, sh2, sh3 = out["shots"]
    assert sh1["characters"] == ["the woman in red"] and sh1["charge"] == 5
    assert sh1["line_text"] == "You kept it." and sh1["reveals"] is False
    assert sh2["line"] is None
    # Claude skipped sh3: kept out to be safe.
    assert sh3["checked"] is False and sh3["reveals"] is True and sh3["why"] == STALE_NOTE
    assert out["strong_lines"] == [{"line": "d1", "at": 0.5, "text": "You kept it."}]
    assert out["dropped"] == 3  # d99, sh9, d42


def test_everything_from_the_ending_is_held_back_whatever_claude_says():
    raw = {
        "shots": [shot(1, line="d1"), shot(2, line="d2"), shot(3, line="d3")],
        "beats": [
            {"kind": "setup", "shot": "sh1", "summary": "She finds the key."},
            {"kind": "ending", "shot": "sh3", "summary": "It was him."},
            {"kind": "turn", "shot": "sh77", "summary": "x"},
        ],
        "ending_starts": "",
        "strong_lines": ["d1", "d3"],
    }
    out = clean_reading(raw, LINES, SHOTS)
    assert out["ending_at"] == 8.0
    assert [b["kind"] for b in out["beats"]] == ["setup", "ending"] and out["beats"][1]["at"] == 8.0
    sh1, sh2, sh3 = out["shots"]
    assert not sh1["reveals"] and not sh2["reveals"]
    assert sh3["reveals"] and sh3["why"] == ENDING_NOTE and sh3["flagged_by"] == "ending"
    # A line spoken in the ending is never a strong line.
    assert [s["line"] for s in out["strong_lines"]] == ["d1"]


def test_ending_starts_wins_when_it_is_earlier_and_a_shot_running_into_it_is_held_back():
    raw = {"shots": [shot(1), shot(2), shot(3)], "beats": [], "ending_starts": "sh2", "strong_lines": []}
    out = clean_reading(raw, LINES, SHOTS)
    assert out["ending_at"] == 2.0
    assert [s["reveals"] for s in out["shots"]] == [False, True, True]


def test_a_line_from_a_revealing_shot_is_not_a_strong_line():
    raw = {
        "shots": [shot(1, reveals=True, why="A twist."), shot(2), shot(3)],
        "beats": [],
        "ending_starts": "",
        "strong_lines": ["d1", "d2"],
    }
    out = clean_reading(raw, LINES, SHOTS)
    assert out["shots"][0]["flagged_by"] == "ai" and out["shots"][0]["why"] == "A twist."
    assert [s["line"] for s in out["strong_lines"]] == ["d2"]


def test_garbage_from_claude_keeps_every_shot_out():
    out = clean_reading({"shots": "nope", "beats": 3}, LINES, SHOTS)
    assert all(s["reveals"] and not s["checked"] for s in out["shots"])
    assert out["beats"] == [] and out["strong_lines"] == []


def ctx(**over):
    base = {
        "file": {"id": "f", "owner_id": "o", "episode_id": "ep", "storage_path": "o/f.mp4"},
        "episode": {"number": 1},
        "shots": {"shots": SHOTS},
        "transcript": TRANSCRIPT,
    }
    return {**base, **over}


@pytest.mark.parametrize(
    ("over", "says"),
    [
        ({"shots": None}, "shots haven't been found"),
        ({"shots": {"shots": [{"start": i, "end": i + 1} for i in range(MAX_SHOTS + 1)]}}, "more than"),
        ({"transcript": None}, "dialogue hasn't been heard"),
    ],
)
def test_what_must_be_ready_first(over, says):
    assert says in why_not(ctx(**over))


def test_an_episode_with_no_speech_can_be_read():
    assert why_not(ctx(transcript={"lines": []})) is None


class FakeDb:
    def __init__(self, context, cap=10.0):
        self.context, self.cap = context, cap
        self.saved: list[dict] = []
        self.usage: dict[str, dict] = {}

    def shot_notes_context(self, file_id):
        return self.context

    def save_shot_notes(self, file_id, owner_id, fields):
        self.saved.append(fields)

    def claim_shot_notes(self, file_id, owner_id, episode_id):
        self.claims = getattr(self, "claims", 0) + 1
        return self.claims == 1

    def download(self, path, dst: Path):
        dst.write_bytes(b"video")
        return dst

    def reserve_ai(self, owner_id, purpose, label, file_id, model, batch, estimate):
        if estimate > self.cap:
            raise CapReached()
        self.usage["u1"] = {"estimate": estimate, "batch": batch, "purpose": purpose}
        return "u1"

    def settle_ai(self, usage_id, status, usage, cost, error):
        self.usage[usage_id].update(status=status, cost=cost)


def fake_grab(src, at, dst):
    dst.write_bytes(b"jpg")
    return dst


class FakeClient:
    def __init__(self, tokens=8_000):
        self.messages = SimpleNamespace(count_tokens=lambda **k: SimpleNamespace(input_tokens=tokens))


RAW = {"shots": [shot(i) for i in (1, 2, 3)], "beats": [], "ending_starts": "", "strong_lines": []}


def test_a_reading_is_reserved_at_batch_price_checked_and_saved():
    db = FakeDb(ctx())

    def ask(client, request, on_submitted):
        on_submitted("msgbatch_1")
        return RAW, Usage(8_000, 2_000)

    assert run_shot_notes(db, "f", FakeClient(), ask=ask, grab=fake_grab) == "done"
    assert db.saved[0]["status"] == "working" and "script_file_id" not in db.saved[0]
    assert {"batch_id": "msgbatch_1"} in db.saved and {"usage_id": "u1"} in db.saved
    assert db.saved[-1]["status"] == "done" and len(db.saved[-1]["notes"]["shots"]) == 3
    u = db.usage["u1"]
    assert u["batch"] is True and u["purpose"] == "shot_notes" and u["status"] == "done"
    # Reserved at the ceiling, half price: (8,000 + schema) in, 32,000 out on Opus 5.6.
    assert u["estimate"] == pytest.approx((9_000 * 4 + 32_000 * 20) / 1e6 / 2, abs=1e-4)
    assert u["cost"] == pytest.approx((8_000 * 4 + 2_000 * 20) / 1e6 / 2, abs=1e-4)


def test_nothing_is_sent_when_the_cap_is_reached():
    db = FakeDb(ctx(), cap=0.01)
    sent = []
    assert run_shot_notes(db, "f", FakeClient(), ask=lambda *a: sent.append(1), grab=fake_grab) == "capped"
    assert not sent and db.saved[-1]["status"] == "failed"


def test_a_missing_step_is_explained_without_spending():
    db = FakeDb(ctx(transcript=None))
    assert run_shot_notes(db, "f", FakeClient(), ask=lambda *a: 1 / 0, grab=fake_grab) == "failed"
    assert "dialogue" in db.saved[-1]["error"] and not db.usage


def test_the_automatic_reading_waits_quietly_then_runs_once():
    db = FakeDb(ctx(transcript=None))
    assert run_shot_notes(db, "f", FakeClient(), ask=lambda *a: 1 / 0, grab=fake_grab, auto=True) == "waiting"
    assert not db.saved

    db = FakeDb(ctx())
    ask = lambda client, request, on_submitted: (RAW, Usage(8_000, 2_000))  # noqa: E731
    assert run_shot_notes(db, "f", FakeClient(), ask=ask, grab=fake_grab, auto=True) == "done"
    # The second half to finish asks again: it's already read, so nothing more is spent.
    assert run_shot_notes(db, "f", FakeClient(), ask=lambda *a: 1 / 0, grab=fake_grab, auto=True) == "skipped"


def test_an_unusable_answer_is_billed_and_explained():
    db = FakeDb(ctx())

    def refuse(client, request, on_submitted):
        raise NotUsable("Claude declined to read this episode.", Usage(8_000, 10))

    assert run_shot_notes(db, "f", FakeClient(), ask=refuse, grab=fake_grab) == "failed"
    assert db.saved[-1]["error"] == "Claude declined to read this episode."
    assert db.usage["u1"]["status"] == "failed" and db.usage["u1"]["cost"] > 0


def message(stop, text):
    return SimpleNamespace(
        stop_reason=stop,
        usage=SimpleNamespace(input_tokens=100, output_tokens=50),
        content=[SimpleNamespace(type="thinking"), SimpleNamespace(type="text", text=text)],
    )


class BatchClient:
    def __init__(self, result, rounds=2):
        self.rounds, self.result, self.created = rounds, result, []
        status = lambda: "ended" if self.rounds <= 0 else "in_progress"  # noqa: E731

        def create(requests):
            self.created.append(requests)
            return SimpleNamespace(id="b1", processing_status=status())

        def retrieve(bid):
            self.rounds -= 1
            return SimpleNamespace(id=bid, processing_status=status())

        self.messages = SimpleNamespace(
            batches=SimpleNamespace(
                create=create,
                retrieve=retrieve,
                results=lambda bid: [SimpleNamespace(custom_id="shots", result=result)],
            )
        )


def test_ask_batch_waits_then_reads_the_answer():
    ok = SimpleNamespace(type="succeeded", message=message("end_turn", json.dumps(RAW)))
    client, ids, naps = BatchClient(ok), [], []
    data, usage = ask_batch(client, {"model": "m"}, ids.append, sleep=naps.append)
    assert data == RAW and usage.output_tokens == 50 and ids == ["b1"] and len(naps) == 2
    assert client.created[0][0]["params"] == {"model": "m"}


@pytest.mark.parametrize(
    ("result", "says"),
    [
        (SimpleNamespace(type="errored"), "couldn't read this episode"),
        (SimpleNamespace(type="expired"), "too long"),
        (SimpleNamespace(type="succeeded", message=message("refusal", "")), "declined to read this episode"),
        (SimpleNamespace(type="succeeded", message=message("end_turn", "not json")), "couldn't be read"),
    ],
)
def test_ask_batch_turns_failures_into_plain_reasons(result, says):
    with pytest.raises(NotUsable, match=says):
        ask_batch(BatchClient(result, rounds=0), {}, lambda b: None, sleep=lambda s: None)
