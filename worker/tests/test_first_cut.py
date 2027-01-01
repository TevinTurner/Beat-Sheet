"""Pick an angle and the first cut: the shot pool's spoiler rules, what Claude sees, checking its
answers, fitting to the beats, and both runs, with a fake database and a fake Claude."""

from beat_sheet_worker import first_cut as fc
from beat_sheet_worker.usage import Usage

SHOTS = {
    "duration": 20.0,
    "shots": [
        {"start": 0.0, "end": 4.0},
        {"start": 4.0, "end": 8.0},
        {"start": 8.0, "end": 12.0},
        {"start": 12.0, "end": 16.0},
        {"start": 16.0, "end": 20.0},
    ],
}


def note(i, charge=3, reveals=False, why="", line_text=None, checked=True):
    s = SHOTS["shots"][i - 1]
    return {
        "shot": f"sh{i}",
        "start": s["start"],
        "end": s["end"],
        "checked": checked,
        "characters": ["the woman in the red coat"],
        "action": f"action {i}",
        "line_text": line_text,
        "charge": charge,
        "reveals": reveals,
        "why": why,
    }


NOTES = {
    "shots": [
        note(1, charge=3, line_text="This isn't mine."),
        note(2, charge=5),
        note(3, charge=4),
        note(4, charge=4, reveals=True, why="SECRET flashback"),
        note(5, charge=5),
    ],
    "beats": [
        {"kind": "setup", "shot": "sh1", "at": 0.0, "summary": "Maya finds a key."},
        {"kind": "turn", "shot": "sh4", "at": 12.0, "summary": "SECRET: Jonah was in the car."},
        {"kind": "ending", "shot": "sh5", "at": 16.0, "summary": "SECRET: the roof."},
    ],
    "ending_at": 16.0,
    "strong_lines": [
        {"line": "d1", "at": 1.0, "text": "This isn't mine."},
        {"line": "d9", "at": 17.0, "text": "SECRET line"},
    ],
}
SONG = {"bpm": 120, "beats": [round(0.5 * i, 3) for i in range(80)], "downbeats": [0.0, 2.0]}


def ctx(reveal="episode", mode="teaser", notes=NOTES, song=SONG, angle="Tension"):
    return {
        "cut": {
            "id": "c1",
            "owner_id": "o1",
            "title": "Teaser · Episode 1",
            "mode": mode,
            "reveal": reveal,
            "angle": angle,
            "song_file_id": "song" if song else None,
        },
        "parts": [
            {"episode": {"number": 1, "title": "The Key"}, "file_id": "v1", "shots": SHOTS, "notes": notes}
        ],
        "song": song,
    }


def safe_ids(pool):
    return [c["id"] for c in pool if c["safe"]]


def test_pool_holds_back_reveals_and_everything_from_the_spoiler_point():
    pool = fc.build_pool(ctx("episode"))
    assert safe_ids(pool) == ["1.sh1", "1.sh2", "1.sh3"]
    # The trailer's series set-up allows up to the ending, but never a shot that gives something away.
    pool = fc.build_pool(ctx("setup"))
    assert safe_ids(pool) == ["1.sh1", "1.sh2", "1.sh3"]
    assert [c["why_out"] for c in pool if not c["safe"]] == [
        "SECRET flashback",
        "Past the point this cut may reveal.",
    ]


def test_pool_guards_forward_by_time_and_holds_unchecked_shots():
    notes = {**NOTES, "shots": [*NOTES["shots"][:3], note(4, charge=2), note(5, charge=5)], "beats": []}
    notes["ending_at"] = None
    notes["shots"][1] = note(2, charge=5, checked=False)
    # No beat or ending to hold back from: only the unchecked sh2 is out.
    assert safe_ids(fc.build_pool(ctx(notes=notes))) == ["1.sh1", "1.sh3", "1.sh4", "1.sh5"]
    # Shots found again since the notes were made (times moved) are held back.
    moved = {**NOTES, "shots": [{**n, "start": n["start"] + 1} for n in NOTES["shots"]]}
    assert safe_ids(fc.build_pool(ctx(notes=moved))) == []


def test_without_notes_the_last_quarter_is_the_ending():
    pool = fc.build_pool(ctx(notes=None))
    assert safe_ids(pool) == ["1.sh1", "1.sh2", "1.sh3", "1.sh4"]
    assert pool[-1]["why_out"].startswith("Held back as the ending")


def test_claude_only_sees_safe_material():
    c = ctx("episode")
    text = fc.render_material(c, fc.build_pool(c))
    assert "SECRET" not in text
    assert "[1.sh4]" not in text and "[1.sh5]" not in text
    assert "[1.sh1]" in text and 'Line: "This isn\'t mine."' in text
    assert "Maya finds a key." in text and "This isn't mine." in text
    assert "SECRET" not in fc.angles_request(c, fc.build_pool(c), SONG)["messages"][0]["content"]
    req = fc.picks_request(c, fc.build_pool(c), SONG)
    assert (
        "The angle: Tension" in req["messages"][0]["content"] and "120 BPM" in req["messages"][0]["content"]
    )
    assert req["output_config"]["effort"] == "medium"


def test_answers_are_checked():
    assert fc.clean_angles(
        {"angles": [{"title": "Tension", "line": "Open on the key."}, {"title": ""}, "x"]}
    ) == [{"title": "Tension", "line": "Open on the key."}]
    pool = fc.build_pool(ctx())
    picks = fc.clean_picks(
        {
            "shots": [
                {"id": "1.sh4", "sound": "song"},  # held back
                {"id": "1.sh2", "sound": "both"},
                {"id": "1.sh2", "sound": "song"},  # twice
                {"id": "9.sh1", "sound": "song"},  # made up
                {"id": "1.sh1", "sound": "loud"},
            ]
        },
        pool,
    )
    assert [(p["cand"]["id"], p["sound"]) for p in picks] == [("1.sh2", "both"), ("1.sh1", "song")]


def test_plain_picks_end_on_the_strongest_shot_in_story_order():
    picks = fc.plain_picks(fc.build_pool(ctx()), "teaser")
    assert [p["cand"]["id"] for p in picks] == ["1.sh1", "1.sh3", "1.sh2"]
    assert picks[0]["sound"] == "both"  # it has a line


def test_fit_lands_every_cut_on_a_beat_and_holds_the_last_shot():
    pool = fc.build_pool(ctx())
    picks = fc.plain_picks(pool, "teaser")
    made = fc.fit(picks, "teaser", SONG)
    assert made["songStart"] == 0.0 and made["v"] == 1
    t = 0.0
    for item in made["items"]:
        t += item["out"] - item["in"]
        assert abs(round(t / 0.5) * 0.5 - t) < 1e-6  # every cut on a beat
        assert item["out"] - item["in"] <= 4.0
    assert [i["shot"] for i in made["items"]] == ["sh1", "sh3", "sh2"]
    assert made["items"][-1]["out"] - made["items"][-1]["in"] == 4.0  # held: twice the usual
    assert made["items"][0]["sound"] == "both"


def test_fit_without_a_song_uses_clip_sound_and_stays_under_the_maximum():
    many = [{"cand": c, "sound": "song"} for c in fc.build_pool(ctx(notes=None)) if c["safe"]] * 10
    made = fc.fit(many, "promo", None)
    assert made["songStart"] == 0 and all(i["sound"] == "clip" for i in made["items"])
    assert fc.cut_length(made) <= fc.MODES["promo"]["max"]


class FakeDB:
    def __init__(self, c):
        self.c = c
        self.saved = {}
        self.versions = []
        self.ledger = []

    def cut_context(self, cut_id):
        return self.c

    def save_cut_job(self, cut_id, fields):
        self.saved.update(fields)

    def add_cut_version(self, cut_id, owner_id, made_by, cut):
        self.versions.append((made_by, cut))
        return len(self.versions) + 1

    def latest_cut_version(self, cut_id):
        return {"number": len(self.versions) + 1, "cut": self.versions[-1][1]} if self.versions else None

    def reserve_ai(self, owner_id, purpose, label, file_id, model, batch, estimate):
        self.ledger.append(("reserve", purpose, label, estimate))
        return "u1"

    def settle_ai(self, usage_id, status, usage, cost, error):
        self.ledger.append(("settle", status))


class FakeClient:
    class messages:  # noqa: N801
        @staticmethod
        def count_tokens(**_):
            raise RuntimeError("offline")


def test_angles_run_saves_the_checked_angles():
    db = FakeDB(ctx())
    ask = lambda client, req: ({"angles": [{"title": "Tension", "line": "Open on the key."}]}, Usage(100, 50))  # noqa: E731
    assert fc.run_angles(db, "c1", FakeClient, ask=ask) == "done"
    assert db.saved["angles"] == [{"title": "Tension", "line": "Open on the key."}]
    assert db.saved["job_status"] == "done" and db.saved["job_usage_id"] == "u1"
    assert db.ledger[0][1] == "creative_help" and db.ledger[-1] == ("settle", "done")


def test_first_cut_with_ai_saves_a_version_of_only_safe_shots():
    db = FakeDB(ctx())
    ask = lambda client, req: (  # noqa: E731
        {"shots": [{"id": "1.sh5", "sound": "song", "why": ""}, {"id": "1.sh2", "sound": "song", "why": ""}]},
        Usage(100, 50),
    )
    assert fc.run_first_cut(db, "c1", FakeClient, ai=True, ask=ask) == "done"
    made_by, cut = db.versions[0]
    assert made_by == "first_cut" and [i["shot"] for i in cut["items"]] == ["sh2"]


def test_first_cut_without_ai_needs_no_notes_or_claude():
    db = FakeDB(ctx(notes=None))
    assert fc.run_first_cut(db, "c1", None, ai=False) == "done"
    assert db.ledger == [] and db.versions and db.saved["job_status"] == "done"


def test_problems_are_reported_in_plain_words():
    db = FakeDB(ctx(notes=None))
    assert fc.run_angles(db, "c1", FakeClient) == "failed"
    assert "hasn't been read by the AI yet" in db.saved["job_error"]
    db = FakeDB({**ctx(), "song": {"beats": []}})
    assert fc.run_first_cut(db, "c1", None, ai=False) == "failed"
    assert "beats haven't been found" in db.saved["job_error"]


def test_a_shot_running_into_the_ending_is_cut_off_where_it_starts():
    # The real test episode: 15.166 s, so the ending starts at 11.375; sh4 runs 9.875 to 12.667.
    shots = {
        "duration": 15.166,
        "shots": [
            {"start": 0, "end": 6.375},
            {"start": 6.375, "end": 7.917},
            {"start": 7.917, "end": 9.875},
            {"start": 9.875, "end": 12.667},
            {"start": 12.667, "end": 15.166},
        ],
    }
    c = ctx(notes=None)
    c["parts"][0]["shots"] = shots
    pool = fc.build_pool(c)
    assert [(x["sid"], x["end"]) for x in pool if x["safe"]] == [
        ("sh1", 6.375),
        ("sh2", 7.917),
        ("sh3", 9.875),
        ("sh4", 11.375),
    ]
    song = {
        "beats": [0.3, 1, 1.7, 2.4, 3.12, 3.8, 4.5, 5.2, 5.9, 6.58, 7.3, 7.98, 8.68, 9.38],
        "downbeats": [0.3],
    }
    made = fc.fit(fc.plain_picks(pool, "teaser"), "teaser", song)
    assert made["items"] and all(i["out"] <= 11.375 for i in made["items"])
    # A sliver before the ending is too short to see, so it's held back whole.
    shots["shots"][3] = {"start": 11.3, "end": 12.667}
    assert not fc.build_pool(c)[3]["safe"]


def test_the_pool_is_saved_with_each_cut_for_the_beat_sheet():
    db = FakeDB(ctx())
    fc.run_first_cut(db, "c1", None, ai=False)
    pool = db.saved["pool"]
    assert [p["shot"] for p in pool if p["safe"]] == ["sh1", "sh2", "sh3"]
    held = next(p for p in pool if p["shot"] == "sh4")
    assert held["why"] == "SECRET flashback" and held["file"] == "v1" and held["action"] == "action 4"


def test_another_take_tells_claude_what_the_current_cut_used():
    db = FakeDB(ctx())
    fc.run_first_cut(db, "c1", None, ai=False)
    seen = {}

    def ask(client, req):
        seen["content"] = req["messages"][0]["content"]
        return {"shots": [{"id": "1.sh3", "sound": "song", "why": ""}]}, Usage(10, 10)

    assert fc.run_first_cut(db, "c1", FakeClient, ai=True, ask=ask, take=True) == "done"
    assert "This is another take" in seen["content"] and "1.sh2" in seen["content"]
    assert db.versions[-1][0] == "take" and db.saved["job"] == "take"


def test_a_plain_take_shakes_up_the_choice():
    shots = {"duration": 60.0, "shots": [{"start": float(i), "end": float(i + 1)} for i in range(60)]}
    c = ctx(notes=None)
    c["parts"][0]["shots"] = shots
    pool = fc.build_pool(c)
    first = [p["cand"]["id"] for p in fc.plain_picks(pool, "montage")]
    other = [p["cand"]["id"] for p in fc.plain_picks(pool, "montage", variant=3)]
    assert first != other and len(set(other)) == len(other)


def long_episode(seconds=3.0, count=80):
    """Safe shots all the same length, the most charged ones in the second half."""
    shots = [{"start": i * seconds, "end": (i + 1) * seconds} for i in range(count)]
    notes = {
        "shots": [
            {**note(1, charge=5 if 35 <= i < 70 else 2), "shot": f"sh{i + 1}", **s}
            for i, s in enumerate(shots)
        ],
        "beats": [],
        "ending_at": shots[75]["start"],
    }
    c = ctx(notes=notes, mode="scene_cut_120s")
    c["parts"][0]["shots"] = {"duration": shots[-1]["end"], "shots": shots}
    return c


def test_a_scene_cut_is_one_stretch_in_story_order():
    pool = fc.build_pool(long_episode())
    for variant in (0, 1, 2):
        sids = [int(p["cand"]["sid"][2:]) for p in fc.plain_picks(pool, "scene_cut_120s", variant)]
        assert sids == list(range(sids[0], sids[0] + len(sids)))
    assert int(fc.plain_picks(pool, "scene_cut_120s")[0]["cand"]["sid"][2:]) >= 35  # the charged part


def test_claudes_picks_for_a_scene_cut_go_back_into_story_order():
    db = FakeDB(long_episode())

    def ask(client, req):
        return {"shots": [{"id": f"1.sh{n}", "sound": "song", "why": ""} for n in (9, 3, 6)]}, Usage(10, 10)

    assert fc.run_first_cut(db, "c1", FakeClient, ai=True, ask=ask) == "done"
    assert [i["shot"] for i in db.versions[-1][1]["items"]] == ["sh3", "sh6", "sh9"]


def test_every_format_cuts_within_its_length_and_never_shows_the_ending():
    assert set(fc.MODES) == set(fc.MODE_LABEL) == set(fc.MODE_SHAPE)
    c = long_episode()
    ending = c["parts"][0]["notes"]["ending_at"]
    for mode, m in fc.MODES.items():
        for reveal in ("episode", "setup"):
            c["cut"].update(mode=mode, reveal=reveal)
            for song in (None, {"bpm": 120, "beats": [round(0.5 * i, 3) for i in range(400)]}):
                made = fc.fit(fc.plain_picks(fc.build_pool(c), mode), mode, song)
                assert m["min"] <= fc.cut_length(made) <= m["max"], (mode, fc.cut_length(made))
                assert all(i["out"] <= ending for i in made["items"])


def part_with(notes=NOTES, marks=None):
    return {"episode": {"number": 1}, "file_id": "v1", "shots": SHOTS, "notes": notes, "marks": marks}


def test_a_shot_running_into_the_cutoff_is_trimmed_to_its_safe_part():
    # The owner's ending at 14.0 cuts sh4 (12-16) back to 12-14; their show lets it in.
    pool = fc.episode_pool(
        part_with(marks={"ending_at": 14.0, "turn_at": None, "shots": {"sh4": "show"}}), "setup"
    )
    sh4 = next(c for c in pool if c["sid"] == "sh4")
    assert sh4["safe"] and sh4["end"] == 14.0
    assert not next(c for c in pool if c["sid"] == "sh5")["safe"]


def test_the_owners_calls_win_over_the_ais_but_never_past_the_cutoff():
    marks = {"turn_at": None, "ending_at": None, "shots": {"sh2": "hide", "sh4": "show", "sh5": "show"}}
    pool = fc.episode_pool(part_with(marks=marks), "episode")
    by = {c["sid"]: c for c in pool}
    assert by["sh2"]["why_out"] == "You kept it out."
    # The AI's turn is at 12.0: sh4 and sh5 start there, so "show" can't let them in.
    assert not by["sh4"]["safe"] and not by["sh5"]["safe"]
    # Moving the turn later lets the owner's sh4 in, trimmed at the ending (16.0).
    marks["turn_at"] = 20.0
    by = {c["sid"]: c for c in fc.episode_pool(part_with(marks=marks), "episode")}
    assert by["sh4"]["safe"] and by["sh4"]["end"] == 16.0 and not by["sh5"]["safe"]


def test_marks_work_before_the_ai_has_read_the_episode():
    by = {c["sid"]: c for c in fc.episode_pool(part_with(notes=None, marks={"ending_at": 18.0}), "setup")}
    assert by["sh5"]["safe"] and by["sh5"]["end"] == 18.0
    assert fc.spoiler_points(part_with(notes=None)) == (None, 15.0)
