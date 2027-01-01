import pytest

from beat_sheet_worker.usage import (
    CapReached,
    Usage,
    cost_usd,
    estimate_usd,
    guarded_call,
)

MODEL = "claude-opus-5-6"


class FakeDb:
    """Mimics ai_reserve: refuses when spend plus the estimate passes the cap."""

    def __init__(self, cap=10.0, spent=0.0):
        self.cap, self.spent = cap, spent
        self.rows: dict[str, dict] = {}

    def reserve_ai(self, owner_id, purpose, label, file_id, model, batch, estimate):
        if self.spent + estimate > self.cap:
            raise CapReached()
        uid = f"u{len(self.rows) + 1}"
        self.rows[uid] = {"status": "reserved", "estimate": estimate, "label": label, "batch": batch}
        self.spent += estimate
        return uid

    def settle_ai(self, usage_id, status, usage, cost, error):
        row = self.rows[usage_id]
        self.spent += cost - row["estimate"]
        row.update(status=status, cost=cost, usage=usage, error=error)


def test_cost_uses_list_prices():
    # 1M in at $4 and 100k out at $20 = $4 + $2.
    assert cost_usd(MODEL, Usage(input_tokens=1_000_000, output_tokens=100_000)) == 6.0


def test_batch_is_half_price():
    u = Usage(input_tokens=77_000, output_tokens=12_000)
    assert cost_usd(MODEL, u, batch=True) == pytest.approx(cost_usd(MODEL, u) / 2, abs=0.0001)


def test_research_estimate_per_episode():
    # docs/RESEARCH.md: about 55 cents an episode, about 28 through the Batch API.
    u = Usage(input_tokens=77_000, output_tokens=12_000)
    assert cost_usd(MODEL, u) == pytest.approx(0.548, abs=0.001)
    assert cost_usd(MODEL, u, batch=True) == pytest.approx(0.274, abs=0.001)


def test_cache_tokens_are_priced():
    u = Usage(cache_read_tokens=1_000_000, cache_write_tokens=1_000_000)
    assert cost_usd(MODEL, u) == 5.2


def test_unknown_model_is_refused():
    with pytest.raises(ValueError):
        cost_usd("some-other-model", Usage(input_tokens=1))


def test_usage_reads_the_sdk_shape():
    u = Usage.from_response(
        {
            "input_tokens": 10,
            "output_tokens": 5,
            "cache_read_input_tokens": None,
            "cache_creation_input_tokens": 2,
        }
    )
    assert u == Usage(10, 5, 0, 2)


def test_a_call_is_reserved_then_settled():
    db = FakeDb()
    result = guarded_call(
        db,
        owner_id="o",
        purpose="story_notes",
        label="Story notes",
        model=MODEL,
        estimate=0.5,
        call=lambda: ("notes", Usage(input_tokens=10_000, output_tokens=2_000)),
    )
    assert result == "notes"
    row = db.rows["u1"]
    assert row["status"] == "done"
    assert row["cost"] == pytest.approx(0.08)
    assert db.spent == pytest.approx(0.08)


def test_nothing_is_spent_when_the_cap_would_be_passed():
    db = FakeDb(cap=10.0, spent=9.9)
    called = []
    with pytest.raises(CapReached):
        guarded_call(
            db,
            owner_id="o",
            purpose="shot_notes",
            label="Shot notes",
            model=MODEL,
            estimate=0.3,
            call=lambda: called.append(1) or ("x", Usage()),
        )
    assert called == []
    assert db.rows == {}


def test_a_failed_call_is_settled_as_failed():
    db = FakeDb()

    def boom():
        raise RuntimeError("down")

    with pytest.raises(RuntimeError):
        guarded_call(db, owner_id="o", purpose="story_notes", label="x", model=MODEL, estimate=0.5, call=boom)
    assert db.rows["u1"]["status"] == "failed"
    assert db.rows["u1"]["cost"] == 0
    assert db.spent == 0


def test_unknown_purpose_is_refused():
    with pytest.raises(ValueError):
        guarded_call(
            FakeDb(),
            owner_id="o",
            purpose="chat",
            label="x",
            model=MODEL,
            estimate=0,
            call=lambda: (1, Usage()),
        )


def test_estimate_is_the_ceiling():
    assert estimate_usd(MODEL, 10_000, 2_000) == 0.08
    assert estimate_usd(MODEL, 10_000, 2_000, batch=True) == 0.04
