import type { DialogueSegment } from "./edl-schema";
import type { MediaKind } from "./security";

/** What the browser heard in a clip: filled in when Auto-direct runs, then kept for re-rolls. */
export type ClipHearing = {
  hasAudio: boolean;
  energyPeaksSec: number[];
  dialogue: DialogueSegment[];
  /** Why there's no dialogue, in plain words, when there's none. */
  note: string | null;
};

/** What the browser heard in a score. */
export type ScoreHearing = {
  durationSec: number;
  bpm: number | null;
  beatsSec: number[];
  energyPeaksSec: number[];
};

/** One file in the lightbox: a blob: URL in the browser, and a copy in the owner's private footage vault. */
export type DailiesItem = {
  id: string;
  name: string;
  kind: MediaKind;
  mime: string;
  size: number;
  /** blob: URL for the file itself. Revoked when the item is removed. */
  url: string;
  /** Seconds, once read (video and audio). */
  duration: number | null;
  /** A still for the contact sheet: a data: URL drawn at 0.5 s for video, the file itself for a PNG. */
  thumbnail: string | null;
  width: number | null;
  height: number | null;
  status: "reading" | "ready" | "no-preview";
  /** The file itself, kept in memory for reading its sound. Uploaded only to the private vault. */
  file: File;
  hearing?: ClipHearing;
  score?: ScoreHearing | null;
  /** The file's row in the footage vault, once it's saved there. */
  footageId?: string | null;
  /** Where the file stands in the vault. */
  vault?: VaultState;
};

export type VaultState =
  | { state: "uploading"; progress: number }
  | { state: "saved" }
  | { state: "too-big" }
  | { state: "failed"; error: string };

export type Stage = "dailies" | "screening" | "release";

export type CutSettings = {
  aspectRatio: "9:16" | "16:9";
  cutFormat: string;
  genre: string;
  directorNote: string;
};

/** The lightbox holds at most this many files, so the browser's memory stays sane. */
export const MAX_ITEMS = 40;

/** mm:ss, rounded down; an hour or more as h:mm:ss. */
export function clock(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "--:--";
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/**
 * The stamp on each frame: CLIP 01 • VIDEO [00:14], SCORE • AUDIO [01:05], STAMP • WATERMARK.
 * Clips are numbered in the order they were dropped; a second score or stamp gets a number too.
 */
export function stampFor(item: DailiesItem, items: DailiesItem[]): string {
  const same = items.filter((i) => i.kind === item.kind);
  const n = same.indexOf(item) + 1;
  const num = String(n).padStart(2, "0");
  if (item.kind === "video")
    return item.hearing?.dialogue.length
      ? `CLIP ${num} • DIALOGUE DETECTED`
      : `CLIP ${num} • VIDEO [${clock(item.duration)}]`;
  if (item.kind === "audio") return `SCORE${same.length > 1 ? ` ${num}` : ""} • AUDIO [${clock(item.duration)}]`;
  return `STAMP${same.length > 1 ? ` ${num}` : ""} • WATERMARK`;
}

/** The label a clip goes by in the director's plan: CLIP 01, CLIP 02, ... */
export function clipLabel(item: DailiesItem, items: DailiesItem[]): string {
  const n = items.filter((i) => i.kind === "video").indexOf(item) + 1;
  return `CLIP ${String(n).padStart(2, "0")}`;
}

/** What the screening step gets: the settings and a description of each file (never the media). */
export function sessionSnapshot(items: DailiesItem[], settings: CutSettings) {
  return {
    savedAt: new Date().toISOString(),
    settings,
    items: items.map(({ id, name, kind, mime, size, duration, width, height }) => ({
      id,
      name,
      kind,
      mime,
      size,
      duration,
      width,
      height,
    })),
  };
}

export const SESSION_KEY = "beatsheet.session.v1";
