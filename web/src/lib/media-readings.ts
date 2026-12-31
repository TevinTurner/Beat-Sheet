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
