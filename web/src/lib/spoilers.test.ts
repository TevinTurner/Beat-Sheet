import { describe, expect, it } from "vitest";
import type { ShotNote, ShotNotes } from "./shot-notes";
import { parseMarks, shotVerdicts, spoilerPoints, usableSeconds, NO_MARKS, marksFrom } from "./spoilers";

// The same episode as worker/tests/test_first_cut.py: five 4-second shots, a turn at 12, the ending at 16.
const shots = [0, 4, 8, 12, 16].map((s) => ({ start: s, end: s + 4 }));
const note = (i: number, over: Partial<ShotNote> = {}): ShotNote => ({
  shot: `sh${i}`,
  start: shots[i - 1].start,
  end: shots[i - 1].end,
  checked: true,
  characters: [],
  action: "",
  line: null,
  line_text: null,
  charge: 3,
  reveals: false,
  why: "",
  flagged_by: null,
  ...over,
});
const notes: ShotNotes = {
  shots: [note(1), note(2), note(3), note(4, { reveals: true, why: "SECRET" }), note(5)],
  beats: [
    { kind: "turn", shot: "sh4", at: 12, summary: "" },
    { kind: "ending", shot: "sh5", at: 16, summary: "" },
  ],
  ending_at: 16,
  strong_lines: [],
  dropped: 0,
};
const safe = (v: ReturnType<typeof shotVerdicts>) => v.filter((x) => x.safe).map((x) => x.sid);

describe("spoilers, as the worker decides them", () => {
  it("holds back from the turn for this episode, and from the ending for the series set-up", () => {
    expect(safe(shotVerdicts(shots, notes, NO_MARKS, "episode"))).toEqual(["sh1", "sh2", "sh3"]);
    expect(safe(shotVerdicts(shots, notes, NO_MARKS, "setup"))).toEqual(["sh1", "sh2", "sh3"]);
  });

  it("trims a shot running into the owner's ending, and lets their show in", () => {
    const marks = { turn_at: null, ending_at: 14, shots: { sh4: "show" as const } };
    const v = shotVerdicts(shots, notes, marks, "setup");
    expect(v[3]).toMatchObject({ safe: true, usableEnd: 14 });
    expect(v[4].safe).toBe(false);
    expect(usableSeconds(v)).toBe(14);
  });

  it("never lets anything past the cutoff in, whatever the owner chose", () => {
    const marks = { turn_at: null, ending_at: null, shots: { sh2: "hide" as const, sh5: "show" as const } };
    const v = shotVerdicts(shots, notes, marks, "episode");
    expect(v[1].why).toBe("You kept it out.");
    expect(v[4].safe).toBe(false);
  });

  it("holds back the last quarter before the AI has read the episode, unless the owner moves it", () => {
    expect(spoilerPoints(shots, null, null)).toEqual({ turn: null, ending: 15 });
    const v = shotVerdicts(shots, null, { ...NO_MARKS, ending_at: 18 }, "setup");
    expect(v[4]).toMatchObject({ safe: true, usableEnd: 18 });
  });
});

describe("saving marks", () => {
  it("takes times inside the episode and a show or keep-out per shot", () => {
    expect(parseMarks({ turn_at: 3.21234, ending_at: null, shots: { sh1: "show" } }, 5, 20)).toEqual({
      turn_at: 3.212,
      ending_at: null,
      shots: { sh1: "show" },
    });
    expect(parseMarks({ ending_at: 99 }, 5, 20)).toMatch(/inside the episode/);
    expect(parseMarks({ shots: { sh9: "show" } }, 5, 20)).toMatch(/no shot sh9/);
    expect(parseMarks({ shots: { sh1: "maybe" } }, 5, 20)).toMatch(/shown or kept out/);
    expect(parseMarks({ shots: [] }, 5, 20)).toMatch(/list by shot/);
  });

  it("reads a saved row, numbers from the database included", () => {
    expect(marksFrom({ turn_at: "9.5", ending_at: null, shots: { sh1: "hide", sh2: "x" } })).toEqual({
      turn_at: 9.5,
      ending_at: null,
      shots: { sh1: "hide" },
    });
    expect(marksFrom(null)).toEqual(NO_MARKS);
  });
});
