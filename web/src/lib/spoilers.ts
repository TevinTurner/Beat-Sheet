/**
 * What a promo may show from one episode video: the AI's reading, with the owner's spoiler marks
 * on top. Mirrors episode_pool and spoiler_points in worker/beat_sheet_worker/first_cut.py, which
 * is what actually decides when a cut is made; this is what the episode page shows.
 */
import type { Shot, ShotNotes } from "./shot-notes";

export const ENDING_SHARE = 0.25;
export const MIN_ITEM = 0.2;
export const MAX_SHOT_CALLS = 500;

export type ShotCall = "show" | "hide";
export type SpoilerMarks = { turn_at: number | null; ending_at: number | null; shots: Record<string, ShotCall> };
export type Reveal = "episode" | "setup";
export type ShotVerdict = {
  sid: string;
  start: number;
  end: number;
  usableEnd: number;
  safe: boolean;
  why: string | null;
};

export const NO_MARKS: SpoilerMarks = { turn_at: null, ending_at: null, shots: {} };

/** The turn and the ending, in seconds: the owner's, else the AI's, else (not read) the last quarter as the ending. */
export function spoilerPoints(
  shots: Shot[],
  notes: ShotNotes | null,
  marks: SpoilerMarks | null,
  duration?: number,
): { turn: number | null; ending: number | null } {
  const length = duration ?? shots.at(-1)?.end ?? 0;
  const beats = notes?.beats ?? [];
  let turn: number | null = beats.find((b) => b.kind === "turn")?.at ?? null;
  const endings = [
    ...(notes?.ending_at != null ? [notes.ending_at] : []),
    ...beats.filter((b) => b.kind === "ending" || b.kind === "cliffhanger").map((b) => b.at),
  ];
  let ending: number | null = endings.length ? Math.min(...endings) : null;
  if (!notes) ending = Math.round(length * (1 - ENDING_SHARE) * 1000) / 1000;
  if (marks?.turn_at != null) turn = marks.turn_at;
  if (marks?.ending_at != null) ending = marks.ending_at;
  return { turn, ending };
}

/** Each shot, safe or not (and how far it may run), for one kind of reveal. */
export function shotVerdicts(
  shots: Shot[],
  notes: ShotNotes | null,
  marks: SpoilerMarks | null,
  reveal: Reveal,
  duration?: number,
): ShotVerdict[] {
  const { turn, ending } = spoilerPoints(shots, notes, marks, duration);
  const points = (reveal === "setup" ? [ending] : [turn, ending]).filter((p): p is number => p != null);
  const cutoff = points.length ? Math.min(...points) : null;
  const bySid = new Map((notes?.shots ?? []).map((n) => [n.shot, n]));
  return shots.map((sh, i) => {
    const sid = `sh${i + 1}`;
    const n = bySid.get(sid);
    const call = marks?.shots[sid];
    let usableEnd = sh.end;
    let why: string | null = null;
    if (call === "hide") why = "You kept it out.";
    else if (call === "show") why = null;
    else if (notes && (!n || Math.abs(n.start - sh.start) > 0.05 || !n.checked))
      why = "Not checked by the AI, so it's held back to be safe.";
    else if (n?.reveals) why = n.why || "Gives something away.";
    if (why === null && cutoff !== null && sh.end > cutoff) {
      if (cutoff - sh.start >= MIN_ITEM) usableEnd = cutoff;
      else why = notes ? "Past the point this cut may reveal." : "Held back as the ending (not read yet).";
    }
    return { sid, start: sh.start, end: sh.end, usableEnd, safe: why === null, why };
  });
}

/** Seconds a promo can use. */
export function usableSeconds(v: ShotVerdict[]): number {
  return Math.round(v.reduce((t, x) => t + (x.safe ? x.usableEnd - x.start : 0), 0) * 10) / 10;
}

/** The marks from a request body, or a plain reason they can't be saved. */
export function parseMarks(body: unknown, shotCount: number, duration: number): SpoilerMarks | string {
  if (!body || typeof body !== "object") return "Nothing to save.";
  const b = body as Record<string, unknown>;
  const time = (v: unknown, label: string): number | null | string => {
    if (v === null || v === undefined) return null;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > duration + 0.05)
      return `The ${label} must be inside the episode.`;
    return Math.round(v * 1000) / 1000;
  };
  const turn = time(b.turn_at, "turn");
  if (typeof turn === "string") return turn;
  const ending = time(b.ending_at, "ending");
  if (typeof ending === "string") return ending;
  const shots: Record<string, ShotCall> = {};
  const raw = b.shots ?? {};
  if (typeof raw !== "object" || Array.isArray(raw)) return "Shot choices must be a list by shot.";
  for (const [sid, call] of Object.entries(raw as Record<string, unknown>)) {
    const m = /^sh(\d{1,4})$/.exec(sid);
    if (!m || +m[1] < 1 || +m[1] > Math.min(shotCount, MAX_SHOT_CALLS)) return `There's no shot ${sid}.`;
    if (call !== "show" && call !== "hide") return "A shot can only be shown or kept out.";
    shots[sid] = call;
  }
  return { turn_at: turn, ending_at: ending, shots };
}

export function marksFrom(
  row: { turn_at: unknown; ending_at: unknown; shots: unknown } | null | undefined,
): SpoilerMarks {
  if (!row) return NO_MARKS;
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const shots = row.shots && typeof row.shots === "object" && !Array.isArray(row.shots) ? row.shots : {};
  return {
    turn_at: num(row.turn_at),
    ending_at: num(row.ending_at),
    shots: Object.fromEntries(
      Object.entries(shots as Record<string, unknown>).filter(
        (e): e is [string, ShotCall] => e[1] === "show" || e[1] === "hide",
      ),
    ),
  };
}
