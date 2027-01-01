import type { MediaKind } from "./security";

/** One file in the lightbox. Media stays in the browser as a blob: URL and never goes to the server. */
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
};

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
  if (item.kind === "video") return `CLIP ${num} • VIDEO [${clock(item.duration)}]`;
  if (item.kind === "audio") return `SCORE${same.length > 1 ? ` ${num}` : ""} • AUDIO [${clock(item.duration)}]`;
  return `STAMP${same.length > 1 ? ` ${num}` : ""} • WATERMARK`;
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
