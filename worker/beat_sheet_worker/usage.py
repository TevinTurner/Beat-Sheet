"""The AI cap and the Usage ledger.

Every Claude call goes through `guarded_call`: reserve the estimated cost (the database refuses if
it won't fit under this month's cap), make the call, then settle the row with the real token counts
and cost. A failed call is settled too, at whatever it used, so the ledger never loses spend.

Prices are Anthropic's list prices per million tokens, written down here so the app can show
costs as they happen. They're estimates: Anthropic's own bill is the final word. Kept free of
Modal imports so it can be tested with a fake database.
"""

from collections.abc import Callable
from dataclasses import astuple, dataclass
from typing import Any

# US dollars per million tokens: input, output, cache read, cache write (5-minute).
PRICES: dict[str, tuple[float, float, float, float]] = {
    "claude-opus-5-6": (4.00, 20.00, 0.20, 5.00),
}
SEARCH_USD = 0.01  # each web search Claude runs, on top of the tokens its results add
BATCH_DISCOUNT = 0.5  # the Batch API is half price on every part of the bill

# How each model is named on Anthropic's pricing page, for the price check in setup_check.py.
PRICE_PAGE_NAMES = {"claude-opus-5-6": "Claude Opus 5.6"}
PRICE_PAGE_URL = "https://platform.claude.com/docs/en/about-claude/pricing.md"

PURPOSES = ("story_notes", "shot_notes", "creative_help")  # story_notes: older rows, from the script era


class CapReached(Exception):
    """This month's AI cap would be passed. The app offers "cut without AI help" instead."""


@dataclass(frozen=True)
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    web_searches: int = 0

    def __add__(self, other: "Usage") -> "Usage":
        """Both calls' usage, for an answer that took more than one."""
        return Usage(*(a + b for a, b in zip(astuple(self), astuple(other), strict=True)))

    @classmethod
    def from_response(cls, usage: Any) -> "Usage":
        """Reads the SDK's usage object (or a dict). Missing fields count as zero."""

        def get(name: str) -> int:
            v = usage.get(name) if isinstance(usage, dict) else getattr(usage, name, None)
            return int(v or 0)

        tools = (
            usage.get("server_tool_use")
            if isinstance(usage, dict)
            else getattr(usage, "server_tool_use", None)
        )
        searches = (
            tools.get("web_search_requests")
            if isinstance(tools, dict)
            else getattr(tools, "web_search_requests", None)
        )
        return cls(
            input_tokens=get("input_tokens"),
            output_tokens=get("output_tokens"),
            cache_read_tokens=get("cache_read_input_tokens"),
            cache_write_tokens=get("cache_creation_input_tokens"),
            web_searches=int(searches or 0),
        )


def cost_usd(model: str, usage: Usage, batch: bool = False) -> float:
    """What a call cost, in dollars, rounded to a hundredth of a cent."""
    if model not in PRICES:
        raise ValueError(f"No price written down for {model}")
    p_in, p_out, p_read, p_write = PRICES[model]
    total = (
        usage.input_tokens * p_in
        + usage.output_tokens * p_out
        + usage.cache_read_tokens * p_read
        + usage.cache_write_tokens * p_write
    ) / 1_000_000
    if batch:
        total *= BATCH_DISCOUNT
    total += usage.web_searches * SEARCH_USD  # never discounted
    return round(total, 4)


def estimate_usd(model: str, input_tokens: int, max_output_tokens: int, batch: bool = False) -> float:
    """The most a call can cost: all its input, plus output up to its limit. Used to reserve."""
    return cost_usd(model, Usage(input_tokens=input_tokens, output_tokens=max_output_tokens), batch)


def guarded_call(
    db,
    *,
    owner_id: str,
    purpose: str,
    label: str,
    model: str,
    estimate: float,
    call: Callable[[], tuple[Any, Usage]],
    file_id: str | None = None,
    batch: bool = False,
    on_reserved: Callable[[str], None] | None = None,
) -> Any:
    """Reserves, calls, settles. Raises CapReached before spending anything if it won't fit.

    `call` makes the Claude request and returns (result, Usage). If it raises, the row is settled
    as failed (with the usage the exception carries, if any) and the error is raised again.
    """
    if purpose not in PURPOSES:
        raise ValueError(f"Unknown purpose {purpose}")
    usage_id = db.reserve_ai(owner_id, purpose, label[:200], file_id, model, batch, round(estimate, 4))
    if on_reserved:
        on_reserved(usage_id)
    try:
        result, usage = call()
    except Exception as err:
        used = getattr(err, "usage", None)
        used = used if isinstance(used, Usage) else Usage()
        db.settle_ai(usage_id, "failed", used, cost_usd(model, used, batch), "The AI step didn't finish.")
        raise
    db.settle_ai(usage_id, "done", usage, cost_usd(model, usage, batch), None)
    return result
