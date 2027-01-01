from beat_sheet_worker.security import WORKER_SECRETS, missing_secrets, shared_secret_ok

GOOD = "x" * 40


def test_accepts_the_matching_secret():
    assert shared_secret_ok(GOOD, GOOD)


def test_refuses_a_wrong_or_missing_secret():
    assert not shared_secret_ok("y" * 40, GOOD)
    assert not shared_secret_ok("", GOOD)
    assert not shared_secret_ok(None, GOOD)


def test_refuses_everything_when_the_worker_is_misconfigured():
    assert not shared_secret_ok(GOOD, None)
    assert not shared_secret_ok("short", "short")


def test_missing_secrets_lists_names_only():
    env = {"SUPABASE_URL": "https://example.supabase.co", "ANTHROPIC_API_KEY": "  "}
    missing = missing_secrets(env)
    assert "SUPABASE_URL" not in missing
    assert "ANTHROPIC_API_KEY" in missing
    assert set(missing) <= set(WORKER_SECRETS)
