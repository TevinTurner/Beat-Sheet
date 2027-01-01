/**
 * Reading the episode: what Claude saw in each shot, beside the episode's transcript, after the
 * worker checked every shot and line it points to. Also where the story turns, where the ending
 * starts (everything from there is held back) and the strongest lines. Read through the Batch API,
 * on its own once the shots and the dialogue are ready; Read again is the owner's button.
 */
import { READING_PRICES } from "./ai-usage";

/** Must match worker/beat_sheet_worker/shot_notes.py. */
export const SHOT_MAX_TOKENS = 32_000;
export const MAX_SHOTS = 120;
const MAX_FRAMES = 120;
const FRAME_TOKENS = 600; // a 504 × 896 frame is about 576
const PROMPT_TOKENS = 1_000; // the instructions
const SCHEMA_TOKENS = 1_000; // the answer's shape
const LINE_TOKENS = 30; // one line of dialogue with its id and time, generously
const SHOT_LABEL_TOKENS = 20;
const BATCH_DISCOUNT = 0.5;
/** A reading still "working" after this long didn't finish (a batch has at most a day). */
export const SHOT_STALE_MS = 25 * 60 * 60 * 1000;

export type Shot = { start: number; end: number };

export type ShotNote = {
  shot: string;
  start: number;
  end: number;
  /** False when Claude didn't answer for it: then it's kept out of promos to be safe. */
  checked: boolean;
  /** Plain descriptions ("the woman in the red coat"), or names the dialogue gives. */
  characters: string[];
  action: string;
  line: string | null;
  line_text: string | null;
  charge: number | null;
  reveals: boolean;
  why: string;
  /** Who said it gives something away: Claude, the ending rule, or the safety rule for skipped shots. */
  flagged_by: "ai" | "ending" | "safety" | null;
};
export type Beat = { kind: "setup" | "turn" | "ending" | "cliffhanger"; shot: string; at: number; summary: string };
export type StrongLine = { line: string; at: number; text: string };
export type ShotNotes = {
  shots: ShotNote[];
  beats?: Beat[];
  /** Where the ending starts, in seconds; every shot that reaches it is held back. */
  ending_at?: number | null;
  strong_lines?: StrongLine[];
  dropped: number;
};

export type ShotNotesRow = {
  file_id: string;
  status: "working" | "done" | "failed";
  error: string | null;
  notes: ShotNotes | null;
  updated_at: string;
};

/** Frames per shot, the same plan as the worker's: more for long shots, one each if that's too many. */
export function frameCount(shots: Shot[]): number {
  const per = shots.map((s) => (s.end - s.start > 10 ? 3 : s.end - s.start > 4 ? 2 : 1));
  const total = per.reduce((a, b) => a + b, 0);
  return total > MAX_FRAMES ? shots.length : total;
}

/** The most reading this episode can cost, at batch prices: everything in, the full answer out. */
export function shotNotesCeilingUsd(shots: Shot[], lines: number): number {
  const input =
    frameCount(shots) * FRAME_TOKENS +
    shots.length * SHOT_LABEL_TOKENS +
    Math.min(lines, 600) * LINE_TOKENS +
    PROMPT_TOKENS +
    SCHEMA_TOKENS;
  return ((input * READING_PRICES.input + SHOT_MAX_TOKENS * READING_PRICES.output) / 1_000_000) * BATCH_DISCOUNT;
}

/** What must be in place before an episode can be read, or null when it's ready. Mirrors the worker. */
export function shotNotesProblem(x: { shots: Shot[] | null; heard: boolean }): string | null {
  if (!x.shots?.length) return "The episode's shots haven't been found yet.";
  if (x.shots.length > MAX_SHOTS)
    return `This episode has more than ${MAX_SHOTS} shots, more than one reading can look at.`;
  if (!x.heard) return "The episode's dialogue hasn't been heard yet.";
  return null;
}

/** A working row that has sat too long is shown as not finished, so it can be tried again. */
export function shotState(
  row: ShotNotesRow | null,
  now = Date.now(),
): "none" | "working" | "done" | "failed" | "stuck" {
  if (!row) return "none";
  if (row.status === "working") return now - Date.parse(row.updated_at) > SHOT_STALE_MS ? "stuck" : "working";
  return row.status;
}

/** "0:04" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
