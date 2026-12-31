import { describe, expect, it } from "vitest";
import { readingSummary } from "./media-readings";

const r = (what: string, status: string, result: unknown = null, error: string | null = null) => ({
  file_id: "f",
  what,
  status,
  result,
  error,
});

describe("readingSummary", () => {
  it("counts shots and gives a song's tempo and beats", () => {
    expect(readingSummary(r("shots", "done", { shots: [{}, {}, {}] }))).toBe("3 shots");
    expect(readingSummary(r("shots", "done", { shots: [{}] }))).toBe("1 shot");
    expect(readingSummary(r("beats", "done", { bpm: 95.6, beats: [1, 2, 3] }))).toBe("96 BPM, 3 beats");
    expect(readingSummary(r("beats", "done", { bpm: null, beats: [] }))).toBe("No steady beat found");
  });
  it("says when it's working or failed, and hides a job that stopped", () => {
    expect(readingSummary(r("beats", "working"))).toBe("Finding the beats…");
    const now = Date.parse("2026-12-31T12:00:00Z");
    expect(readingSummary(r("shots", "working"), "2026-12-31T10:00:00Z", now)).toBeNull();
    expect(readingSummary(r("beats", "failed", null, "The song couldn't be read."))).toBe("The song couldn't be read.");
    expect(readingSummary(undefined)).toBeNull();
  });
});
