import { place, safeArea, type Weighted } from "./placement";

/** Rules for watermarks and the watermark station, shared by the pages and the API. Free of server code so it can be tested. */

export const PLACEMENTS = ["action", "centre", "corner"] as const;
export type Placement = (typeof PLACEMENTS)[number];
export { safeArea };
export const PLACEMENT_LABEL: Record<Placement, string> = {
  action: "Near the action",
  centre: "Centre",
  corner: "Corner",
};
export const PLACEMENT_HINT: Record<Placement, string> = {
  action:
    "Close to the people, never on a face, and inside the safe area: the part of a vertical frame that TikTok's and Instagram's buttons and captions don't cover (a widescreen frame just keeps a margin).",
  centre: "Across the middle third, moved up or down to stay off faces.",
  corner: "The corner with the most room, bottom left first.",
};

export const SIZE = { min: 5, max: 80, initial: 34 } as const;
export const OPACITY = { min: 5, max: 100, initial: 38 } as const;
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const LOGO_MIN_WIDTH = 300;
export const MAX_JOBS = 50;
export const MAX_JOBS_PER_HOUR = 200;
export const WATERMARK_KINDS: readonly string[] = ["still", "episode"];
export const NAME_MAX = 60;

export type Settings = { size_pct: number; opacity_pct: number; placement: Placement };

function whole(value: unknown, min: number, max: number): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Reads size, opacity and placement from a request. Missing values are left out; bad ones give an error. */
export function readSettings(body: Record<string, unknown>): { ok: Partial<Settings> } | { error: string } {
  const out: Partial<Settings> = {};
  if ("size" in body) {
    const n = whole(body.size, SIZE.min, SIZE.max);
    if (n === null) return { error: `Size goes from ${SIZE.min}% to ${SIZE.max}%.` };
    out.size_pct = n;
  }
  if ("opacity" in body) {
    const n = whole(body.opacity, OPACITY.min, OPACITY.max);
    if (n === null) return { error: `Opacity goes from ${OPACITY.min}% to ${OPACITY.max}%.` };
    out.opacity_pct = n;
  }
  if ("placement" in body) {
    if (!PLACEMENTS.includes(body.placement as Placement)) return { error: "Choose a placement." };
    out.placement = body.placement as Placement;
  }
  return { ok: out };
}

export function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= NAME_MAX ? name : null;
}

export const MAX_WATERMARKS = 30;

/** A starting name for a logo from its file name: "small-hours_light.png" becomes "Small hours light". */
export function nameFromFile(fileName: string): string {
  const words = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[-_.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const name = words ? words[0].toUpperCase() + words.slice(1) : "Logo";
  return name.slice(0, NAME_MAX).trim();
}

/** Where a logo is stored: in the owner's own folder, under a new name each time so an old copy is never served. */
export function logoPath(ownerId: string, watermarkId: string): string {
  const tag = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join("") + "00";
  return `${ownerId}/watermarks/${watermarkId}-${tag.slice(0, 8)}.png`;
}

export type PngInfo = { width: number; height: number; transparent: boolean };

/**
 * Reads a PNG's size, and whether it can be see-through (an alpha channel, or a transparent
 * colour), from its header. Returns null for anything that isn't a PNG.
 */
export function readPng(bytes: Uint8Array): PngInfo | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 33 || !sig.every((b, i) => bytes[i] === b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const type = (at: number) => String.fromCharCode(...bytes.subarray(at + 4, at + 8));
  if (type(8) !== "IHDR") return null;
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const colour = bytes[25];
  let transparent = colour === 4 || colour === 6;
  for (let at = 8; !transparent && at + 8 <= bytes.length; ) {
    const length = view.getUint32(at);
    const t = type(at);
    if (t === "tRNS") transparent = true;
    if (t === "IDAT" || t === "IEND") break;
    at += 12 + length;
  }
  return width && height ? { width, height, transparent } : null;
}

/** Why a logo file won't work, or null if it's fine. */
export function logoProblem(info: PngInfo | null): string | null {
  if (!info) return "Use a PNG file.";
  if (!info.transparent)
    return "This PNG has a solid background. Use one with a see-through background, so only the logo shows.";
  if (info.width < LOGO_MIN_WIDTH)
    return `This logo is ${info.width} pixels wide. Use one at least ${LOGO_MIN_WIDTH} wide so it stays sharp.`;
  if (info.width > 8000 || info.height > 8000) return "This logo is too large. Keep it under 8000 pixels on each side.";
  return null;
}

export type Box = { x: number; y: number; w: number; h: number };
/** What the worker records: the faces it found (with weights) and, once a copy is made, where the logo went. */
export type Layout = { box: Box | null; faces: Box[]; weights: number[]; width: number; height: number };

/** The layout the worker records, or null if it's missing or odd. Boxes are shares of the frame (0 to 1). */
export function readLayout(value: unknown): Layout | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const box = (b: unknown): Box | null => {
    if (!b || typeof b !== "object") return null;
    const r = b as Record<string, unknown>;
    const n = [r.x, r.y, r.w, r.h];
    return n.every((x) => typeof x === "number" && x >= -1 && x <= 2)
      ? ({ x: r.x, y: r.y, w: r.w, h: r.h } as Box)
      : null;
  };
  if (typeof v.width !== "number" || typeof v.height !== "number" || v.width <= 0 || v.height <= 0) return null;
  if (!Array.isArray(v.faces)) return null;
  const pairs = v.faces.map((f, i) => [box(f), Array.isArray(v.weights) ? v.weights[i] : 1] as const);
  const kept = pairs.filter((p): p is readonly [Box, unknown] => p[0] !== null);
  return {
    box: box(v.box),
    faces: kept.map(([b]) => b),
    weights: kept.map(([, w]) => (typeof w === "number" && w >= 0 && w <= 1 ? w : 1)),
    width: v.width,
    height: v.height,
  };
}

/**
 * Where the logo would go on a frame with no faces, as shares of the frame. For the preview in
 * Settings; the station places each file around the faces found in it.
 */
export function previewBox(
  placement: Placement,
  sizePct: number,
  logoW: number,
  logoH: number,
  width = 1080,
  height = 1920,
): Box {
  return share(place(width, height, logoW, logoH, [], placement, sizePct), width, height);
}

/** The logo's box, as shares of the frame, for a file whose faces are known. Matches the worker. */
export function liveBox(layout: Layout, placement: Placement, sizePct: number, logoW: number, logoH: number): Box {
  const { width: w, height: h } = layout;
  const faces: Weighted[] = layout.faces.map((f, i) => [
    { x: f.x * w, y: f.y * h, w: f.w * w, h: f.h * h },
    layout.weights[i] ?? 1,
  ]);
  return share(place(w, h, logoW, logoH, faces, placement, sizePct), w, h);
}

const share = (b: Box, w: number, h: number): Box => ({ x: b.x / w, y: b.y / h, w: b.w / w, h: b.h / h });

/** The safe area as shares of the frame, for drawing it. */
export function safeShare(width: number, height: number): Box {
  return share(safeArea(width, height), width, height);
}
