import { describe, expect, it } from "vitest";
import {
  clock,
  frameCount,
  MAX_SHOTS,
  SHOT_STALE_MS,
  shotNotesCeilingUsd,
  shotNotesProblem,
  shotState,
} from "./shot-notes";

const shots = [
  { start: 0, end: 2 },
  { start: 2, end: 8 },
  { start: 8, end: 20 },
];
const outline = { episodes: [{ number: 1, hash: "a".repeat(64) }] };
const episode = { number: 1, script_confirmed_hash: "a".repeat(64) };

describe("shot notes", () => {
  it("plans frames like the worker: more for long shots, one each when there are too many", () => {
    expect(frameCount(shots)).toBe(6);
    const many = Array.from({ length: 50 }, (_, i) => ({ start: i * 12, end: i * 12 + 12 }));
    expect(frameCount(many)).toBe(50);
  });

  it("prices the ceiling at half price, with the full answer allowance", () => {
    const reading = { episodes: [] };
    // 6 frames × 600 + 3 labels × 20 + 5,000 for instructions, shape and notes; 32,000 out.
    const input = 6 * 600 + 60 + 5_000;
    expect(shotNotesCeilingUsd(reading, 1, shots)).toBeCloseTo(((input * 4 + 32_000 * 20) / 1e6) * 0.5, 6);
  });

  it("says what must happen first, in order", () => {
    const ok = { shots, outline, storyNotesDone: true, episode };
    expect(shotNotesProblem(ok)).toBeNull();
    expect(shotNotesProblem({ ...ok, shots: null })).toMatch(/shots haven't been found/);
    expect(shotNotesProblem({ ...ok, shots: Array.from({ length: MAX_SHOTS + 1 }, () => shots[0]) })).toMatch(
      /more than/,
    );
    expect(shotNotesProblem({ ...ok, outline: null })).toMatch(/Add the series' script/);
    expect(shotNotesProblem({ ...ok, storyNotesDone: false })).toMatch(/Read the script with AI first/);
    expect(shotNotesProblem({ ...ok, episode: { number: 1, script_confirmed_hash: null } })).toMatch(/Confirm/);
    expect(shotNotesProblem({ ...ok, episode: { number: 2, script_confirmed_hash: "a".repeat(64) } })).toMatch(
      /Episode 2/,
    );
  });

  it("shows a reading that sat past a day as not finished", () => {
    const row = {
      file_id: "f",
      status: "working" as const,
      error: null,
      notes: null,
      updated_at: new Date(0).toISOString(),
    };
    expect(shotState(null)).toBe("none");
    expect(shotState(row, SHOT_STALE_MS - 1)).toBe("working");
    expect(shotState(row, SHOT_STALE_MS + 1)).toBe("stuck");
  });

  it("writes times as minutes and seconds", () => {
    expect(clock(4.9)).toBe("0:04");
    expect(clock(75)).toBe("1:15");
  });
});
