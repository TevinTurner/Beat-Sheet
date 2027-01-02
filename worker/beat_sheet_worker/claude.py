"""What every Claude call in the worker shares: the model, the plain-words errors, and small helpers
for reading Claude's JSON answers defensively (anything of the wrong type is ignored)."""

from typing import Any

from beat_sheet_worker.usage import Usage

MODEL = "claude-opus-5-6"
EFFORT = "high"
TEXT_MAX = 240

STOP_MESSAGES = {
    "max_tokens": "The episode was too long to read in one go.",
    "refusal": "Claude declined to read this episode.",
    "schema_enforcement_failed": "Claude's answer didn't come back in the right shape. Try again.",
}
CAP_MESSAGE = "This month's AI cap is reached. Raise it in Settings → Usage, or wait until the 1st."


class NotUsable(Exception):
    """Claude answered, but not with something the app can use. Carries the usage, so it's still billed."""

    def __init__(self, message: str, usage: Usage):
        super().__init__(message)
        self.usage = usage


def claude_problem(err: Exception, otherwise: str) -> str:
    """Why Claude's API refused a request, in plain words the owner can act on, or `otherwise` when
    the error isn't one of Claude's. Claude's own wording stays in the worker's log."""
    import anthropic

    if not isinstance(err, anthropic.APIStatusError):
        return otherwise
    status, said = err.status_code, str(err).lower()
    if status == 401:
        return "Claude refused the Anthropic key saved in Modal. Replace it there, then redeploy the worker."
    if status == 402 or "credit balance" in said:
        return "Your Anthropic account is out of credit. Add some in the Anthropic Console, then try again."
    if "usage limit" in said:
        return "Your Anthropic account has reached its own spending limit. Raise it in the Anthropic Console."
    if status == 400 and "not enabled" in said and ("web search" in said or "web fetch" in said):
        return "Web search or web fetch is off in the Anthropic Console. Turn both on under Capabilities."
    if status == 403:
        return "The Anthropic key saved in Modal isn't allowed to do this. Check it in the Anthropic Console."
    if status == 429 or status >= 500:
        return "Claude is busy right now. Try again in a few minutes."
    return "Claude refused this request. Trying again won't help: it needs a fix in Beat Sheet."


def _short(text: Any, limit: int = TEXT_MAX) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _id(value: Any) -> str | None:
    """An id from Claude's answer, or None if it isn't a string."""
    return value if isinstance(value, str) else None


def _items(value: Any) -> list[dict]:
    """The entries of a list from Claude's answer; anything that isn't a list of objects is ignored."""
    return [x for x in value if isinstance(x, dict)] if isinstance(value, list) else []
