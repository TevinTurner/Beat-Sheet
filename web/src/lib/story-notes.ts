/**
 * Story notes: what Claude found in the season script, after the worker checked every scene and
 * line it points to. The words shown (headings, strong lines) come from the script itself.
 */
import { READING_PRICES } from "./ai-usage";
import type { ScriptReading } from "./fountain";

/** Must match MAX_TOKENS and the allowances in worker/beat_sheet_worker/story_notes.py. */
export const STORY_MAX_TOKENS = 24_000;
const PROMPT_TOKENS = 1_500; // the instructions
const SCHEMA_TOKENS = 1_500; // the answer's shape
/** A reading still "working" after this long didn't finish (the worker stops at 15 minutes). */
export const STORY_STALE_MS = 20 * 60 * 1000;

export type Beat = {
  kind: "setup" | "turn" | "ending" | "cliffhanger";
  scene: string;
  heading: string | null;
  summary: string;
};
export type KeepOut = { scene: string; heading: string | null; lines: string[]; why: string };
export type StrongLine = {
  line: string;
  use: "hook" | "text_card" | "caption";
  text: string;
  speaker: string | null;
  offscreen: string | null;
};
export type EpisodeNotes = { number: number; beats: Beat[]; keep_out: KeepOut[]; strong_lines: StrongLine[] };
export type MemoryScene = {
  scene: string;
  heading: string | null;
  marker: string | null;
  reveals: boolean;
  why: string;
  checked: boolean;
};
export type StoryNotes = {
  episodes: EpisodeNotes[];
  memory_scenes: MemoryScene[];
  characters: { name: string; arc: string }[];
  dropped: number;
  /** Strong lines left out because they came from a spot kept out of promos. */
  held_back?: number;
};

export type StoryNotesRow = {
  file_id: string;
  status: "working" | "done" | "failed";
  error: string | null;
  notes: StoryNotes | null;
  updated_at: string;
};

export const BEAT_LABEL: Record<Beat["kind"], string> = {
  setup: "Set-up",
  turn: "Turn",
  ending: "Ending",
  cliffhanger: "Cliffhanger",
};
export const USE_LABEL: Record<StrongLine["use"], string> = {
  hook: "Hook",
  text_card: "Text card",
  caption: "Caption",
};

/** The most reading this script can cost: all of it in, plus the full answer allowance out. */
export function storyNotesCeilingUsd(reading: Pick<ScriptReading, "title" | "episodes">): number {
  let chars = (reading.title ?? "").length;
  for (const ep of reading.episodes ?? []) {
    chars += 24 + (ep.title ?? "").length;
    for (const sc of ep.scenes ?? []) {
      chars += 16 + (sc.heading ?? "").length + (sc.markerNote ?? "").length;
      for (const ln of sc.lines ?? []) {
        chars += 14 + ln.text.length;
        if (ln.type === "dialogue") chars += ln.speaker.length + (ln.direction ?? "").length + 8;
      }
    }
  }
  // About 3 characters a token is generous for English; the worker counts exactly before reserving.
  const input = Math.ceil(chars / 3) + PROMPT_TOKENS + SCHEMA_TOKENS;
  return (input * READING_PRICES.input + STORY_MAX_TOKENS * READING_PRICES.output) / 1_000_000;
}

/** A working row that has sat too long is shown as not finished, so it can be tried again. */
export function storyState(
  row: StoryNotesRow | null,
  now = Date.now(),
): "none" | "working" | "done" | "failed" | "stuck" {
  if (!row) return "none";
  if (row.status === "working") return now - Date.parse(row.updated_at) > STORY_STALE_MS ? "stuck" : "working";
  return row.status;
}
