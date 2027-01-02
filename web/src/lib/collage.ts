/**
 * Collages with no gaps. Each layout starts as the whole frame and is cut by straight lines, so the
 * pieces always fill it edge to edge: nothing between them, nothing over anything. tilingProblem checks
 * that from the finished CSS polygons, for anything that's saved or read back.
 */
import { CollageGeometryArchetypeSchema, ZeroGapCollageVariationSchema } from "../schemas/beatSheetExtensions";
import type { z } from "zod";
import { isFresh, posterSafe, type CollageVariation, type Frame, type Grade, type History, type ShotRole } from "./key-art";

export type Geometry = z.infer<typeof CollageGeometryArchetypeSchema>;
export const GEOMETRIES = CollageGeometryArchetypeSchema.options;
export type Point = [x: number, y: number];
type Tile = { points: Point[]; role: ShotRole };

export const COLLAGE_SIZES = {
  "4_5_feed": { w: 1080, h: 1350, label: "Feed, 4:5" },
  "9_16_story": { w: 1080, h: 1920, label: "Story, 9:16" },
} as const;
export type CollageSize = keyof typeof COLLAGE_SIZES;

// ---------------------------------------------------------------------------------------------
// Shapes

const WHOLE: Point[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
const r2 = (x: number) => Math.round(x * 100) / 100;

const signed = (p: readonly Point[]) =>
  p.reduce((t, [x, y], i) => {
    const [nx, ny] = p[(i + 1) % p.length];
    return t + x * ny - nx * y;
  }, 0) / 2;
/** The shape's area, where the whole frame is 10,000. */
export const areaOf = (p: readonly Point[]) => Math.abs(signed(p));

/** The part of a shape on one side of the line from a to b. */
function side(shape: readonly Point[], a: Point, b: Point, which: 1 | -1): Point[] {
  const d = ([x, y]: Point) => which * ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
  return shape.flatMap((p, i) => {
    const q = shape[(i + 1) % shape.length];
    const [dp, dq] = [d(p), d(q)];
    const out: Point[] = dp >= 0 ? [p] : [];
    if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
    return out;
  });
}
/** Cuts a shape in two along a line drawn left to right (or bottom to top): [above or left, below or right]. */
const slice = (shape: readonly Point[], a: Point, b: Point): [Point[], Point[]] => [side(shape, a, b, -1), side(shape, a, b, 1)];

/** How much two convex shapes cover each other. */
function shared(a: readonly Point[], b: readonly Point[]): number {
  const turn = signed(b) > 0 ? 1 : -1;
  let out = [...a];
  for (let i = 0; i < b.length && out.length; i++) out = side(out, b[i], b[(i + 1) % b.length], turn);
  return out.length < 3 ? 0 : areaOf(out);
}

export const polygonCss = (p: readonly Point[]) => `polygon(${p.map(([x, y]) => `${r2(x)}% ${r2(y)}%`).join(", ")})`;

export function readPolygon(css: string): Point[] | null {
  const body = /^polygon\((.+)\)$/.exec(css.trim())?.[1];
  const points = body?.split(",").map((pair) => pair.trim().split(/\s+/).map((v) => (/^-?\d+(\.\d+)?%?$/.test(v) ? parseFloat(v) : NaN)));
  return points && points.length >= 3 && points.every((p) => p.length === 2 && p.every(Number.isFinite)) ? (points as Point[]) : null;
}

/** Why these pieces leave a gap or overlap, in plain words; null when they fill the frame exactly. */
export function tilingProblem(polygons: readonly string[]): string | null {
  const shapes = polygons.map(readPolygon);
  if (shapes.some((s) => !s)) return "A piece's shape can't be read.";
  const all = shapes as Point[][];
  if (all.some((s) => s.some((p) => p.some((v) => v < 0 || v > 100)))) return "A piece runs past the edge.";
  // Corners are kept to a hundredth of a percent, which can move an edge by about that much.
  const slack = 3;
  for (const [i, a] of all.entries())
    for (const b of all.slice(i + 1)) if (shared(a, b) > slack) return "Two pieces overlap.";
  return Math.abs(all.reduce((t, s) => t + areaOf(s), 0) - 10_000) > slack ? "The pieces leave a gap." : null;
}

/**
 * A piece grown outward by a hair, for drawing. Two edges drawn on exactly the same line let a thread of
 * background through, so each piece tucks under the next one painted.
 */
export function bleed(points: readonly Point[], by = 0.2): Point[] {
  const out = signed(points) > 0 ? 1 : -1;
  const n = points.length;
  const edges = points.map((p, i) => {
    const q = points[(i + 1) % n];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const len = Math.hypot(dx, dy) || 1;
    const [ox, oy] = [(out * dy * by) / len, (-out * dx * by) / len];
    return { x: p[0] + ox, y: p[1] + oy, dx, dy };
  });
  return edges.map((e, i) => {
    const f = edges[(i + n - 1) % n];
    const cross = f.dx * e.dy - f.dy * e.dx;
    if (Math.abs(cross) < 1e-6) return [e.x, e.y];
    const t = ((e.x - f.x) * e.dy - (e.y - f.y) * e.dx) / cross;
    return [f.x + f.dx * t, f.y + f.dy * t];
  });
}

/** How many ways each geometry can be laid out without repeating: mirrored four ways, at three angles. */
export const COLLAGE_TAKES = 12;

/** One geometry's pieces, its main picture first. */
export function collageTiles(geometry: Geometry, take: number): Tile[] {
  const t = take % COLLAGE_TAKES;
  const j = [0, 5, -5][Math.floor(t / 4)];
  const tiles = shapes(geometry, j);
  const flip = ([x, y]: Point): Point => [t % 2 ? 100 - x : x, t % 4 >= 2 ? 100 - y : y];
  return tiles.map(({ points, role }) => ({ role, points: points.map(flip).map(([x, y]): Point => [r2(x), r2(y)]) }));
}

function shapes(geometry: Geometry, j: number): Tile[] {
  if (geometry === "kinetic_shards") {
    const [top, bottom] = slice(WHOLE, [0, 36 + j], [100, 54 - j]);
    const [topLeft, topRight] = slice(top, [42 - j, 100], [62 + j, 0]);
    const [low, lowRight] = slice(bottom, [68 + j, 100], [46 - j, 0]);
    const [lowLeft, foot] = slice(low, [0, 84 - j], [100, 62 + j]);
    return [
      { points: topLeft, role: "kinetic_wide" },
      { points: lowRight, role: "reaction_medium" },
      { points: lowLeft, role: "extreme_eye_closeup" },
      { points: topRight, role: "silhouette_anchor" },
      { points: foot, role: "detail_insert" },
    ];
  }
  if (geometry === "panoramic_wedge") {
    const [top, rest] = slice(WHOLE, [0, 40 + j], [100, 30 - j]);
    const [eyes, low] = slice(rest, [0, 55 - j], [100, 63 + j]);
    const [lowLeft, lowRight] = slice(low, [56 + j, 100], [66 - j, 0]);
    return [
      { points: top, role: "kinetic_wide" },
      { points: eyes, role: "extreme_eye_closeup" },
      { points: lowLeft, role: "silhouette_anchor" },
      { points: lowRight, role: "detail_insert" },
    ];
  }
  if (geometry === "dutch_angle_split") {
    const tilt = 11 + j / 2;
    const [a, rest] = slice(WHOLE, [0, 32 + tilt], [100, 32 - tilt]);
    const [b, rest2] = slice(rest, [0, 53 + tilt], [100, 53 - tilt]);
    const [c, d] = slice(rest2, [0, 78 + tilt], [100, 78 - tilt]);
    return [
      { points: c, role: "reaction_medium" },
      { points: a, role: "kinetic_wide" },
      { points: b, role: "extreme_eye_closeup" },
      { points: d, role: "detail_insert" },
    ];
  }
  const top: Point = [50, 21 - j];
  const right: Point = [87 + j, 50];
  const bottom: Point = [50, 79 + j];
  const left: Point = [13 - j, 50];
  return [
    { points: [top, right, bottom, left], role: "extreme_eye_closeup" },
    { points: [[0, 0], [58, 0], top, left, [0, 44]], role: "kinetic_wide" },
    { points: [[58, 0], [100, 0], [100, 56], right, top], role: "reaction_medium" },
    { points: [[100, 56], [100, 100], [42, 100], bottom, right], role: "silhouette_anchor" },
    { points: [[42, 100], [0, 100], [0, 44], left, bottom], role: "detail_insert" },
  ];
}

// ---------------------------------------------------------------------------------------------
// Pictures inside the shapes

export type Bounds = { x: number; y: number; w: number; h: number };
/** The box around a shape, in the same percents. */
export function boundsOf(points: readonly Point[]): Bounds {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function centroid(points: readonly Point[]): Point {
  const a = signed(points) * 6;
  let [x, y] = [0, 0];
  points.forEach(([px, py], i) => {
    const [qx, qy] = points[(i + 1) % points.length];
    const k = px * qy - qx * py;
    x += (px + qx) * k;
    y += (py + qy) * k;
  });
  return [x / a, y / a];
}

/** Where the eye should land: the biggest face's eyes, or the spot Claude named. */
export function focusOf(f: Pick<Frame, "faces" | "reading">): { x: number; y: number } {
  const face = [...f.faces].sort((a, b) => b.w * b.h - a.w * a.h)[0];
  return face ? { x: face.x + face.w / 2, y: face.y + face.h * 0.45 } : f.reading.focus;
}

/** The part of a picture that fills a box, as CSS object-fit: cover with this object-position would. */
export function coverCrop(pic: { width: number; height: number }, w: number, h: number, position: string) {
  const [px, py] = position.split(" ").map((v) => parseFloat(v) / 100);
  const scale = Math.max(w / pic.width, h / pic.height);
  const [sw, sh] = [w / scale, h / scale];
  return { sx: (pic.width - sw) * px, sy: (pic.height - sh) * py, sw, sh, scale };
}

/** The object-position that brings a picture's focus to the middle of its shape, at this size. */
export function focalPosition(points: readonly Point[], f: Pick<Frame, "width" | "height" | "faces" | "reading">, size: CollageSize): string {
  const { w: W, h: H } = COLLAGE_SIZES[size];
  const b = boundsOf(points);
  const [cx, cy] = centroid(points);
  const focus = focusOf(f);
  const box = { w: (b.w * W) / 100, h: (b.h * H) / 100 };
  const { sw, sh, scale } = coverCrop(f, box.w, box.h, "0% 0%");
  const along = (at: number, target: number, full: number, part: number) =>
    full - part < 0.5 ? 50 : r2(Math.min(1, Math.max(0, (at * full - target / scale) / (full - part))) * 100);
  return `${along(focus.x, ((cx - b.x) * W) / 100, f.width, sw)}% ${along(focus.y, ((cy - b.y) * H) / 100, f.height, sh)}%`;
}

// ---------------------------------------------------------------------------------------------
// Which pictures

const PER_TILE = 8;
export const MIN_FRAMES = 5;

/** Eyes that look in toward the middle hold the collage together; eyes that look out pull it apart. */
function converges(f: Frame, points: readonly Point[]): number {
  const x = centroid(points)[0];
  const { eyeline } = f.reading;
  if (Math.abs(x - 50) < 8) return eyeline === "camera" ? 0.6 : 0;
  if (eyeline !== "left" && eyeline !== "right") return 0;
  return (x < 50) === (eyeline === "right") ? 0.8 : -0.8;
}

/** The next four collages, one of each geometry: unused frames first, each picture once in a collage. */
export function pickCollages(
  frames: readonly Frame[],
  history: History,
  take: number,
  grade: Grade,
): { ok: CollageVariation[] } | { error: string } {
  if (take >= COLLAGE_TAKES) return { error: "You've seen every layout for this cut. Pick one of the ones above." };
  const safe = frames.filter(posterSafe);
  if (safe.length < MIN_FRAMES)
    return {
      error: `A collage needs ${MIN_FRAMES} sharp frames, and ${safe.length === 1 ? "1 is" : `${safe.length} are`} ready. Add stills in Dailies, or mark more shots as OK to show on the episode's page, then look at the new frames.`,
    };
  const uses = new Map<string, number>();
  const fresh = new Set(safe.filter((f) => isFresh(f, history)).map((f) => f.id));
  const out = GEOMETRIES.map((geometry) => {
    const tiles = collageTiles(geometry, take);
    const score = (f: Frame, i: number) =>
      (f.reading.role === tiles[i].role ? 3 : 0) +
      (fresh.has(f.id) ? (i === 0 ? 5 : 2) : 0) -
      (uses.get(f.id) ?? 0) * 1.5 +
      converges(f, tiles[i].points);
    const ranked = tiles.map((_, i) =>
      [...safe].sort((a, b) => score(b, i) - score(a, i) || a.id.localeCompare(b.id)).slice(0, PER_TILE),
    );
    let best: Frame[] = [];
    let top = -Infinity;
    const walk = (chosen: Frame[], total: number) => {
      const i = chosen.length;
      if (i === tiles.length) {
        if (total > top) [best, top] = [chosen, total];
        return;
      }
      for (const f of ranked[i]) {
        if (chosen.some((c) => c.id === f.id)) continue;
        walk([...chosen, f], total + score(f, i) - (chosen.some((c) => c.shot === f.shot) ? 1 : 0));
      }
    };
    walk([], 0);
    best.forEach((f) => uses.set(f.id, (uses.get(f.id) ?? 0) + 1));
    return ZeroGapCollageVariationSchema.parse({
      collageId: `${geometry}-${take}`,
      geometryArchetype: geometry,
      gapPx: 0,
      unifiedLutGrade: grade,
      tiles: tiles.map(({ points }, i) => ({
        tileIndex: i,
        sourceAssetId: best[i].id,
        ...(best[i].at === null ? {} : { frameTimestampSec: best[i].at }),
        shotRole: best[i].reading.role,
        clipPathPolygonCss: polygonCss(points),
        focalPointObjectPosition: focalPosition(points, best[i], "4_5_feed"),
      })),
    });
  });
  const wrong = out.map((c) => tilingProblem(c.tiles.map((t) => t.clipPathPolygonCss))).find(Boolean);
  return wrong ? { error: wrong } : { ok: out };
}
