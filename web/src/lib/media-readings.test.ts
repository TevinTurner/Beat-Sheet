import { describe, expect, it } from "vitest";
import { dialogueLines, readingSummary, transcriptSummary } from "./media-readings";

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

describe("transcripts", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  const t = (status: string, result: unknown = null, error: string | null = null) => ({ status, result, error });

  it("sums up what was heard", () => {
    const lines = [
      { start: 1.17, end: 3.17, text: "Who keeps a key like this?" },
      { start: 5.7, end: 7.7, text: "Nobody. That's the point." },
    ];
    expect(transcriptSummary(t("done", { lines }))).toBe("2 lines of dialogue");
    expect(transcriptSummary(t("done", { lines: lines.slice(0, 1) }))).toBe("1 line of dialogue");
    expect(transcriptSummary(t("done", { lines: [] }))).toBe("No dialogue");
    expect(transcriptSummary(t("working"), "2027-01-01T11:59:00Z", now)).toBe("Listening for dialogue…");
    expect(transcriptSummary(t("working"), "2027-01-01T10:00:00Z", now)).toBeNull();
    expect(transcriptSummary(t("failed", null, "The dialogue couldn't be heard."))).toBe(
      "The dialogue couldn't be heard.",
    );
    expect(transcriptSummary(undefined)).toBeNull();
  });

  it("reads only well-formed lines, and only from a finished transcript", () => {
    const good = { start: 0, end: 1, text: "Hi." };
    expect(dialogueLines(t("done", { lines: [good, { start: "x" }, null, { start: 1, end: 2 }] }))).toEqual([good]);
    expect(dialogueLines(t("working", { lines: [good] }))).toEqual([]);
    expect(dialogueLines(null)).toEqual([]);
  });
});
