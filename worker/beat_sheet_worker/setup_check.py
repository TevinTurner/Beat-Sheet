"""The setup check: confirms the worker's secrets are in place and work, without spending anything.

Run on your own computer: `modal run -m beat_sheet_worker.app::check_setup`.
It prints names and plain answers only, never a secret's value. The Claude check asks for the
details of the model the script reading will use, which is free. The price check reads Anthropic's
public pricing page and compares it with the prices written in usage.py, so Settings → Usage keeps
matching the Console.

Kept free of Modal imports so it can be tested on its own.
"""

from collections.abc import Callable

from beat_sheet_worker.security import MIN_SECRET_LENGTH, missing_secrets

# The model the script reading (milestone 3) uses.
READING_MODEL = "claude-opus-5-6"


def check_claude(api_key: str, make_client: Callable | None = None) -> str:
    """One free call: does the key work, and can it use the reading model? Returns a plain answer."""
    import anthropic

    client = (make_client or anthropic.Anthropic)(api_key=api_key, max_retries=1, timeout=30)
    try:
        model = client.models.retrieve(READING_MODEL)
    except anthropic.AuthenticationError:
        return "FAIL: Claude refused the key. Make a new one in the Console; save it as ANTHROPIC_API_KEY."
    except anthropic.PermissionDeniedError:
        return (
            "FAIL: the key works but isn't allowed to use Claude. Check the key's workspace in the Console."
        )
    except anthropic.NotFoundError:
        return f"FAIL: the key works but can't see {READING_MODEL}. Check the workspace's model settings."
    except anthropic.APIConnectionError:
        return "FAIL: couldn't reach Claude. Try again in a minute."
    except anthropic.APIStatusError as err:
        return f"FAIL: Claude answered with an error ({err.status_code}). Try again in a minute."
    return f"ok: the key works and can use {getattr(model, 'display_name', None) or READING_MODEL}."


def check_supabase(url: str, secret_key: str, get: Callable | None = None) -> str:
    """Can the worker reach the database, and is the script table there (the milestone 3 migration)?"""
    import httpx

    get = get or httpx.get
    try:
        res = get(
            f"{url.rstrip('/')}/rest/v1/script_readings",
            params={"select": "id", "limit": "1"},
            headers={"apikey": secret_key, "Authorization": f"Bearer {secret_key}"},
            timeout=30,
        )
    except httpx.HTTPError:
        return "FAIL: couldn't reach Supabase. Check SUPABASE_URL."
    if res.status_code in (401, 403):
        return "FAIL: Supabase refused the key. Check SUPABASE_SECRET_KEY."
    if res.status_code == 404:
        return "FAIL: Supabase works, but the script table isn't there yet (the milestone 3 migration)."
    if res.status_code >= 400:
        return f"FAIL: Supabase answered with an error ({res.status_code})."
    return "ok: Supabase works and the script table is there."


def check_setup(
    env: dict[str, str],
    claude: Callable = check_claude,
    supabase: Callable = check_supabase,
    prices: Callable | None = None,
) -> dict:
    """Every check, as {name: answer}. A missing secret skips the checks that need it."""
    missing = set(missing_secrets(env))
    results = {
        name: ("FAIL: missing" if name in missing else "ok: set") for name in sorted(missing_secrets({}))
    }
    shared = env.get("WORKER_SHARED_SECRET", "").strip()
    if shared and len(shared) < MIN_SECRET_LENGTH:
        results["WORKER_SHARED_SECRET"] = f"FAIL: too short (it needs {MIN_SECRET_LENGTH} characters or more)"
    if "ANTHROPIC_API_KEY" not in missing:
        results["Claude"] = claude(env["ANTHROPIC_API_KEY"].strip())
    if not missing & {"SUPABASE_URL", "SUPABASE_SECRET_KEY"}:
        results["Supabase"] = supabase(env["SUPABASE_URL"].strip(), env["SUPABASE_SECRET_KEY"].strip())
    # Anthropic's prices, so Usage keeps matching the Console. Needs no secret.
    results["Prices"] = (prices or check_prices)()
    return results


def report(results: dict) -> str:
    """The printed report: one line per check, then a verdict."""
    width = max(len(k) for k in results)
    lines = [f"  {name.ljust(width)}  {answer}" for name, answer in results.items()]
    failed = [n for n, a in results.items() if a.startswith("FAIL")]
    lines.append("All set." if not failed else f"Needs attention: {', '.join(failed)}.")
    return "\n".join(lines)


def _price_tables(page: str) -> list[tuple[list[str], dict[str, list[str]]]]:
    """Every markdown table on the page, as (header cells, {first cell: row cells})."""
    tables, header, rows = [], None, {}
    for line in page.splitlines() + [""]:
        line = line.strip()
        if line.startswith("|") and line.endswith("|"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            if header is None:
                header = cells
            elif not all(set(c) <= set(":- ") for c in cells):
                rows[cells[0]] = cells
        elif header is not None:
            tables.append((header, rows))
            header, rows = None, {}
    return tables


def _dollars(cell: str) -> float | None:
    import re

    m = re.search(r"\$([0-9]+(?:\.[0-9]+)?)", cell)
    return float(m.group(1)) if m else None


def compare_prices(page: str) -> str:
    """Checks the prices written in usage.py against the text of Anthropic's pricing page."""
    from beat_sheet_worker.usage import BATCH_DISCOUNT, PRICE_PAGE_NAMES, PRICES

    tables = _price_tables(page)
    main = next((rows for head, rows in tables if "Base input tokens" in head), None)
    batch = next((rows for head, rows in tables if "Batch input" in head), None)
    if main is None:
        return "FAIL: couldn't find the price table on Anthropic's pricing page. Check the prices by hand."
    wrong = []
    for model, name in PRICE_PAGE_NAMES.items():
        p_in, p_out, p_read, p_write = PRICES[model]
        row = main.get(name)
        if row is None:
            wrong.append(f"{name} isn't on the page")
            continue
        head = next(h for h, r in tables if r is main)
        found = {col: _dollars(row[i]) for i, col in enumerate(head) if i < len(row)}
        expect = {
            "Base input tokens": p_in,
            "5m cache writes": p_write,
            "Cache hits and refreshes": p_read,
            "Output tokens": p_out,
        }
        for col, want in expect.items():
            if found.get(col) != want:
                wrong.append(f"{name} {col.lower()}: page says ${found.get(col)}, Beat Sheet has ${want}")
        if batch is not None and name in batch:
            b = batch[name]
            if (_dollars(b[1]), _dollars(b[2])) != (p_in * BATCH_DISCOUNT, p_out * BATCH_DISCOUNT):
                wrong.append(f"{name} batch prices changed: page says {b[1]} in, {b[2]} out")
    if wrong:
        return "FAIL: prices changed. Update PRICES in usage.py: " + "; ".join(wrong) + "."
    return "ok: Beat Sheet's prices match Anthropic's pricing page."


def check_prices(get: Callable | None = None) -> str:
    """Reads Anthropic's public pricing page (no key needed) and compares it with usage.py."""
    import httpx

    from beat_sheet_worker.usage import PRICE_PAGE_URL

    get = get or httpx.get
    try:
        res = get(PRICE_PAGE_URL, timeout=30, follow_redirects=True)
    except httpx.HTTPError:
        return "FAIL: couldn't reach Anthropic's pricing page. Try again in a minute."
    if res.status_code >= 400:
        return f"FAIL: Anthropic's pricing page answered with an error ({res.status_code})."
    return compare_prices(res.text)
