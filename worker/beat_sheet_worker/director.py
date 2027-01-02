"""The creative director's Claude calls.

The web app's agent (web/src/agents/creativeDirectorAgent.ts) writes each request and checks each
answer. This only makes the call, because the API key and the monthly cap live here: it reserves the
most the call should cost, attaches pictures the request names, sends it, and leaves the answer on the
job's row. The model, effort and limits are set here, not by the request.

Key art's frames are also kept here at full quality, measured for sharpness and faces, since this is where
the original video is opened. Ones out of focus aren't sent to Claude.

Pictures come from the owner's own files: frames of the safe shots at times the web app names, or an
inspiration file. An inspiration video's shots are measured with the same tool as an episode's.

Kept free of Modal imports so it can be tested with a fake database and a fake Claude.
"""

import base64
import json
import tempfile
from collections.abc import Callable
from pathlib import Path
from statistics import median
from typing import Any

from beat_sheet_worker.claude import CAP_MESSAGE, MODEL, NotUsable, claude_problem
from beat_sheet_worker.first_cut import STOP_MESSAGES
from beat_sheet_worker.key_art import frame_path
from beat_sheet_worker.usage import SEARCH_USD, CapReached, Usage, estimate_usd, guarded_call

EFFORT = "medium"
KINDS = ("trope", "research", "inspo", "variants", "frames", "captions")
MAX_TOKENS = 32_000
MAX_TEXT = 200_000
MAX_SEARCHES = 5
MAX_FETCHES = 1
MAX_FRAMES = 60
MAX_RESUMES = 4
INSPO_FRAMES = 12
MAX_SOURCES = 20
# Tokens, for the reserve. What the pages add is measured afterwards; these are generous guesses.
FRAME_TOKENS = 600
SEARCH_TOKENS = 20_000
FETCH_TOKENS = 20_000
ALLOWANCE = 2_000

LABEL = {
    "trope": "naming the trope",
    "research": "trend research",
    "inspo": "reading the inspiration",
    "variants": "A, B and C cuts",
    "frames": "looking at frames for key art",
    "captions": "captions",
}


class BadRequest(Exception):
    """The request isn't one this worker will make."""


def check_request(raw: Any) -> dict:
    """The request with every limit applied, or BadRequest."""
    if not isinstance(raw, dict) or raw.get("kind") not in KINDS:
        raise BadRequest("unknown kind")
    for key in ("system", "prompt"):
        if not isinstance(raw.get(key), str) or not 0 < len(raw[key]) <= MAX_TEXT:
            raise BadRequest(f"bad {key}")
    if not isinstance(raw.get("schema"), dict):
        raise BadRequest("bad schema")

    def whole(name: str, most: int) -> int:
        v = raw.get(name, 0)
        if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= most:
            raise BadRequest(f"bad {name}")
        return v

    frames = raw.get("frames") or []
    if not isinstance(frames, list) or len(frames) > MAX_FRAMES:
        raise BadRequest("bad frames")
    clean = []
    for f in frames:
        at = f.get("at") if isinstance(f, dict) else None
        if isinstance(at, bool) or not isinstance(at, int | float) or not 0 <= at <= 86_400:
            raise BadRequest("bad frames")
        clean.append(
            {
                "file": str(f.get("file")),
                "at": float(at),
                "label": str(f.get("label"))[:80],
                "still": f.get("still") is True,
            }
        )
    max_tokens = whole("maxTokens", MAX_TOKENS)
    if max_tokens < 1_000:
        raise BadRequest("bad maxTokens")
    return {
        "kind": raw["kind"],
        "system": raw["system"],
        "prompt": raw["prompt"],
        "schema": raw["schema"],
        "max_tokens": max_tokens,
        "searches": whole("searches", MAX_SEARCHES),
        "fetches": whole("fetches", MAX_FETCHES),
        "frames": clean,
        "inspo_file": str(raw["inspoFile"]) if raw.get("inspoFile") else None,
    }


def rhythm(found: dict) -> dict:
    """What an inspiration video's cuts measure: how long its shots run and how fast it opens."""
    shots = found.get("shots") or []
    lengths = [s["end"] - s["start"] for s in shots]
    if not lengths:
        raise NotUsable("The inspiration video has no shots to measure.", Usage())
    return {
        "durationSec": round(float(found.get("duration") or shots[-1]["end"]), 2),
        "shots": len(shots),
        "averageShotSec": round(sum(lengths) / len(lengths), 2),
        "medianShotSec": round(median(lengths), 2),
        "shortestShotSec": round(min(lengths), 2),
        "longestShotSec": round(max(lengths), 2),
        "firstCutSec": round(shots[0]["end"], 2) if len(shots) > 1 else None,
        "cutsInFirst3Sec": sum(1 for s in shots[1:] if s["start"] <= 3),
    }


def _own_file(db, file_id: str, owner_id: str, kind: str) -> dict:
    """A ready file of this owner's, of this kind. Anything else stops the job."""
    file = db.file(file_id)
    if (
        not file
        or file.get("owner_id") != owner_id
        or file.get("kind") != kind
        or file.get("status") != "ready"
        or file.get("deleted_at")
    ):
        raise NotUsable("A file this needs isn't in the Library any more.", Usage())
    return file


def _picture(data: bytes) -> dict:
    encoded = base64.b64encode(data).decode()
    return {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": encoded}}


def gather(
    db, owner_id: str, req: dict, find_shots: Callable, grab: Callable
) -> tuple[list[dict], dict | None]:
    """The pictures this request asked for, labelled, and an inspiration video's measured rhythm."""
    content: list[dict] = []
    measured = None
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        sources: dict[str, Path] = {}
        for i, f in enumerate(req["frames"]):
            if f["file"] not in sources:
                file = _own_file(db, f["file"], owner_id, "episode")
                # The small copy is enough to judge a frame, and much quicker to fetch.
                path = file.get("preview_path") if file.get("preview_status") == "done" else None
                sources[f["file"]] = db.download(
                    path or file["storage_path"], folder / f"video{len(sources)}"
                )
            jpeg = grab(sources[f["file"]], f["at"], folder / f"frame{i}.jpg")
            content += [{"type": "text", "text": f["label"]}, _picture(jpeg.read_bytes())]
        if req["inspo_file"]:
            file = _own_file(db, req["inspo_file"], owner_id, "inspo")
            src = db.download(file["storage_path"], folder / "inspo")
            if str(file.get("mime_type") or "").startswith("video/"):
                found = find_shots(src)
                measured = rhythm(found)
                shots = found["shots"]
                step = max(1, -(-len(shots) // INSPO_FRAMES))
                for i, s in enumerate(shots[::step]):
                    jpeg = grab(src, (s["start"] + s["end"]) / 2, folder / f"inspo{i}.jpg")
                    content += [
                        {"type": "text", "text": f"At {s['start']:.1f} s"},
                        _picture(jpeg.read_bytes()),
                    ]
            else:
                content.append(_picture(grab(src, 0, folder / "inspo.jpg").read_bytes()))
    return content, measured


def gather_key_art(db, owner_id: str, req: dict, shrink: Callable, keep: Callable) -> tuple[list[dict], dict]:
    """Every frame measured, and each episode frame kept at full quality (the originals, not the small
    copies). Returns the sharp ones for Claude, labelled, and the measurements in the order asked."""
    content: list[dict] = []
    measured: list[dict] = []
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        sources: dict[str, Path] = {}
        for i, f in enumerate(req["frames"]):
            if f["file"] not in sources:
                file = _own_file(db, f["file"], owner_id, "still" if f["still"] else "episode")
                sources[f["file"]] = db.download(file["storage_path"], folder / f"source{len(sources)}")
            src = sources[f["file"]]
            full, found = keep(src, None if f["still"] else f["at"], folder / f"full{i}.jpg")
            measured.append(found)
            if found["blurry"]:
                continue
            if not f["still"]:
                db.upload(frame_path(owner_id, f["file"], f["at"]), full, "image/jpeg")
            small = shrink(full, folder / f"small{i}.jpg")
            content += [{"type": "text", "text": f["label"]}, _picture(small.read_bytes())]
            full.unlink(missing_ok=True)
    return content, {"frames": measured}


def build(req: dict, pictures: list[dict], measured: dict | None) -> dict:
    """The Messages API request."""
    content = list(pictures)
    if measured:
        content.append({"type": "text", "text": f"Measured from the video: {json.dumps(measured)}"})
    content.append({"type": "text", "text": req["prompt"]})
    out = {
        "model": MODEL,
        "max_tokens": req["max_tokens"],
        "system": req["system"],
        "messages": [{"role": "user", "content": content}],
        "output_config": {
            "effort": EFFORT,
            "format": {"type": "json_schema", "schema": req["schema"]},
        },
    }
    tools = []
    if req["searches"]:
        tools.append({"type": "web_search_20260318", "name": "web_search", "max_uses": req["searches"]})
    if req["fetches"]:
        tools.append(
            {
                "type": "web_fetch_20260318",
                "name": "web_fetch",
                "max_uses": req["fetches"],
                "max_content_tokens": FETCH_TOKENS,
            }
        )
    if tools:
        out["tools"] = tools
    return out


def reserve_usd(req: dict, pictures: list[dict]) -> float:
    """The most this request should cost: its text at three characters a token, its pictures, a
    generous guess at what the web adds, the full answer, and the searches' own price."""
    frames = sum(1 for p in pictures if p["type"] == "image")
    tokens = (
        (len(req["system"]) + len(req["prompt"]) + len(json.dumps(req["schema"]))) // 3
        + frames * FRAME_TOKENS
        + req["searches"] * SEARCH_TOKENS
        + req["fetches"] * FETCH_TOKENS
        + ALLOWANCE
    )
    return estimate_usd(MODEL, tokens, req["max_tokens"]) + req["searches"] * SEARCH_USD


def _get(obj: Any, name: str) -> Any:
    return obj.get(name) if isinstance(obj, dict) else getattr(obj, name, None)


def sources_of(content: list) -> list[dict]:
    """The web pages Claude was shown, once each, to credit beside what it wrote."""
    out: dict[str, dict] = {}
    for block in content:
        kind, body = _get(block, "type"), _get(block, "content")
        if kind == "web_search_tool_result" and isinstance(body, list):
            found = [(_get(r, "url"), _get(r, "title")) for r in body]
        elif kind == "web_fetch_tool_result":
            found = [(_get(body, "url"), None)]
        else:
            continue
        for url, title in found:
            if isinstance(url, str) and url.startswith(("https://", "http://")) and len(url) <= 500:
                out.setdefault(url, {"url": url, "title": str(title or url)[:200]})
    return list(out.values())[:MAX_SOURCES]


def ask_claude(client, request: dict) -> tuple[dict, Usage]:
    """Sends the request, carrying on when a long search pauses. Returns {"data", "sources"}."""
    usage = Usage()
    messages = list(request["messages"])
    seen: list = []
    for _ in range(MAX_RESUMES + 1):
        try:
            with client.messages.stream(**{**request, "messages": messages}) as stream:
                message = stream.get_final_message()
        except Exception as err:
            if usage == Usage():
                raise
            # Earlier parts of this answer were paid for, so they go on the ledger.
            raise NotUsable("Claude stopped part way. Try again in a minute.", usage) from err
        usage += Usage.from_response(message.usage)
        seen += message.content
        if message.stop_reason != "pause_turn":
            break
        messages = [*messages, {"role": "assistant", "content": message.content}]
    if message.stop_reason != "end_turn":
        raise NotUsable(STOP_MESSAGES.get(message.stop_reason, "Claude stopped early. Try again."), usage)
    text = next((b.text for b in reversed(message.content) if _get(b, "type") == "text"), None)
    try:
        data = json.loads(text or "")
    except ValueError as err:
        raise NotUsable("Claude's answer couldn't be read. Try again.", usage) from err
    if not isinstance(data, dict):
        raise NotUsable("Claude's answer couldn't be read. Try again.", usage)
    return {"data": data, "sources": sources_of(seen)}, usage


def _grab(src: Path, at: float, dst: Path) -> Path:
    from beat_sheet_worker.shot_notes import grab_frame

    return grab_frame(src, at, dst)


def _keep(src: Path, at: float | None, dst: Path) -> tuple[Path, dict]:
    from beat_sheet_worker.key_art import keep_frame

    return keep_frame(src, at, dst)


def _shrink(src: Path, dst: Path) -> Path:
    from beat_sheet_worker.key_art import shrink

    return shrink(src, dst)


def _find_shots(src: Path) -> dict:
    from beat_sheet_worker.shots import find_shots

    return find_shots(src)


def run_director(
    db,
    job_id: str,
    raw: Any,
    client,
    ask: Callable = ask_claude,
    find_shots: Callable = _find_shots,
    grab: Callable = _grab,
    keep: Callable = _keep,
    shrink: Callable = _shrink,
) -> str:
    """Runs one job. Returns answered, failed, capped or skipped."""
    job = db.director_job(job_id)
    if not job or job.get("status") != "working":
        return "skipped"
    save = lambda fields: db.save_director_job(job_id, fields)  # noqa: E731
    try:
        req = check_request(raw)
        if req["kind"] != job["kind"]:
            raise BadRequest("the job is for something else")
    except BadRequest:
        save({"status": "failed", "error": "The app and the worker don't match. Redeploy the worker."})
        return "failed"
    try:
        if req["kind"] == "frames":
            pictures, measured = gather_key_art(db, job["owner_id"], req, shrink, keep)
            if req["frames"] and not pictures:
                save({"status": "answered", "answer": {"data": {"frames": []}, "measured": measured}})
                return "answered"
        else:
            pictures, measured = gather(db, job["owner_id"], req, find_shots, grab)
        request = build(req, pictures, measured if req["inspo_file"] else None)
        answer = guarded_call(
            db,
            owner_id=job["owner_id"],
            purpose="creative_help",
            label=f"Creative director: {LABEL[req['kind']]}",
            model=MODEL,
            estimate=reserve_usd(req, request["messages"][0]["content"]),
            call=lambda: ask(client, request),
            on_reserved=lambda uid: save({"usage_id": uid}),
        )
    except CapReached:
        save({"status": "failed", "error": CAP_MESSAGE})
        return "capped"
    except NotUsable as err:
        save({"status": "failed", "error": str(err)})
        return "failed"
    except Exception as err:
        why = claude_problem(err, "Couldn't finish this step with Claude. Try again in a minute.")
        save({"status": "failed", "error": why})
        raise
    save({"status": "answered", "answer": {**answer, "measured": measured}})
    return "answered"
