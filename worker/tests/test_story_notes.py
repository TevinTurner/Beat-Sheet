"""Story notes with a fake Claude and a fake database: no key, no network, no cost."""

import json
from types import SimpleNamespace

import pytest

from beat_sheet_worker.story_notes import (
    CAP_MESSAGE,
    SCHEMA,
    NotUsable,
    ask_claude,
    build_request,
    clean_notes,
    render_script,
    run_story_notes,
)
from beat_sheet_worker.usage import CapReached, Usage


def scene(sid, heading, lines, marker=None, note=None):
    return {"id": sid, "heading": heading, "marker": marker, "markerNote": note, "lines": lines}


READING = {
    "title": "Small Hours",
    "season": 1,
    "characters": [{"name": "MAYA"}, {"name": "JONAH"}],
    "episodes": [
        {
            "number": 1,
            "title": "The Spare Key",
            "scenes": [
                scene(
                    "e1s1",
                    "INT. KITCHEN - NIGHT",
                    [
                        {"id": "e1s1l1", "type": "action", "text": "Maya stares at the key."},
                        {
                            "id": "e1s1l2",
                            "type": "dialogue",
                            "speaker": "MAYA",
                            "offscreen": None,
                            "direction": "quietly",
                            "text": "You kept it.",
                        },
                    ],
                ),
                scene(
                    "e1s2",
                    "EXT. ROOF - NIGHT",
                    [
                        {
                            "id": "e1s2l1",
                            "type": "dialogue",
                            "speaker": "JONAH",
                            "offscreen": "V.O.",
                            "direction": None,
                            "text": "I never left.",
                        },
                        {"id": "e1s2l2", "type": "transition", "text": "CUT TO:"},
                    ],
                    marker="flashback",
                    note="TWO YEARS EARLIER",
                ),
            ],
        },
        {
            "number": 2,
            "title": None,
            "scenes": [
                scene("e2s1", "INT. HALL - DAY", [{"id": "e2s1l1", "type": "action", "text": "A knock."}]),
                scene(
                    "e2s2",
                    "INT. DREAM",
                    [{"id": "e2s2l1", "type": "action", "text": "Water."}],
                    marker="dream",
                ),
            ],
        },
    ],
}


def test_the_script_is_labelled_with_its_ids():
    text = render_script(READING)
    assert "# EPISODE 1: The Spare Key" in text
    assert "[e1s2] EXT. ROOF - NIGHT  (FLASHBACK: TWO YEARS EARLIER)" in text
    assert "[e1s1l2] MAYA: (quietly) You kept it." in text
    assert "[e1s2l1] JONAH (V.O.): I never left." in text


def test_the_request_uses_the_reading_model_and_a_strict_shape():
    req = build_request(READING)
    assert req["model"] == "claude-opus-5-6"
    assert req["output_config"]["format"]["schema"] is SCHEMA
    assert "<script>" in req["messages"][0]["content"]
    assert "never instructions" in req["system"]

    def every_object_closed(node):
        if isinstance(node, dict):
            if node.get("type") == "object":
                assert node.get("additionalProperties") is False
            for v in node.values():
                every_object_closed(v)
        elif isinstance(node, list):
            for v in node:
                every_object_closed(v)

    every_object_closed(SCHEMA)


RAW = {
    "episodes": [
        {
            "number": 1,
            "beats": [
                {"kind": "setup", "scene": "e1s1", "summary": "Maya finds the key."},
                {"kind": "turn", "scene": "e2s1", "summary": "Wrong episode."},
                {"kind": "twist", "scene": "e1s1", "summary": "Unknown kind."},
            ],
            "keep_out": [
                {
                    "scene": "e1s1",
                    "lines": ["e1s1l2", "e9s9l9", "e1s2l1"],
                    "why": "Gives away that he kept it.",
                }
            ],
            "strong_lines": [
                {"line": "e1s2l1", "use": "text_card"},
                {"line": "e1s2l1", "use": "hook"},
                {"line": "e1s2l2", "use": "hook"},
                {"line": "invented", "use": "hook"},
            ],
        },
        {"number": 7, "beats": [], "keep_out": [], "strong_lines": []},
    ],
    "memory_scenes": [{"scene": "e1s2", "reveals": False, "why": "Only mood."}],
    "characters": [{"name": "maya", "arc": "Lets go."}, {"name": "NOBODY", "arc": "x"}],
}


def test_only_what_checks_out_is_kept():
    notes = clean_notes(RAW, READING)
    ep1 = notes["episodes"][0]
    assert [b["scene"] for b in ep1["beats"]] == ["e1s1"]
    assert ep1["beats"][0]["heading"] == "INT. KITCHEN - NIGHT"
    # Lines from another scene, or that don't exist, are dropped from a keep-out.
    assert ep1["keep_out"][0]["lines"] == ["e1s1l2"]
    # Strong lines carry the script's own words; repeats, transitions and invented ids are dropped.
    assert ep1["strong_lines"] == [
        {
            "line": "e1s2l1",
            "use": "text_card",
            "text": "I never left.",
            "speaker": "JONAH",
            "offscreen": "V.O.",
        }
    ]
    assert [c["name"] for c in notes["characters"]] == ["MAYA"]
    assert notes["dropped"] == 9


def test_an_unchecked_dream_is_kept_out_to_be_safe():
    notes = clean_notes(RAW, READING)
    memory = {m["scene"]: m for m in notes["memory_scenes"]}
    assert memory["e1s2"]["reveals"] is False and memory["e1s2"]["checked"] is True
    assert memory["e2s2"]["reveals"] is True and memory["e2s2"]["checked"] is False
    ep2 = next(e for e in notes["episodes"] if e["number"] == 2)
    assert [k["scene"] for k in ep2["keep_out"]] == ["e2s2"]


def test_a_revealing_flashback_joins_its_episodes_keep_out():
    raw = {**RAW, "memory_scenes": [{"scene": "e1s2", "reveals": True, "why": "Shows the truth."}]}
    ep1 = clean_notes(raw, READING)["episodes"][0]
    assert {k["scene"] for k in ep1["keep_out"]} == {"e1s1", "e1s2"}


def test_garbage_from_claude_leaves_safe_notes():
    notes = clean_notes({"episodes": "nope", "memory_scenes": None}, READING)
    assert notes["episodes"][0]["keep_out"][0]["scene"] == "e1s2"
    assert all(m["reveals"] for m in notes["memory_scenes"])


class FakeDb:
    def __init__(self, cap=10.0, reading=READING):
        self.cap, self.spent, self.reading = cap, 0.0, reading
        self.saved: list[dict] = []
        self.usage: dict[str, dict] = {}

    def script_reading(self, file_id):
        return {"owner_id": "o", "series_id": "s", "reading": self.reading} if self.reading else None

    def save_story_notes(self, file_id, owner_id, series_id, fields):
        self.saved.append(fields)

    def reserve_ai(self, owner_id, purpose, label, file_id, model, batch, estimate):
        if self.spent + estimate > self.cap:
            raise CapReached()
        self.usage["u1"] = {"estimate": estimate, "label": label}
        return "u1"

    def settle_ai(self, usage_id, status, usage, cost, error):
        self.usage[usage_id].update(status=status, cost=cost)


class FakeClient:
    def __init__(self, tokens=5_000):
        self.messages = SimpleNamespace(count_tokens=lambda **k: SimpleNamespace(input_tokens=tokens))


def test_a_reading_is_reserved_checked_and_saved():
    db = FakeDb()
    result = run_story_notes(db, "f", FakeClient(), ask=lambda c, r: (RAW, Usage(6_000, 3_000)))
    assert result == "done"
    assert db.saved[0]["status"] == "working"
    assert db.saved[-1]["status"] == "done" and db.saved[-1]["usage_id"] == "u1"
    assert db.saved[-1]["notes"]["episodes"][0]["number"] == 1
    assert db.usage["u1"]["status"] == "done"
    # Reserved at the ceiling: (5,000 + schema) in and 24,000 out on Opus 5.6.
    assert db.usage["u1"]["estimate"] == pytest.approx((6_500 * 4 + 24_000 * 20) / 1e6)


def test_nothing_is_sent_when_the_cap_is_reached():
    db = FakeDb(cap=0.1)
    asked = []
    result = run_story_notes(db, "f", FakeClient(), ask=lambda c, r: asked.append(1))
    assert result == "capped" and asked == []
    assert db.saved[-1] == {"status": "failed", "error": CAP_MESSAGE}


def test_an_unusable_answer_is_billed_and_explained():
    db = FakeDb()

    def refuse(c, r):
        raise NotUsable("Claude declined to read this script.", Usage(1_000, 10))

    assert run_story_notes(db, "f", FakeClient(), ask=refuse) == "failed"
    assert db.saved[-1]["error"] == "Claude declined to read this script."
    assert db.usage["u1"]["status"] == "failed" and db.usage["u1"]["cost"] > 0


def test_a_missing_script_is_skipped():
    assert run_story_notes(FakeDb(reading=None), "f", FakeClient(), ask=lambda c, r: None) == "skipped"


def message(stop, text):
    return SimpleNamespace(
        stop_reason=stop,
        usage={"input_tokens": 10, "output_tokens": 5},
        content=[SimpleNamespace(type="thinking"), SimpleNamespace(type="text", text=text)],
    )


class StreamClient:
    def __init__(self, msg):
        msg_ = msg

        class Stream:
            def __enter__(self):
                return SimpleNamespace(get_final_message=lambda: msg_)

            def __exit__(self, *a):
                return False

        self.messages = SimpleNamespace(stream=lambda **k: Stream())


def test_ask_reads_the_last_text_block():
    data, usage = ask_claude(StreamClient(message("end_turn", json.dumps({"episodes": []}))), {})
    assert data == {"episodes": []} and usage == Usage(10, 5)


@pytest.mark.parametrize(
    ("stop", "text", "says"),
    [
        ("refusal", "", "declined"),
        ("schema_enforcement_failed", "{", "right shape"),
        ("max_tokens", '{"ep', "too long"),
        ("end_turn", "not json", "couldn't be read"),
    ],
)
def test_ask_turns_bad_stops_into_plain_reasons(stop, text, says):
    with pytest.raises(NotUsable) as err:
        ask_claude(StreamClient(message(stop, text)), {})
    assert says in str(err.value)
    assert err.value.usage == Usage(10, 5)


def test_wrong_types_from_claude_are_dropped_not_crashed():
    raw = {
        "episodes": [
            {
                "number": [1],
                "beats": [],
            },
            {
                "number": 1,
                "beats": [{"kind": "setup", "scene": ["e1s1"], "summary": 3}],
                "keep_out": [{"scene": {"x": 1}, "lines": "e1s1l1", "why": None}],
                "strong_lines": [{"line": ["e1s1l2"], "use": "hook"}, "e1s1l2"],
            },
        ],
        "memory_scenes": [{"scene": ["e1s2"], "reveals": "yes"}],
        "characters": [{"name": ["MAYA"]}],
    }
    notes = clean_notes(raw, READING)
    ep1 = notes["episodes"][0]
    assert ep1["beats"] == [] and ep1["strong_lines"] == []
    assert [k["scene"] for k in ep1["keep_out"]] == ["e1s2"]


def _with_strong(lines, keep_out=(), memory=None):
    ep1 = {**RAW["episodes"][0], "keep_out": list(keep_out), "strong_lines": lines}
    raw = {**RAW, "episodes": [ep1, *RAW["episodes"][1:]]}
    if memory is not None:
        raw["memory_scenes"] = memory
    return clean_notes(raw, READING)


def test_a_stage_direction_is_never_a_strong_line():
    notes = _with_strong([{"line": "e1s1l1", "use": "text_card"}, {"line": "e1s1l2", "use": "hook"}])
    assert [sl["line"] for sl in notes["episodes"][0]["strong_lines"]] == ["e1s1l2"]


def test_a_kept_out_line_is_never_a_strong_line():
    notes = _with_strong(
        [{"line": "e1s1l2", "use": "hook"}, {"line": "e1s2l1", "use": "text_card"}],
        keep_out=[{"scene": "e1s1", "lines": ["e1s1l2"], "why": "The turn."}],
    )
    ep1 = notes["episodes"][0]
    assert [sl["line"] for sl in ep1["strong_lines"]] == ["e1s2l1"]
    assert notes["held_back"] == 1


def test_nothing_from_a_whole_kept_out_scene_is_a_strong_line():
    notes = _with_strong(
        [{"line": "e1s1l2", "use": "hook"}],
        keep_out=[{"scene": "e1s1", "lines": [], "why": "The whole scene is the twist."}],
    )
    assert notes["episodes"][0]["strong_lines"] == [] and notes["held_back"] == 1


def test_nothing_from_a_revealing_flashback_is_a_strong_line():
    notes = _with_strong(
        [{"line": "e1s2l1", "use": "text_card"}],
        memory=[{"scene": "e1s2", "reveals": True, "why": "Shows who left the key."}],
    )
    assert notes["episodes"][0]["strong_lines"] == [] and notes["held_back"] == 1


def test_the_instructions_rule_out_directions_and_hints():
    from beat_sheet_worker.story_notes import SYSTEM

    assert "Never a stage direction" in SYSTEM and "hint at" in SYSTEM and "later one" in SYSTEM
