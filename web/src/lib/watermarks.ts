/** Rules for watermarks and the watermark station, shared by the pages and the API. Free of server code so it can be tested. */

export const PLACEMENTS = ["action", "centre", "corner"] as const;
export type Placement = (typeof PLACEMENTS)[number];
export const PLACEMENT_LABEL: Record<Placement, string> = {
  action: "Near the action",
  centre: "Centre",
  corner: "Corner",
};
export const PLACEMENT_HINT: Record<Placement, string> = {
  action: "Close to the people, never on a face, inside the area the app's buttons don't cover.",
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
export type Layout = { box: Box; faces: Box[]; width: number; height: number };

/** The layout the worker records, or null if it's missing or odd. Values are shares of the frame (0 to 1). */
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
  const main = box(v.box);
  if (!main || typeof v.width !== "number" || typeof v.height !== "number") return null;
  const faces = Array.isArray(v.faces) ? v.faces.map(box).filter((b): b is Box => b !== null) : [];
  return { box: main, faces, width: v.width, height: v.height };
}

/** The part of the frame the apps' buttons don't cover (matches the worker's placement.py). */
export function safeArea(width: number, height: number): Box {
  const [left, right, top, bottom] = height / width >= 1.5 ? [0.04, 0.18, 0.09, 0.2] : [0.05, 0.05, 0.05, 0.05];
  return { x: width * left, y: height * top, w: width * (1 - left - right), h: height * (1 - top - bottom) };
}

/**
 * Where the logo would go on a frame with no faces, as shares of the frame. Only for the preview in
 * Settings; the worker places each real file around the faces it finds.
 */
export function previewBox(
  placement: Placement,
  sizePct: number,
  logoW: number,
  logoH: number,
  width = 1080,
  height = 1920,
): Box {
  const area = safeArea(width, height);
  let w = Math.min((width * sizePct) / 100, area.w);
  let h = (w * logoH) / logoW;
  if (h > area.h) {
    h = area.h;
    w = (h * logoW) / logoH;
  }
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  let x: number;
  let y: number;
  if (placement === "corner") {
    x = area.x;
    y = area.y + area.h - h;
  } else if (placement === "centre") {
    x = (width - w) / 2;
    y = height / 2 - h / 2;
  } else {
    x = clamp(width / 2 - w / 2, area.x, area.x + area.w - w);
    y = clamp(height * 0.6 - h / 2, area.y, area.y + area.h - h);
  }
  return { x: x / width, y: y / height, w: w / width, h: h / height };
}
