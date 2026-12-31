"""Shot notes with fake frames, a fake Claude and a fake database: no key, no network, no cost."""

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from beat_sheet_worker.shot_notes import (
    MAX_FRAMES,
    MAX_SHOTS,
    SCHEMA,
    STALE_NOTE,
    NotUsable,
    ask_batch,
    build_request,
    clean_shots,
    frame_times,
    plan_frames,
    run_shot_notes,
    why_not,
)
from beat_sheet_worker.usage import CapReached, Usage

READING = {
    "title": "Small Hours",
    "characters": [{"name": "MAYA"}, {"name": "JONAH"}],
    "episodes": [
        {
            "number": 1,
            "title": "The Spare Key",
            "scenes": [
                {
                    "id": "e1s1",
                    "heading": "INT. KITCHEN - NIGHT",
                    "marker": None,
                    "lines": [
                        {"id": "e1s1l1", "type": "action", "text": "Maya stares at the key."},
                        {"id": "e1s1l2", "type": "dialogue", "speaker": "MAYA", "text": "You kept it."},
                    ],
                },
                {
                    "id": "e1s2",
                    "heading": "EXT. ROOF - NIGHT",
                    "marker": None,
                    "lines": [
                        {"id": "e1s2l1", "type": "dialogue", "speaker": "JONAH", "text": "I never left."}
                    ],
                },
                {"id": "e1s3", "heading": "INT. CAR - DAY", "marker": "flashback", "lines": []},
            ],
        },
        {
            "number": 2,
            "title": None,
            "scenes": [{"id": "e2s1", "heading": "X", "lines": []}],
        },
    ],
}
STORY = {
    "episodes": [
        {
            "number": 1,
            "beats": [{"kind": "turn", "scene": "e1s2", "summary": "Jonah appears."}],
            "keep_out": [{"scene": "e1s2", "lines": ["e1s2l1"], "why": "Gives away that he stayed."}],
        }
    ],
    "memory_scenes": [{"scene": "e1s3", "reveals": True, "why": "Shows the crash."}],
    "characters": [{"name": "MAYA", "arc": "Learns to let go."}],
}
SHOTS = [{"start": 0.0, "end": 2.0}, {"start": 2.0, "end": 8.0}, {"start": 8.0, "end": 20.0}]


def test_long_shots_get_more_frames():
    assert frame_times(0, 2) == [1.0]
    assert len(frame_times(0, 6)) == 2
    assert frame_times(0, 20) == [5.0, 10.0, 15.0]


def test_too_many_frames_falls_back_to_one_per_shot():
    many = [{"start": i * 12.0, "end": i * 12.0 + 12} for i in range(50)]
    plan = plan_frames(many)
    assert sum(map(len, plan)) <= MAX_FRAMES and all(len(p) == 1 for p in plan)


def test_the_request_labels_shots_and_sends_frames_as_images():
    frames = [[b"jpg"], [b"jpg", b"jpg"], [b"jpg"] * 3]
    req = build_request(READING, STORY, 1, SHOTS, frames)
    content = req["messages"][0]["content"]
    texts = " ".join(b["text"] for b in content if b["type"] == "text")
    assert "[e1s2l1] JONAH: I never left." in texts and "e2s1" not in texts  # only this episode
    assert "keep_out [e1s2] ([e1s2l1])" in texts
    assert "[sh2] 2.00s to 8.00s" in texts
    assert sum(b["type"] == "image" for b in content) == 6
    assert req["output_config"]["format"]["schema"] == SCHEMA
    assert "stream" not in req  # batch requests can't stream


def test_only_what_checks_out_is_kept_and_kept_out_scenes_are_flagged():
    raw = {
        "shots": [
            {
                "shot": "sh1",
                "scene": "e1s1",
                "characters": ["maya", "NOBODY"],
                "action": "Maya holds the key.",
                "line": "e1s1l2",
                "charge": 9,
                "reveals": False,
                "why": "",
            },
            # Claude says it's safe, but its line is kept out by the story notes.
            {
                "shot": "sh2",
                "scene": "e1s2",
                "characters": ["JONAH"],
                "action": "Jonah on the roof.",
                "line": "e1s2l1",
                "charge": 4,
                "reveals": False,
                "why": "",
            },
            {
                "shot": "sh9",
                "scene": "e1s1",
                "characters": [],
                "action": "",
                "line": "",
                "charge": 1,
                "reveals": False,
                "why": "",
            },
        ]
    }
    out = clean_shots(raw, READING, STORY, 1, SHOTS)
    sh1, sh2, sh3 = out["shots"]
    assert sh1["characters"] == ["MAYA"] and sh1["charge"] == 5 and sh1["line_text"] == "You kept it."
    assert sh1["reveals"] is False
    assert sh2["reveals"] is True and sh2["flagged_by"] == "story_notes" and "stayed" in sh2["why"]
    # Claude skipped sh3: kept out to be safe.
    assert sh3["checked"] is False and sh3["reveals"] is True and sh3["why"] == STALE_NOTE
    assert out["dropped"] == 2  # sh9 and NOBODY


def test_a_revealing_memory_scene_is_flagged_and_bad_ids_are_dropped():
    raw = {
        "shots": [
            {
                "shot": "sh1",
                "scene": "e1s3",
                "characters": [],
                "action": "A car.",
                "line": "",
                "charge": 2,
                "reveals": False,
                "why": "",
            },
            {
                "shot": "sh2",
                "scene": "e2s1",
                "characters": [],
                "action": "x",
                "line": "e1s1l2",
                "charge": "high",
                "reveals": True,
                "why": "A twist.",
            },
        ]
    }
    sh1, sh2, _ = clean_shots(raw, READING, STORY, 1, SHOTS)["shots"]
    assert sh1["reveals"] is True and sh1["why"] == "Shows the crash."
    # A scene from another episode is dropped; the line then gives the scene.
    assert sh2["scene"] == "e1s1" and sh2["charge"] is None and sh2["flagged_by"] == "ai"


def test_garbage_from_claude_keeps_every_shot_out():
    out = clean_shots({"shots": "nope"}, READING, STORY, 1, SHOTS)
    assert all(s["reveals"] and not s["checked"] for s in out["shots"])


def ctx(**over):
    base = {
        "file": {"id": "f", "owner_id": "o", "episode_id": "ep", "storage_path": "o/f.mp4"},
        "episode": {"number": 1, "script_confirmed_hash": "a" * 64},
        "shots": {"shots": SHOTS},
        "script_id": "s",
        "reading": READING,
        "outline": {"episodes": [{"number": 1, "hash": "a" * 64}]},
        "story_notes": STORY,
    }
    return {**base, **over}


@pytest.mark.parametrize(
    ("over", "says"),
    [
        ({"shots": None}, "shots haven't been found"),
        ({"shots": {"shots": [{"start": i, "end": i + 1} for i in range(MAX_SHOTS + 1)]}}, "more than"),
        ({"reading": None}, "Add the series' script"),
        ({"story_notes": None}, "Read the script with AI first"),
        ({"episode": {"number": 1, "script_confirmed_hash": None}}, "Confirm"),
        ({"episode": {"number": 1, "script_confirmed_hash": "c" * 64}}, "Confirm"),
    ],
)
def test_what_must_be_ready_first(over, says):
    problem, _ = why_not(ctx(**over))
    assert says in problem


class FakeDb:
    def __init__(self, context, cap=10.0):
        self.context, self.cap = context, cap
        self.saved: list[dict] = []
        self.usage: dict[str, dict] = {}

    def shot_notes_context(self, file_id):
        return self.context

    def save_shot_notes(self, file_id, owner_id, fields):
        self.saved.append(fields)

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


RAW = {
    "shots": [
        {
            "shot": f"sh{i}",
            "scene": "e1s1",
            "characters": [],
            "action": "a",
            "line": "",
            "charge": 3,
            "reveals": False,
            "why": "",
        }
        for i in (1, 2, 3)
    ]
}


def test_a_reading_is_reserved_at_batch_price_checked_and_saved():
    db = FakeDb(ctx())

    def ask(client, request, on_submitted):
        on_submitted("msgbatch_1")
        return RAW, Usage(8_000, 2_000)

    assert run_shot_notes(db, "f", FakeClient(), ask=ask, grab=fake_grab) == "done"
    assert db.saved[0]["status"] == "working" and db.saved[0]["script_file_id"] == "s"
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
    db = FakeDb(ctx(story_notes=None))
    assert run_shot_notes(db, "f", FakeClient(), ask=lambda *a: 1 / 0, grab=fake_grab) == "failed"
    assert "Read the script" in db.saved[-1]["error"] and not db.usage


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
