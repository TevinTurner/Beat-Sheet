/**
 * Lays one poster out at one size: how the picture is cropped, where the words go, and where the
 * watermark sits. Each of the five sizes is worked out on its own. Words and watermark keep off faces.
 * Pure arithmetic (the caller measures text), so the preview and the exported file are the same thing.
 */
import type { PosterSize, Recipe, Zone } from "./key-art";
import { place, type Placement } from "./placement";
import { safeArea, type Box } from "./watermarks";

export const SIZE_INFO: Record<PosterSize, { w: number; h: number; label: string; tag: boolean }> = {
  "9_16_clean": { w: 1080, h: 1920, label: "Story, clean", tag: false },
  "9_16_episode": { w: 1080, h: 1920, label: "Story, with episode", tag: true },
  "4_5_instagram_feed": { w: 1080, h: 1350, label: "Instagram feed", tag: true },
  "16_9_youtube_clean": { w: 1920, h: 1080, label: "YouTube, clean", tag: false },
  "16_9_youtube_episode": { w: 1920, h: 1080, label: "YouTube, with episode", tag: true },
};

/** A text's width in pixels at this size. */
export type Measure = (text: string, size: number, role: "title" | "tag") => number;
export type Crop = { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number };
export type PosterLayout = {
  w: number;
  h: number;
  picture: Crop;
  /** A wide poster from a tall frame: the picture on the right, melting into plain colour for the words. */
  beside: boolean;
  faces: Box[];
  zone: Zone;
  align: "left" | "center";
  /** Where lines start (left) or their middle (center). */
  x: number;
  title: { lines: string[]; size: number; baselines: number[] };
  tag: { text: string; size: number; baseline: number } | null;
  /** Hairlines' heights, and their ends. */
  rules: { ys: number[]; from: number; to: number } | null;
  words: Box;
  /** Whether the words keep off every face. */
  clear: boolean;
};

export const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const grow = (b: Box, by: number): Box => ({ x: b.x - b.w * by, y: b.y - b.h * by, w: b.w * (1 + 2 * by), h: b.h * (1 + 2 * by) });
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

/** The faces that matter: people in the scene, not the tiny ones behind them. */
function mainFaces(faces: readonly Box[]): Box[] {
  const biggest = Math.max(0, ...faces.map((f) => f.w * f.h));
  return faces.filter((f) => f.w * f.h >= biggest * 0.2);
}

/** Lines of whole words no wider than `max`. */
function wrap(text: string, size: number, max: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && measure(`${last} ${word}`, size, "title") <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The same number of lines, as even as they'll go, so no short word is left alone at the end. */
function balance(text: string, size: number, max: number, measure: Measure): string[] {
  let lines = wrap(text, size, max, measure);
  for (let width = max * 0.96; width > max * 0.3; width *= 0.96) {
    const tighter = wrap(text, size, width, measure);
    if (tighter.length !== lines.length || tighter.some((l) => measure(l, size, "title") > width)) break;
    lines = tighter;
  }
  return lines;
}

const ASCENT = 0.78;
/** How far a "y" hangs below the line. */
const DESCENT = 0.24;
const TITLE_LINE = 1.02;

type Block = { lines: string[]; size: number; tagSize: number; w: number; h: number; gap: number; pad: number };

/** The title and tag as one block, shrunk until it fits. */
function block(title: string, tag: string | null, size: number, max: { w: number; h: number }, unit: number, rules: boolean, hangs: boolean, measure: Measure): Block {
  for (let s = size; ; s *= 0.92) {
    const lines = balance(title, s, max.w, measure);
    let tagSize = clamp(s * 0.2, unit * 0.026, unit * 0.042);
    if (tag) tagSize = Math.min(tagSize, (tagSize * max.w) / Math.max(1, measure(tag, tagSize, "tag")));
    const gap = tag ? Math.max(tagSize * 0.9, s * 0.16) + (hangs ? s * DESCENT : 0) : 0;
    const pad = rules ? s * 0.6 : 0;
    const w = Math.max(...lines.map((l) => measure(l, s, "title")), tag ? measure(tag, tagSize, "tag") : 0);
    const h = (lines.length - 1) * s * TITLE_LINE + s * ASCENT + (tag ? gap + tagSize * ASCENT : 0) + pad * 2;
    if ((w <= max.w && h <= max.h && lines.length <= 4) || s < unit * 0.03) return { lines, size: s, tagSize, w, h, gap, pad };
  }
}

export function layoutPoster(
  size: PosterSize,
  frame: { width: number; height: number; faces: readonly Box[] },
  recipe: Recipe,
  words: { title: string; tag: string },
  measure: Measure,
  /** The words shrink or move until this also has a clear spot. */
  mark: Mark = { width: 2, height: 1, size_pct: 32, placement: "action" },
): PosterLayout {
  const { w: W, h: H, tag: withTag } = SIZE_INFO[size];
  const title = recipe.upper ? words.title.toUpperCase() : words.title;
  const tag = withTag && words.tag ? words.tag.toUpperCase() : null;
  const wide = W > H;
  const beside = wide && frame.width / frame.height < 1.2;
  const dest: Box = beside ? { x: W * 0.5, y: 0, w: W * 0.5, h: H } : { x: 0, y: 0, w: W, h: H };
  const area = safeArea(W, H);
  const unit = wide ? H * 0.9 : W;

  // Crops to try: along whichever side has room, nearest the faces' middle first.
  const scale = Math.max(dest.w / frame.width, dest.h / frame.height);
  const sw = dest.w / scale;
  const sh = dest.h / scale;
  const faces = mainFaces(frame.faces).map((f) => ({ x: f.x * frame.width, y: f.y * frame.height, w: f.w * frame.width, h: f.h * frame.height }));
  const mid = faces.length
    ? { x: faces.reduce((t, f) => t + f.x + f.w / 2, 0) / faces.length, y: faces.reduce((t, f) => t + f.y + f.h / 2, 0) / faces.length }
    : { x: frame.width / 2, y: frame.height * 0.45 };
  const goal = { x: clamp(mid.x - sw / 2, 0, frame.width - sw), y: clamp(mid.y - sh * 0.42, 0, frame.height - sh) };
  const steps = Array.from({ length: 21 }, (_, i) => i / 20);
  const crops = [goal, ...steps.map((t) => ({ x: (frame.width - sw) * t, y: (frame.height - sh) * t }))]
    .map((c) => {
      const inDest = faces.map((f) => ({ x: dest.x + (f.x - c.x) * scale, y: dest.y + (f.y - c.y) * scale, w: f.w * scale, h: f.h * scale }));
      const lost = inDest.reduce((t, f) => t + 1 - overlap(f, dest) / (f.w * f.h), 0);
      return { ...c, faces: inDest, lost, off: Math.hypot(c.x - goal.x, c.y - goal.y) };
    })
    .sort((a, b) => a.lost - b.lost || a.off - b.off);
  // A crop that loses more of a face than the best one does is never worth it.
  const good = crops.filter((c) => c.lost <= crops[0].lost + 0.02);

  // Beside the picture, or inside the part of a Story the app's buttons don't cover.
  const room = beside ? { x: area.x, y: area.y, w: W * 0.47 - area.x, h: area.h } : area;
  const centred = (z: Zone) => z === "bottom_center" || z === "center";
  /** A centred block stays centred on the poster, so its width is limited by the tighter side. */
  const middle = beside ? room.x + room.w / 2 : W / 2;
  const maxWidth = (z: Zone) => (centred(z) ? 2 * Math.min(middle - room.x, room.x + room.w - middle) : room.w);
  const tries = [
    ...[1, 0.85, 0.72].map((k) => [recipe.zones[0], k] as const),
    ...recipe.zones.slice(1).flatMap((z) => [1, 0.8].map((k) => [z, k] as const)),
    ...[0.6, 0.48, 0.38].flatMap((k) => recipe.zones.map((z) => [z, k] as const)),
  ];
  const at = (zone: Zone, b: Block, slide: number): Box => {
    const x = centred(zone) ? middle - b.w / 2 : room.x;
    const home = zone === "top_left" ? room.y : zone === "center" ? room.y + (room.h - b.h) / 2 : room.y + room.h - b.h;
    return { x, y: clamp(home + slide * H, room.y, room.y + room.h - b.h), w: b.w, h: b.h };
  };
  const slides = (z: Zone) => (z === "top_left" ? [0, 0.05, 0.1] : z === "center" ? [0, 0.07, -0.07, 0.14, -0.14, 0.2, -0.2] : [0, -0.05, -0.1]);

  let pick: { zone: Zone; b: Block; box: Box; crop: (typeof crops)[number]; hit: number; score: number } | null = null;
  search: for (const [zone, k] of tries) {
    const b = block(title, tag, recipe.title * unit * k, { w: maxWidth(zone), h: room.h * 0.6 }, unit, recipe.rules, !recipe.tagAbove && !recipe.upper, measure);
    for (const slide of slides(zone)) {
      const box = at(zone, b, slide);
      for (const crop of good) {
        const hit = crop.faces.reduce((t, f) => t + overlap(box, grow(f, 0.08)), 0);
        // Off the faces, but with nowhere left for the watermark: better than a hit, so keep looking.
        const tight = hit === 0 && !gapFor(W, H, mark, SMALLEST, [...crop.faces, box]);
        const score = hit + (tight ? 0.5 : 0);
        if (!pick || score < pick.score) pick = { zone, b, box, crop, hit, score };
        if (score === 0) break search;
      }
    }
  }
  const { zone, b, box, crop, hit } = pick!;

  const top = box.y + b.pad;
  const tagHeight = tag ? b.tagSize * ASCENT : 0;
  const titleTop = tag && recipe.tagAbove ? top + tagHeight + b.gap : top;
  const baselines = b.lines.map((_, i) => titleTop + b.size * ASCENT + i * b.size * TITLE_LINE);
  const align = centred(zone) ? "center" : "left";
  const ruleHalf = Math.max(b.w / 2, unit * 0.16);
  const ruleMiddle = box.x + box.w / 2;
  return {
    w: W,
    h: H,
    picture: { sx: crop.x, sy: crop.y, sw, sh, dx: dest.x, dy: dest.y, dw: dest.w, dh: dest.h },
    beside,
    faces: crop.faces,
    zone,
    align,
    x: align === "center" ? box.x + box.w / 2 : box.x,
    title: { lines: b.lines, size: b.size, baselines },
    tag: tag ? { text: tag, size: b.tagSize, baseline: recipe.tagAbove ? top + tagHeight : baselines.at(-1)! + b.gap + tagHeight } : null,
    rules: recipe.rules
      ? { ys: [box.y, box.y + box.h], from: align === "center" ? ruleMiddle - ruleHalf : box.x, to: align === "center" ? ruleMiddle + ruleHalf : box.x + ruleHalf * 2 }
      : null,
    words: box,
    clear: hit === 0,
  };
}

export type Mark = { width: number; height: number; size_pct: number; placement: Placement };

/** The least a watermark is shrunk to, as a share of the owner's size. */
const SMALLEST = 0.5;

/** The lowest spot in the safe area where the watermark fits, at `k` of its size, or null. */
function gapFor(w: number, h: number, mark: Mark, k: number, keepOff: readonly Box[]): Box | null {
  const area = safeArea(w, h);
  const { w: mw, h: mh } = place(w, h, mark.width, mark.height, [], "corner", mark.size_pct * k);
  const avoid = keepOff.map((b) => grow(b, 0.03));
  for (let j = 40; j >= 0; j--)
    for (let i = 0; i <= 20; i++) {
      const box = { x: area.x + ((area.w - mw) * i) / 20, y: area.y + ((area.h - mh) * j) / 40, w: mw, h: mh };
      if (avoid.every((b) => overlap(box, b) === 0)) return box;
    }
  return null;
}

/**
 * Where the watermark goes: the owner's own placement and size when that's clear of every face and
 * word, otherwise near the action, then a corner, then smaller. The same arithmetic as the station.
 */
export function placeMark(w: number, h: number, mark: Mark, keepOff: readonly Box[]): { box: Box; clear: boolean } {
  const avoid = keepOff.map((b): [Box, number] => [b, 1]);
  const ways = [...new Set<Placement>([mark.placement, "action", "corner"])];
  let best: { box: Box; hit: number } | null = null;
  for (const k of [1, 0.8, 0.65, SMALLEST]) {
    for (const way of ways) {
      const box = place(w, h, mark.width, mark.height, avoid, way, mark.size_pct * k);
      const hit = keepOff.reduce((t, b) => t + overlap(box, b), 0);
      if (hit === 0) return { box, clear: true };
      if (!best || hit < best.hit) best = { box, hit };
    }
    // Those three leave a wide berth, so they can miss a gap that's only just big enough.
    const gap = gapFor(w, h, mark, k, keepOff);
    if (gap) return { box: gap, clear: true };
  }
  return { box: best!.box, clear: false };
}
