/**
 * Shot notes: what Claude saw in each shot of an episode, beside its script and story notes, after
 * the worker checked every shot, scene, line and name it points to. Read through the Batch API.
 */
import { READING_PRICES } from "./ai-usage";
import type { ScriptReading } from "./fountain";

/** Must match worker/beat_sheet_worker/shot_notes.py. */
export const SHOT_MAX_TOKENS = 32_000;
export const MAX_SHOTS = 120;
const MAX_FRAMES = 120;
const FRAME_TOKENS = 600; // a 504 × 896 frame is about 576
const PROMPT_TOKENS = 1_000; // the instructions
const SCHEMA_TOKENS = 1_000; // the answer's shape
const NOTES_TOKENS = 3_000; // the story notes for the episode, generously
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
  scene: string | null;
  heading: string | null;
  characters: string[];
  action: string;
  line: string | null;
  line_text: string | null;
  speaker: string | null;
  charge: number | null;
  reveals: boolean;
  why: string;
  /** Who said it gives something away: Claude, the story notes, or the safety rule for skipped shots. */
  flagged_by: "ai" | "story_notes" | "safety" | null;
};
export type ShotNotes = { episode: number; shots: ShotNote[]; dropped: number };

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

function episodeChars(reading: Pick<ScriptReading, "episodes">, number: number): number {
  let chars = 0;
  for (const ep of reading.episodes ?? []) {
    if (ep.number !== number) continue;
    chars += 24 + (ep.title ?? "").length;
    for (const sc of ep.scenes ?? []) {
      chars += 16 + (sc.heading ?? "").length + (sc.markerNote ?? "").length;
      for (const ln of sc.lines ?? []) {
        chars += 14 + ln.text.length;
        if (ln.type === "dialogue") chars += ln.speaker.length + (ln.direction ?? "").length + 8;
      }
    }
  }
  return chars;
}

/** The most reading this episode's shots can cost, at batch prices: everything in, the full answer out. */
export function shotNotesCeilingUsd(reading: Pick<ScriptReading, "episodes">, number: number, shots: Shot[]): number {
  const input =
    Math.ceil(episodeChars(reading, number) / 3) +
    frameCount(shots) * FRAME_TOKENS +
    shots.length * SHOT_LABEL_TOKENS +
    PROMPT_TOKENS +
    SCHEMA_TOKENS +
    NOTES_TOKENS;
  return ((input * READING_PRICES.input + SHOT_MAX_TOKENS * READING_PRICES.output) / 1_000_000) * BATCH_DISCOUNT;
}

/** What must be in place before an episode's shots can be read, or null when it's ready. Mirrors the worker. */
export function shotNotesProblem(x: {
  shots: Shot[] | null;
  /** The script's outline, whose episodes carry the fingerprint the owner confirmed. */
  outline: { episodes: { number: number; hash: string }[] } | null;
  storyNotesDone: boolean;
  episode: { number: number; script_confirmed_hash?: string | null };
}): string | null {
  if (!x.shots?.length) return "The episode's shots haven't been found yet.";
  if (x.shots.length > MAX_SHOTS)
    return `This episode has more than ${MAX_SHOTS} shots, more than one reading can look at.`;
  if (!x.outline) return "Add the series' script first.";
  if (!x.storyNotesDone) return "Read the script with AI first, on the series page.";
  const scriptEp = x.outline.episodes?.find((e) => e.number === x.episode.number);
  if (!scriptEp || !x.episode.script_confirmed_hash || scriptEp.hash !== x.episode.script_confirmed_hash)
    return `Confirm on the series page which script episode this is (Episode ${x.episode.number}).`;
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
