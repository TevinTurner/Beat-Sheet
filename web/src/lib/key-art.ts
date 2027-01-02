/**
 * Posters: which frames may be used, which have been used, and the four art directions.
 *
 * Claude looks at each frame once and says what it's good for (src/agents/keyArtAgent.ts). Everything
 * after that is worked out here, so "4 more" is free, and a frame or layout that's been used can't come
 * back. Frames from an episode are only ever taken from shots the cut may show, before the ending.
 */
import type { z } from "zod";
import {
  AntiRepeatHistorySchema,
  PosterArchetypeSchema,
  PosterExportSizeSchema,
  PosterVariationSchema,
  type CollageTileSchema,
  type ZeroGapCollageVariationSchema,
} from "../schemas/beatSheetExtensions";
import type { StylePreset } from "../schemas/creativeDirector";
import type { PoolShot } from "./cut-edit";
import type { EndingMarkers } from "./locked-ending";
import { usable } from "./usable-shot";
import type { Box } from "./watermarks";

export type PosterArchetype = z.infer<typeof PosterArchetypeSchema>;
export type PosterSize = z.infer<typeof PosterExportSizeSchema>;
export type PosterVariation = z.infer<typeof PosterVariationSchema>;
export type CollageVariation = z.infer<typeof ZeroGapCollageVariationSchema>;
export type ShotRole = z.infer<typeof CollageTileSchema>["shotRole"];
export type History = z.infer<typeof AntiRepeatHistorySchema>;
export type Grade = StylePreset["lutGrade"];
export type Eyeline = "left" | "right" | "camera" | "away";

export const ARCHETYPES = PosterArchetypeSchema.options;
export const POSTER_SIZES = PosterExportSizeSchema.options;

/** What Claude saw in a frame. */
export type FrameReading = {
  role: ShotRole;
  sharp: boolean;
  /** Burned-in words, a logo or a watermark. */
  words: boolean;
  eyeline: Eyeline;
  /** Where the eye should land, as shares of the frame. */
  focus: { x: number; y: number };
  /** How well it suits each art direction, 0 to 5. */
  fit: Record<PosterArchetype, number>;
};

/** A frame that may be used: from an episode (`at` in seconds) or a still (`at` null). */
export type Frame = {
  id: string;
  file: string;
  at: number | null;
  /** Frames of one shot look alike, so they share this. */
  shot: string;
  width: number;
  height: number;
  /** Shares of the frame. */
  faces: Box[];
  reading: FrameReading;
};

// ---------------------------------------------------------------------------------------------
// Which frames

export type Wanted = { file: string; at: number | null };
/** Most frames looked at in one go. The worker takes up to 60. */
export const MAX_LOOK = 48;
const MAX_NEW_STILLS = 16;
/** Seconds between frames worth telling apart. */
export const MIN_GAP = 0.4;

/** A picture drawn larger than this many times its own size looks soft. Landscape 1080p still fills a Story. */
export const MAX_STRETCH = 2;
/** How many times a picture is enlarged to fill a space. */
export const stretch = (pic: { width: number; height: number }, w: number, h: number) =>
  Math.max(w / pic.width, h / pic.height);
/** Too small to fill a 1080 × 1920 Story, the tallest size, and stay sharp. */
export const tooSmall = (pic: { width: number; height: number }) => stretch(pic, 1080, 1920) > MAX_STRETCH;
const EVERY = 1.1;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** The shot this moment is in, if the cut may show it as things stand; null for anything held back. */
export function shotAt(file: string, at: number, pool: readonly PoolShot[], markers: EndingMarkers): string | null {
  for (const p of pool) {
    if (p.file !== file) continue;
    const u = usable(p, markers);
    if (u && at >= u.start && at < u.end) return p.shot;
  }
  return null;
}

/** The frames still to look at: evenly through each safe shot, and stills (made ones first). */
export function framesToLook(
  pool: readonly PoolShot[],
  markers: EndingMarkers,
  stills: readonly string[],
  known: readonly Wanted[],
): Wanted[] {
  const seen = new Set(known.filter((k) => k.at === null).map((k) => k.file));
  const newStills = stills.filter((id) => !seen.has(id)).slice(0, MAX_NEW_STILLS);
  const near = (file: string, at: number) =>
    known.some((k) => k.file === file && k.at !== null && Math.abs(k.at - at) < MIN_GAP);
  const moments = pool
    .flatMap((p) => {
      const u = usable(p, markers);
      if (!u) return [];
      const length = u.end - u.start;
      const n = Math.min(6, Math.max(1, Math.round(length / EVERY)));
      return Array.from({ length: n }, (_, i) => ({
        file: p.file,
        at: r3(u.start + ((i + 0.5) * length) / n),
        charge: p.charge ?? 0,
        turn: i,
      }));
    })
    .filter((m) => !near(m.file, m.at))
    // With more than fits, one from every shot comes before a second from any.
    .sort((a, b) => a.turn - b.turn || b.charge - a.charge)
    .slice(0, MAX_LOOK - newStills.length);
  return [...newStills.map((file) => ({ file, at: null })), ...moments.map(({ file, at }) => ({ file, at }))];
}

/** Good enough for key art: sharp, and without words or a logo already on it. */
export const posterSafe = (f: Frame) => f.reading.sharp && !f.reading.words;

// ---------------------------------------------------------------------------------------------
// What's been used

/** Everything earlier rounds used. Frames from an episode go by their time, stills by their id. */
export function historyFrom(posters: readonly PosterVariation[], collages: readonly CollageVariation[]): History {
  const used = [...posters, ...collages.flatMap((c) => c.tiles)];
  const once = <T>(items: T[]) => [...new Set(items)];
  return AntiRepeatHistorySchema.parse({
    usedFrameTimestamps: once(used.flatMap((u) => u.frameTimestampSec ?? [])),
    usedAssetIds: once(used.map((u) => u.sourceAssetId)),
    usedPosterArchetypes: once(posters.map((p) => p.archetype)),
    usedCollageGeometries: once(collages.map((c) => c.geometryArchetype)),
  });
}

export const isFresh = (f: Frame, h: History) =>
  !h.usedAssetIds.includes(f.id) &&
  (f.at === null || !h.usedFrameTimestamps.some((t) => Math.abs(t - f.at!) < MIN_GAP));

// ---------------------------------------------------------------------------------------------
// The four art directions

export type FontPairing = PosterVariation["fontPairing"];
export type Zone = PosterVariation["safeTextZone"];
export type Stop = [at: number, rgb: string, alpha: number];
/** One layer of darkening: `angle` as in CSS, or an ellipse. Sizes and places in percent. */
export type Scrim =
  | { type: "linear"; angle: number; stops: Stop[] }
  | { type: "radial"; x: number; y: number; w: number; h: number; stops: Stop[] };

export type Recipe = {
  font: FontPairing;
  /** Where the words go, best first. */
  zones: Zone[];
  scrims: Scrim[];
  grade: Grade;
  grain: number;
  /** Title size as a share of the poster's width. */
  title: number;
  upper: boolean;
  /** Letter spacing, in ems. */
  tracking: number;
  tagAbove: boolean;
  rules: boolean;
  /** Fills the side of a wide poster the picture doesn't reach. */
  ground: string;
  ink: string;
};

/** How many times each direction can be laid out without repeating itself. */
export const POSTER_TAKES = 12;

/** One art direction, laid out its `take`th way: three scrims, two title sizes, tag above or below. */
export function posterRecipe(archetype: PosterArchetype, take: number): Recipe {
  const t = take % POSTER_TAKES;
  const look = t % 3;
  const big = t % 2 === 0;
  const tagAbove = t % 4 >= 2;
  if (archetype === "A_classic_editorial")
    return {
      font: "editorial_serif",
      zones: ["bottom_center", "bottom_left", "top_left", "center"],
      scrims: [
        { type: "radial", x: [50, 38, 62][look], y: [40, 36, 44][look], w: [78, 84, 84][look], h: 74, stops: [[42, "44,20,4", 0], [100, "44,20,4", 0.74]] },
        { type: "linear", angle: 0, stops: [[0, "24,10,3", 0.92], [[22, 26, 18][look], "24,10,3", 0.66], [[50, 54, 46][look], "24,10,3", 0]] },
      ],
      grade: "golden_halation",
      grain: 0.03,
      title: big ? 0.15 : 0.12,
      upper: false,
      tracking: -0.01,
      tagAbove,
      rules: false,
      ground: "#1c0d05",
      ink: "#fff6e6",
    };
  if (archetype === "B_sky_negative_space")
    return {
      font: "indie_grotesk",
      zones: ["top_left", "bottom_left", "bottom_center", "center"],
      scrims: [
        { type: "radial", x: [14, 22, 6][look], y: [10, 4, 18][look], w: [92, 120, 80][look], h: [58, 46, 70][look], stops: [[0, "9,14,24", 0.66], [55, "9,14,24", 0.3], [100, "9,14,24", 0]] },
      ],
      grade: "warm_amber_teal",
      grain: 0.02,
      title: big ? 0.125 : 0.1,
      upper: false,
      tracking: -0.02,
      tagAbove,
      rules: false,
      ground: "#0c131d",
      ink: "#ffffff",
    };
  if (archetype === "C_dramatic_split")
    return {
      font: "condensed_cinema",
      zones: ["bottom_left", "bottom_center", "top_left", "center"],
      scrims: [
        { type: "linear", angle: [0, 14, -14][look], stops: [[0, "9,9,12", 0.98], [[26, 30, 30][look], "9,9,12", 0.84], [[58, 64, 64][look], "9,9,12", 0]] },
      ],
      grade: "moody_noir",
      grain: 0.035,
      title: big ? 0.36 : 0.28,
      upper: true,
      tracking: 0,
      tagAbove,
      rules: false,
      ground: "#09090c",
      ink: "#ffffff",
    };
  return {
    font: "festival_mono",
    zones: ["center", "bottom_center", "bottom_left", "top_left"],
    scrims: [
      { type: "linear", angle: [0, 180, 90][look], stops: [[0, "17,17,16", 0.46], [100, "17,17,16", 0.24]] },
      { type: "radial", x: 50, y: 50, w: [80, 96, 70][look], h: [34, 28, 42][look], stops: [[0, "17,17,16", 0.42], [100, "17,17,16", 0]] },
    ],
    grade: "muted_35mm_grain",
    grain: 0.075,
    title: big ? 0.085 : 0.07,
    upper: true,
    tracking: 0.16,
    tagAbove,
    rules: true,
    ground: "#1b1b19",
    ink: "#f3f0e8",
  };
}

/** The scrim as the CSS it would be on a page. The canvas draws the same layers (src/lib/paint.ts). */
export const scrimCss = (scrims: readonly Scrim[]): string =>
  scrims
    .map((s) => {
      const stops = s.stops.map(([at, rgb, a]) => `rgba(${rgb},${a}) ${at}%`).join(", ");
      return s.type === "linear"
        ? `linear-gradient(${s.angle}deg, ${stops})`
        : `radial-gradient(ellipse ${s.w}% ${s.h}% at ${s.x}% ${s.y}%, ${stops})`;
    })
    .join(", ");

export const TITLE_MAX = 60;
export const TAG_MAX = 40;
export type Words = { title: string; tag: string };

/** One poster: everything needed to draw all five sizes. */
export function makePoster(archetype: PosterArchetype, take: number, frame: Frame, words: Words): PosterVariation {
  const recipe = posterRecipe(archetype, take);
  return PosterVariationSchema.parse({
    variationId: `${archetype}-${take}`,
    archetype,
    sourceAssetId: frame.id,
    ...(frame.at === null ? {} : { frameTimestampSec: frame.at }),
    titleText: words.title,
    subtitleOrEpisodeTag: words.tag,
    fontPairing: recipe.font,
    scrimGradientCss: scrimCss(recipe.scrims),
    safeTextZone: recipe.zones[0],
    expandedSizes: [...POSTER_SIZES],
  });
}

const PER_SLOT = 8;

/**
 * The next four posters: one of each art direction, each on its own unused frame, chosen for how well
 * the frame suits it and for how different the four are from each other.
 */
export function pickPosters(
  frames: readonly Frame[],
  history: History,
  take: number,
  words: Words,
): { ok: PosterVariation[] } | { error: string } {
  if (take >= POSTER_TAKES) return { error: "You've seen every layout for this cut. Pick one of the ones above." };
  const fresh = frames.filter((f) => posterSafe(f) && isFresh(f, history));
  if (fresh.length < ARCHETYPES.length)
    return {
      error: `Four posters need four unused frames, and ${fresh.length === 1 ? "1 is" : `${fresh.length} are`} left. Add stills in Dailies, or mark more shots as OK to show on the episode's page, then look at the new frames.`,
    };
  const ranked = ARCHETYPES.map((a) =>
    [...fresh].sort((x, y) => y.reading.fit[a] - x.reading.fit[a] || x.id.localeCompare(y.id)).slice(0, PER_SLOT),
  );
  let best: Frame[] = [];
  let top = -Infinity;
  const walk = (chosen: Frame[], score: number) => {
    const slot = chosen.length;
    if (slot === ARCHETYPES.length) {
      if (score > top) [best, top] = [chosen, score];
      return;
    }
    for (const f of ranked[slot]) {
      if (chosen.some((c) => c.id === f.id)) continue;
      const contrast =
        (chosen.some((c) => c.shot === f.shot) ? 0 : 0.9) + (chosen.some((c) => c.reading.role === f.reading.role) ? 0 : 0.5);
      walk([...chosen, f], score + f.reading.fit[ARCHETYPES[slot]] + contrast);
    }
  };
  walk([], 0);
  return { ok: ARCHETYPES.map((a, i) => makePoster(a, take, best[i], words)) };
}
