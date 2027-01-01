import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ANGLES_MAX_TOKENS,
  checkCut,
  creativeCeilingUsd,
  cutProblem,
  cutSeconds,
  cutTitle,
  defaultReveal,
  emptyCut,
  jobState,
  MAX_EPISODES,
  MODE_INFO,
  MODES,
  PICKS_MAX_TOKENS,
  readSettings,
  totalShots,
} from "./cuts";

const ep = (number: number, season = 1) => ({ id: `e${season}-${number}`, number, season });

describe("cut titles", () => {
  it("names one episode, a run, a pair, a list and a mix of seasons", () => {
    expect(cutTitle("teaser", [ep(1)])).toBe("Teaser · Episode 1");
    expect(cutTitle("trailer", [ep(3), ep(1), ep(2)])).toBe("Trailer · Episodes 1–3");
    expect(cutTitle("trailer", [ep(1), ep(4)])).toBe("Trailer · Episodes 1 and 4");
    expect(cutTitle("trailer", [ep(1), ep(4), ep(6)])).toBe("Trailer · Episodes 1, 4 and 6");
    expect(cutTitle("trailer", [ep(1, 2), ep(2, 2)])).toBe("Trailer · Season 2, Episodes 1–2");
    expect(cutTitle("trailer", [ep(1, 1), ep(1, 2)])).toBe("Trailer · 2 episodes");
    expect(cutTitle("promo", [ep(3)])).toBe("Episode promo · Episode 3");
  });
});

describe("Set up a cut's form", () => {
  const good = { mode: "teaser", episodeIds: ["a"], songId: null };

  it("fills in the defaults", () => {
    expect(readSettings(good)).toEqual({
      ok: { mode: "teaser", episodeIds: ["a"], songId: null, reveal: "episode", platform: "tiktok" },
    });
    expect(defaultReveal("trailer")).toBe("setup");
  });

  it("says plainly what's missing or not allowed", () => {
    expect(readSettings({ ...good, mode: "vlog" })).toEqual({ error: "Choose what you're making." });
    expect(readSettings({ ...good, episodeIds: [] })).toEqual({ error: "Choose an episode." });
    expect(readSettings({ ...good, episodeIds: ["a", "b"] })).toEqual({
      error: "Only a trailer can use more than one episode.",
    });
    const many = Array.from({ length: MAX_EPISODES + 1 }, (_, i) => `e${i}`);
    expect(readSettings({ ...good, mode: "trailer", episodeIds: many })).toHaveProperty("error");
    expect(readSettings({ ...good, platform: "youtube" })).toEqual({ error: "Choose where it's going." });
    expect(readSettings({ ...good, reveal: "everything" })).toHaveProperty("error");
  });

  it("lets the full trailer use several episodes too, but not the other formats", () => {
    expect(readSettings({ mode: "trailer_90s", episodeIds: ["a", "b"] })).toMatchObject({ ok: { reveal: "setup" } });
    for (const mode of ["teaser_15s", "promo_30s", "scene_cut_120s"]) {
      expect(readSettings({ mode, episodeIds: ["a"] })).toMatchObject({ ok: { mode, reveal: "episode" } });
      expect(readSettings({ mode, episodeIds: ["a", "b"] })).toHaveProperty("error");
    }
  });

  it("drops repeated episodes", () => {
    const r = readSettings({ mode: "trailer", episodeIds: ["a", "a", "b"] });
    expect("ok" in r && r.ok.episodeIds).toEqual(["a", "b"]);
  });
});

describe("the formats, wherever they're listed", () => {
  const root = new URL("../../../", import.meta.url);

  it("have the same lengths in the worker", () => {
    const py = readFileSync(new URL("worker/beat_sheet_worker/first_cut.py", root), "utf8");
    const rows = [...py.matchAll(/^ {4}"(\w+)": \{"min": (\d+), "max": (\d+)/gm)];
    expect(Object.fromEntries(rows.map((r) => [r[1], [Number(r[2]), Number(r[3])]]))).toEqual(
      Object.fromEntries(MODES.map((m) => [m, [MODE_INFO[m].min, MODE_INFO[m].max]])),
    );
  });

  it("are all allowed by the database", () => {
    const dir = new URL("supabase/migrations/", root);
    const checks = readdirSync(dir)
      .sort()
      .map((f) => /cuts_mode_check check \(([^;]+);/.exec(readFileSync(new URL(f, dir), "utf8"))?.[1])
      .filter(Boolean);
    const allowed = [...checks.at(-1)!.matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(allowed.sort()).toEqual([...MODES].sort());
  });
});

describe("the cut file", () => {
  const videos = { v1: { duration: 20 } };
  const shot = { type: "shot", file: "v1", shot: "sh2", in: 2, out: 5.5, sound: "both" };

  it("adds up its length", () => {
    expect(cutSeconds({ ...emptyCut(), items: [shot as never, { type: "card", length: 1.5 }] })).toBe(5);
  });

  it("accepts a good cut and an empty one", () => {
    expect(checkCut(emptyCut(), videos)).toEqual([]);
    expect(checkCut({ ...emptyCut(), items: [shot, { type: "card", length: 2 }] }, videos)).toEqual([]);
  });

  it("finds every problem, in plain words", () => {
    expect(checkCut({ v: 9 }, videos)).toEqual(["This cut was saved in a form the app can't read."]);
    const bad = checkCut(
      {
        ...emptyCut(),
        items: [
          { ...shot, file: "other" },
          { ...shot, out: 25 },
          { ...shot, in: 3, out: 3.1 },
          { ...shot, shot: "x1", sound: "loud" },
          { type: "card", length: 30 },
          { type: "gif" },
        ],
      },
      videos,
    );
    expect(bad).toEqual([
      "Item 1 comes from a video that isn't in this cut.",
      "Item 2 runs outside its video.",
      "Item 3 is too short to see.",
      "Item 4 names a shot that doesn't exist.",
      "Item 4 has no sound setting.",
      "Item 5: a card lasts between 0.2 and 10 seconds.",
      "Item 6 isn't a shot or a card.",
    ]);
  });
});

describe("pick an angle and the first cut", () => {
  const job = { job: null, job_status: null, job_error: null, job_updated_at: null, angles: null } as const;
  const ready = {
    episodes: [{ number: 1, video: true, shots: 5, notes: true }],
    songBeats: true as boolean | null,
  };

  it("knows what the worker is doing, and gives up on a job that went quiet", () => {
    const now = Date.parse("2026-12-31T12:00:00Z");
    expect(jobState(job, now)).toBe("idle");
    expect(jobState({ ...job, job_status: "working", job_updated_at: "2026-12-31T11:55:00Z" }, now)).toBe("working");
    expect(jobState({ ...job, job_status: "working", job_updated_at: "2026-12-31T11:40:00Z" }, now)).toBe("failed");
    expect(jobState({ ...job, job_status: "done" }, now)).toBe("done");
  });

  it("says what's missing, and only asks for notes when AI is used", () => {
    expect(cutProblem(ready, true)).toBeNull();
    const noNotes = { ...ready, episodes: [{ ...ready.episodes[0], notes: false }] };
    expect(cutProblem(noNotes, true)).toMatch(/hasn't been read by the AI yet/);
    expect(cutProblem(noNotes, false)).toBeNull();
    expect(cutProblem({ ...ready, songBeats: false }, false)).toMatch(/beats haven't been found/);
    expect(cutProblem({ ...ready, songBeats: null }, false)).toBeNull();
    expect(cutProblem({ ...ready, episodes: [{ number: 2, video: false, shots: 0, notes: false }] }, false)).toBe(
      "Episode 2 has no episode video yet.",
    );
    expect(totalShots({ ...ready, episodes: [...ready.episodes, { ...ready.episodes[0], shots: 7 }] })).toBe(12);
  });

  it("puts a ceiling on what creative help can cost", () => {
    expect(creativeCeilingUsd(ANGLES_MAX_TOKENS, 0)).toBeCloseTo(0.13, 2);
    expect(creativeCeilingUsd(PICKS_MAX_TOKENS, 100)).toBeCloseTo(0.246, 4);
  });
});
