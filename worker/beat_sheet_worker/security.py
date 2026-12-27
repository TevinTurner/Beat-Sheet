"""Checks the worker runs before doing any work.

Kept free of Modal imports so it can be tested on its own.
"""

import hmac

# Every secret the worker reads, by name only. Values live in Modal → Secrets, never in the repo.
WORKER_SECRETS = ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "ANTHROPIC_API_KEY", "WORKER_SHARED_SECRET")

MIN_SECRET_LENGTH = 32


def shared_secret_ok(provided: str | None, expected: str | None) -> bool:
    """True only when the caller sent the app's shared secret.

    Compared in constant time so the answer doesn't leak how much matched. A missing
    or too-short expected secret always fails, so a misconfigured worker refuses
    every job instead of accepting them all.
    """
    if not provided or not expected or len(expected) < MIN_SECRET_LENGTH:
        return False
    return hmac.compare_digest(provided.encode(), expected.encode())


def missing_secrets(env: dict[str, str]) -> list[str]:
    """Names of worker secrets that are missing or blank. Never returns values."""
    return [name for name in WORKER_SECRETS if not env.get(name, "").strip()]
