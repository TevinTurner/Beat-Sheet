"""The creative director's calls: what the worker refuses, what it reserves and records, how it
carries on a paused search, and whose files it will open."""

import json
from types import SimpleNamespace as Ns

import pytest

from beat_sheet_worker import director as d
from beat_sheet_worker.beats import energy_marks
from beat_sheet_worker.claude import NotUsable, claude_problem
from beat_sheet_worker.usage import CapReached, Usage, cost_usd

REQ = {
    "kind": "variants",
    "system": "You cut.",
    "prompt": "Cut it.",
    "schema": {"type": "object"},
    "maxTokens": 8000,
}


class FakeDb:
    def __init__(self, kind="variants", files=None, capped=False):
        self.job = {"id": "j", "owner_id": "o", "kind": kind, "status": "working"}
        self.files, self.capped = files or {}, capped
        self.saved, self.reserved, self.settled, self.fetched = [], [], [], []

    def director_job(self, job_id):
        return self.job

    def save_director_job(self, job_id, fields):
        self.saved.append(fields)

    def file(self, file_id):
        return self.files.get(file_id)

    def download(self, path, dst):
        self.fetched.append(path)
        dst.write_bytes(b"video")
        return dst

    def reserve_ai(self, owner_id, purpose, label, file_id, model, batch, estimate):
        if self.capped:
            raise CapReached()
        self.reserved.append((purpose, label, estimate))
        return "u1"

    def settle_ai(self, usage_id, status, usage, cost, error):
        self.settled.append((status, usage, cost))


def grab(src, at, dst):
    dst.write_bytes(f"jpeg at {at}".encode())
    return dst


def file(kind="episode", owner="o", **over):
    return {"owner_id": owner, "kind": kind, "status": "ready", "storage_path": "o/f/x", **over}


def answer(client, request):
    return {"data": {"ok": True}, "sources": []}, Usage(input_tokens=1000, output_tokens=100)


def test_a_job_is_reserved_answered_and_settled():
    db = FakeDb()
    assert d.run_director(db, "j", REQ, None, ask=answer) == "answered"
    assert db.reserved[0][0] == "creative_help"
    assert db.reserved[0][2] >= 8000 * 20 / 1e6
    assert db.saved[-1]["status"] == "answered"
    assert db.saved[-1]["answer"]["data"] == {"ok": True}
    assert db.settled[0][0] == "done"


def test_the_cap_stops_it_before_claude_is_asked():
    db = FakeDb(capped=True)
    assert d.run_director(db, "j", REQ, None, ask=lambda *_: pytest.fail("asked")) == "capped"
    assert "cap is reached" in db.saved[-1]["error"]


@pytest.mark.parametrize(
    "bad",
    [
        {"kind": "chat"},
        {"prompt": ""},
        {"schema": "x"},
        {"maxTokens": 64_000},
        {"searches": 50},
        {"fetches": 3},
        {"frames": [{"file": "v", "at": "1", "label": "x"}]},
        {"frames": [{"file": "v", "at": 1, "label": "x"}] * 61},
    ],
)
def test_requests_past_the_limits_are_refused(bad):
    db = FakeDb()
    assert d.run_director(db, "j", {**REQ, **bad}, None, ask=lambda *_: pytest.fail("asked")) == "failed"
    assert db.reserved == []


def test_a_request_must_match_its_job_and_a_closed_job_is_left_alone():
    assert d.run_director(FakeDb(kind="research"), "j", REQ, None, ask=answer) == "failed"
    db = FakeDb()
    db.job["status"] = "failed"
    assert d.run_director(db, "j", REQ, None, ask=answer) == "skipped"


def test_frames_come_from_the_small_copy_each_video_fetched_once():
    db = FakeDb(files={"v": file(preview_status="done", preview_path="o/previews/v.mp4")})
    asked = []
    frames = [{"file": "v", "at": 1.5, "label": "[1.sh1]"}, {"file": "v", "at": 4, "label": "[1.sh2]"}]
    d.run_director(
        db, "j", {**REQ, "frames": frames}, None, ask=lambda c, r: asked.append(r) or answer(c, r), grab=grab
    )
    assert db.fetched == ["o/previews/v.mp4"]
    kinds = [b["type"] for b in asked[0]["messages"][0]["content"]]
    assert kinds == ["text", "image", "text", "image", "text"]


@pytest.mark.parametrize(
    "wrong", [file(owner="someone-else"), file(kind="inspo"), file(deleted_at="x"), None]
)
def test_only_the_owners_ready_episodes_are_opened(wrong):
    db = FakeDb(files={"v": wrong} if wrong else {})
    frames = [{"file": "v", "at": 1, "label": "x"}]
    assert d.run_director(db, "j", {**REQ, "frames": frames}, None, ask=answer, grab=grab) == "failed"
    assert db.fetched == [] and db.reserved == []


V, S, OWNER = (c * 8 + "-1111-4111-8111-" + c * 12 for c in "abc")


def test_key_art_frames_are_kept_measured_and_only_sharp_ones_sent():
    db = FakeDb(kind="frames", files={V: file(owner=OWNER), S: file("still", owner=OWNER)})
    db.job["owner_id"] = OWNER
    db.uploaded = []
    db.upload = lambda path, src, mime: db.uploaded.append(path)
    asked = []

    def keep(src, at, dst):
        dst.write_bytes(b"jpeg")
        return dst, {"width": 1080, "height": 1920, "blurry": at == 2.5, "faces": []}

    shrink = lambda src, dst: src  # noqa: E731
    frames = [
        {"file": S, "at": 0, "label": "f1", "still": True},
        {"file": V, "at": 1.25, "label": "f2"},
        {"file": V, "at": 2.5, "label": "f3"},
    ]
    req = {**REQ, "kind": "frames", "frames": frames}
    ask = lambda c, r: asked.append(r) or answer(c, r)  # noqa: E731
    assert d.run_director(db, "j", req, None, ask=ask, keep=keep, shrink=shrink) == "answered"
    assert db.uploaded == [f"{OWNER}/keyart/{V}/1250.jpg"]
    sent = [b["text"] for b in asked[0]["messages"][0]["content"] if b["type"] == "text"]
    assert sent[:2] == ["f1", "f2"] and "f3" not in sent and len(sent) == 3
    assert [f["blurry"] for f in db.saved[-1]["answer"]["measured"]["frames"]] == [False, False, True]


def test_key_art_with_nothing_sharp_costs_nothing():
    db = FakeDb(kind="frames", files={S: file("still")})
    soft = lambda src, at, dst: (dst, {"blurry": True})  # noqa: E731
    req = {**REQ, "kind": "frames", "frames": [{"file": S, "at": 0, "label": "f1", "still": True}]}
    done = d.run_director(db, "j", req, None, ask=lambda *_: pytest.fail("asked"), keep=soft)
    assert done == "answered" and db.reserved == []


def test_an_inspiration_video_is_measured():
    db = FakeDb(kind="inspo", files={"i": file(kind="inspo", mime_type="video/mp4")})
    found = {
        "duration": 10,
        "shots": [{"start": 0, "end": 1}, {"start": 1, "end": 2.5}, {"start": 2.5, "end": 10}],
    }
    d.run_director(
        db,
        "j",
        {**REQ, "kind": "inspo", "inspoFile": "i"},
        None,
        ask=answer,
        find_shots=lambda p: found,
        grab=grab,
    )
    m = db.saved[-1]["answer"]["measured"]
    assert m["firstCutSec"] == 1 and m["cutsInFirst3Sec"] == 2 and m["medianShotSec"] == 1.5
    assert m["averageShotSec"] == 3.33


def message(stop, content, **usage):
    return Ns(stop_reason=stop, content=content, usage={"input_tokens": 10, "output_tokens": 5, **usage})


class FakeClient:
    def __init__(self, *messages):
        self.queue, self.sent = list(messages), []
        self.messages = self

    def stream(self, **request):
        self.sent.append(request)
        got = self.queue.pop(0)
        if isinstance(got, Exception):
            raise got

        class Stream:
            def __enter__(self):
                return Ns(get_final_message=lambda: got)

            def __exit__(self, *_):
                return False

        return Stream()


RESULT = Ns(
    type="web_search_tool_result",
    content=[Ns(url="https://a.example/x", title="A"), Ns(url="https://a.example/x", title="A again")],
)


def test_a_paused_search_carries_on_and_adds_up():
    client = FakeClient(
        message("pause_turn", [RESULT], server_tool_use={"web_search_requests": 2}),
        message("end_turn", [Ns(type="text", text='{"a": 1}')], server_tool_use={"web_search_requests": 1}),
    )
    got, usage = d.ask_claude(client, {"messages": [{"role": "user", "content": "x"}]})
    assert got == {"data": {"a": 1}, "sources": [{"url": "https://a.example/x", "title": "A"}]}
    assert usage.web_searches == 3 and usage.input_tokens == 20
    assert client.sent[1]["messages"][1]["role"] == "assistant"
    assert cost_usd(d.MODEL, usage) == pytest.approx(0.03, abs=0.001)


def test_an_answer_lost_half_way_still_counts_what_it_spent():
    client = FakeClient(message("pause_turn", [RESULT]), RuntimeError("down"))
    with pytest.raises(NotUsable) as err:
        d.ask_claude(client, {"messages": []})
    assert err.value.usage.input_tokens == 10


@pytest.mark.parametrize("stop", ["refusal", "max_tokens", "schema_enforcement_failed", "pause_turn"])
def test_other_endings_are_plain_failures(stop):
    client = FakeClient(*[message(stop, [Ns(type="text", text="{}")])] * 5)
    with pytest.raises(NotUsable):
        d.ask_claude(client, {"messages": []})


def test_research_gets_the_web_tools_and_nothing_else_does():
    plain = d.build(d.check_request(REQ), [], None)
    assert "tools" not in plain and json.dumps(plain)
    tools = d.build(d.check_request({**REQ, "searches": 4, "fetches": 1}), [], None)["tools"]
    assert [(t["name"], t["max_uses"]) for t in tools] == [("web_search", 4), ("web_fetch", 1)]


def test_energy_marks_find_the_intro_and_the_drop():
    import numpy as np

    rate = 100
    levels = [0.05] * 4 + [0.3] * 8 + [0.9] * 12
    signal = np.concatenate([np.full(2 * rate, v) for v in levels])
    downbeats = [float(2 * i) for i in range(len(levels) + 1)]
    assert energy_marks(signal, downbeats, rate) == {"intro_ends_at": 8.0, "drop_at": 24.0}
    flat = np.full(48 * rate, 0.5)
    assert energy_marks(flat, downbeats, rate) == {"intro_ends_at": 0.0, "drop_at": None}
    assert energy_marks(flat, downbeats[:3], rate) == {"intro_ends_at": None, "drop_at": None}


@pytest.mark.parametrize(
    "status,said,expected",
    [
        (401, "invalid x-api-key", "key saved in Modal"),
        (400, "Your credit balance is too low", "out of credit"),
        (400, "You have reached your specified API usage limits", "spending limit"),
        (400, "web search is not enabled for this organization", "under Capabilities"),
        (403, "forbidden", "isn't allowed"),
        (429, "rate limited", "busy"),
        (529, "overloaded", "busy"),
        (400, "output_config: bad schema", "fix in Beat Sheet"),
    ],
)
def test_claudes_refusals_say_what_to_do(status, said, expected):
    import anthropic
    import httpx2

    response = httpx2.Response(
        status, request=httpx2.Request("POST", "https://api.anthropic.com/v1/messages")
    )
    why = claude_problem(anthropic.APIStatusError(said, response=response, body=None), "other")
    assert expected in why
    assert len(why) <= 300


def test_other_errors_keep_their_own_message():
    assert claude_problem(RuntimeError("credit balance"), "other") == "other"
