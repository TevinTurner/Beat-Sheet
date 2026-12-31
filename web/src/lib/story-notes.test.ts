import { describe, expect, it } from "vitest";
import { readFountain } from "./fountain";
import { storyNotesCeilingUsd, storyState, STORY_STALE_MS, type StoryNotesRow } from "./story-notes";

const SCRIPT = `Title: Small Hours

# EPISODE 1: THE SPARE KEY

INT. KITCHEN - NIGHT

Maya stares at the key.

MAYA
You kept it.
`;

describe("the most a reading can cost", () => {
  it("is mostly the answer allowance for a short script", () => {
    const usd = storyNotesCeilingUsd(readFountain(SCRIPT));
    // 24,000 tokens out at $20 a million is 48 cents, plus a little for the script and instructions.
    expect(usd).toBeGreaterThan(0.49);
    expect(usd).toBeLessThan(0.51);
  });
  it("grows with the script", () => {
    const long = readFountain(SCRIPT + "\nMAYA\n" + "Word ".repeat(30_000) + "\n");
    expect(storyNotesCeilingUsd(long)).toBeGreaterThan(storyNotesCeilingUsd(readFountain(SCRIPT)) + 0.1);
  });
});

describe("where a reading stands", () => {
  const row = (status: StoryNotesRow["status"], ago: number): StoryNotesRow => ({
    file_id: "f",
    status,
    error: null,
    notes: null,
    updated_at: new Date(1_000_000_000 - ago).toISOString(),
  });
  it("says none, working, done or failed", () => {
    expect(storyState(null)).toBe("none");
    expect(storyState(row("working", 1000), 1_000_000_000)).toBe("working");
    expect(storyState(row("done", 0), 1_000_000_000)).toBe("done");
    expect(storyState(row("failed", 0), 1_000_000_000)).toBe("failed");
  });
  it("treats a reading that never finished as stuck", () => {
    expect(storyState(row("working", STORY_STALE_MS + 1), 1_000_000_000)).toBe("stuck");
  });
});
