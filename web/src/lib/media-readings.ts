/**
 * What the worker found in a file, in a few words for the Library: an episode's shots, a song's
 * tempo and beats. Safe in the browser.
 */

export type MediaReading = {
  file_id: string;
  what: string;
  status: string;
  error: string | null;
  result: unknown;
};

/** Older than this and still "working" means the job stopped; the catch-up will redo it. */
export const READING_STUCK_MS = 30 * 60 * 1000;

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function readingSummary(r: MediaReading | undefined, updatedAt?: string, now = Date.now()): string | null {
  if (!r) return null;
  if (r.status === "failed") return r.error ?? (r.what === "beats" ? "Beats not found" : "Shots not found");
  if (r.status === "working") {
    if (updatedAt && now - Date.parse(updatedAt) > READING_STUCK_MS) return null;
    return r.what === "beats" ? "Finding the beats…" : "Finding the shots…";
  }
  const result = (r.result ?? {}) as Record<string, unknown>;
  if (r.what === "shots") {
    const n = list(result.shots).length;
    return n ? `${n} ${n === 1 ? "shot" : "shots"}` : null;
  }
  const beats = list(result.beats).length;
  const bpm = typeof result.bpm === "number" ? `${Math.round(result.bpm)} BPM` : null;
  return [bpm, beats ? `${beats} beats` : null].filter(Boolean).join(", ") || "No steady beat found";
}

/** A transcript row as the Library reads it. */
export type Transcript = { status: string; error: string | null; result: unknown };
/** A line of dialogue, with its start and end in the episode. */
export type DialogueLine = { start: number; end: number; text: string };

/** The transcript's lines, or none (still working, failed, or nobody speaks). */
export function dialogueLines(t: Transcript | undefined | null): DialogueLine[] {
  if (t?.status !== "done") return [];
  return list((t.result as { lines?: unknown } | null)?.lines).filter(
    (l): l is DialogueLine =>
      !!l &&
      typeof (l as DialogueLine).start === "number" &&
      typeof (l as DialogueLine).end === "number" &&
      typeof (l as DialogueLine).text === "string",
  );
}

/** A few words on what was heard in an episode, for its tile. */
export function transcriptSummary(t: Transcript | undefined, updatedAt?: string, now = Date.now()): string | null {
  if (!t) return null;
  if (t.status === "failed") return t.error ?? "Dialogue not heard";
  if (t.status === "working") {
    if (updatedAt && now - Date.parse(updatedAt) > READING_STUCK_MS) return null;
    return "Listening for dialogue…";
  }
  const n = dialogueLines(t).length;
  return n ? `${n} ${n === 1 ? "line" : "lines"} of dialogue` : "No dialogue";
}
