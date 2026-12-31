"""The setup check, with fake Claude and Supabase answers: no key, no network, no cost."""

from types import SimpleNamespace

import anthropic
import httpx
import httpx2

from beat_sheet_worker.setup_check import READING_MODEL, check_claude, check_setup, check_supabase, report

SECRET = "s" * 40
ENV = {
    "SUPABASE_URL": "https://example.supabase.co",
    "SUPABASE_SECRET_KEY": "sb_secret_fake",
    "ANTHROPIC_API_KEY": "sk-ant-fake",
    "WORKER_SHARED_SECRET": SECRET,
}


def fake_client(result):
    """A stand-in for anthropic.Anthropic whose models.retrieve returns or raises `result`."""

    def retrieve(model_id):
        assert model_id == READING_MODEL
        if isinstance(result, Exception):
            raise result
        return result

    return lambda **kwargs: SimpleNamespace(models=SimpleNamespace(retrieve=retrieve))


def status_error(cls, code):
    res = httpx2.Response(code, request=httpx2.Request("GET", "https://api.anthropic.com/v1/models"))
    return cls("refused", response=res, body=None)


def test_claude_ok_names_the_model():
    answer = check_claude("k", fake_client(SimpleNamespace(display_name="Claude Opus 5.6")))
    assert answer == "ok: the key works and can use Claude Opus 5.6."


def test_claude_failures_say_what_to_do():
    assert "refused the key" in check_claude(
        "k", fake_client(status_error(anthropic.AuthenticationError, 401))
    )
    assert "workspace" in check_claude("k", fake_client(status_error(anthropic.PermissionDeniedError, 403)))
    assert READING_MODEL in check_claude("k", fake_client(status_error(anthropic.NotFoundError, 404)))
    assert "(529)" in check_claude("k", fake_client(status_error(anthropic.APIStatusError, 529)))
    down = anthropic.APIConnectionError(request=httpx2.Request("GET", "https://api.anthropic.com"))
    assert "couldn't reach Claude" in check_claude("k", fake_client(down))


def test_supabase_answers():
    def get(code):
        return lambda *a, **k: SimpleNamespace(status_code=code)

    assert check_supabase("https://x.co/", "k", get(200)).startswith("ok")
    assert "refused the key" in check_supabase("https://x.co", "k", get(401))
    assert "migration" in check_supabase("https://x.co", "k", get(404))

    def down(*a, **k):
        raise httpx.ConnectError("no")

    assert "couldn't reach" in check_supabase("https://x.co", "k", down)


def test_check_setup_all_good_and_never_prints_values():
    results = check_setup(ENV, claude=lambda k: "ok: fine", supabase=lambda u, k: "ok: fine")
    text = report(results)
    assert text.endswith("All set.")
    for value in ENV.values():
        assert value not in text


def test_missing_secrets_skip_the_checks_that_need_them():
    calls = []
    env = {**ENV, "ANTHROPIC_API_KEY": " ", "WORKER_SHARED_SECRET": "short"}
    results = check_setup(env, claude=lambda k: calls.append(k), supabase=lambda u, k: "ok: fine")
    assert calls == []
    assert results["ANTHROPIC_API_KEY"] == "FAIL: missing"
    assert "Claude" not in results
    assert results["WORKER_SHARED_SECRET"].startswith("FAIL: too short")
    assert report(results).endswith("Needs attention: ANTHROPIC_API_KEY, WORKER_SHARED_SECRET.")
