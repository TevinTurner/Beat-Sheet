import { describe, expect, it } from "vitest";
import {
  ARCHETYPES, MAX_STRETCH, stretch, tooSmall, framesToLook, historyFrom, isFresh, makePoster, pickPosters, POSTER_SIZES, POSTER_TAKES, posterRecipe, scrimCss, shotAt,
  type Frame, type PosterVariation, type ShotRole,
} from "./key-art";
import { layoutPoster, overlap, placeMark, SIZE_INFO, type Measure } from "./poster-layout";
import { safeArea } from "./watermarks";
import {
  areaOf, bleed, collageTiles, COLLAGE_TAKES, coverCrop, boundsOf, focalPosition, focusOf, GEOMETRIES, pickCollages, polygonCss, readPolygon, tilingProblem,
} from "./collage";
import type { PoolShot } from "./cut-edit";
import type { EndingMarkers } from "./locked-ending";

const ROLES: ShotRole[] = ["kinetic_wide", "extreme_eye_closeup", "silhouette_anchor", "detail_insert", "reaction_medium"];
const frame = (i: number, over: Partial<Frame> = {}, reading: Partial<Frame["reading"]> = {}): Frame => ({
  id: `f${String(i).padStart(2, "0")}`, file: "v", at: i * 2, shot: `v:sh${Math.floor(i / 2)}`, width: 1080, height: 1920,
  faces: [{ x: 0.3, y: 0.2, w: 0.3, h: 0.2 }], ...over,
  reading: {
    role: ROLES[i % 5], sharp: true, words: false, eyeline: i % 2 ? "left" : "right", focus: { x: 0.5, y: 0.3 },
    fit: { A_classic_editorial: i % 6, B_sky_negative_space: (i + 2) % 6, C_dramatic_split: (i + 4) % 6, D_minimalist_festival: (i * 5) % 6 }, ...reading,
  },
});
const many = (n: number) => Array.from({ length: n }, (_, i) => frame(i));
const words = { title: "The Spare Key", tag: "Episode 1" };
const none = historyFrom([], []);
const ok = <T,>(r: { ok: T } | { error: string }): T => {
  if ("error" in r) throw new Error(r.error);
  return r.ok;
};

describe("the locked ending", () => {
  const shot = (n: number, start: number, end: number, safe = true): PoolShot => ({
    id: `1.sh${n}`, file: "v", shot: `sh${n}`, episode: 1, start, end, safe, why: null, action: "", characters: [], charge: 3, line: null,
  });
  const pool = [shot(1, 0, 4), shot(2, 4, 8, false), shot(3, 8, 14), shot(4, 14, 20)];
  const markers = (ending: number | null): EndingMarkers => new Map([["v", { shots: pool.map(({ start, end }) => ({ start, end })), ending }]]);

  it("never has a frame looked at from the ending, a held-back shot or an unknown video", () => {
    const at = framesToLook(pool, markers(11), [], []).map((w) => w.at!);
    expect(at.length).toBeGreaterThan(4);
    expect(at.every((t) => t < 11 && !(t >= 4 && t < 8))).toBe(true);
    expect(framesToLook(pool, new Map(), [], [])).toEqual([]);
  });

  it("takes a frame out again when the ending moves or its shot is hidden", () => {
    expect(shotAt("v", 10, pool, markers(null))).toBe("sh3");
    expect(shotAt("v", 10, pool, markers(9))).toBeNull();
    expect(shotAt("v", 11, pool, markers(11))).toBeNull();
    expect(shotAt("v", 5, pool, markers(null))).toBeNull();
    expect(shotAt("other", 1, pool, markers(null))).toBeNull();
  });

  it("looks at each frame and still once, with every shot seen before any shot's second frame", () => {
    const first = framesToLook(pool, markers(null), ["s1", "s2"], []);
    expect(first.slice(0, 2)).toEqual([{ file: "s1", at: null }, { file: "s2", at: null }]);
    expect(new Set(first.slice(2, 5).map((w) => shotAt("v", w.at!, pool, markers(null)))).size).toBe(3);
    expect(framesToLook(pool, markers(null), ["s1", "s2"], first)).toEqual([]);
    expect(framesToLook(pool, markers(null), ["s1", "s2", "s3"], first)).toEqual([{ file: "s3", at: null }]);
  });
});

describe("four posters, then four more", () => {
  it("never repeats a frame, an id or a layout until the frames run out, then says so", () => {
    const frames = [...many(16), frame(40, { at: null, file: "still", shot: "still" })];
    const seen: PosterVariation[] = [];
    let take = 0;
    for (; ; take++) {
      const next = pickPosters(frames, historyFrom(seen, []), take, words);
      if ("error" in next) {
        expect(next.error).toMatch(/1 is left/);
        break;
      }
      expect(next.ok.map((p) => p.archetype)).toEqual(ARCHETYPES);
      seen.push(...next.ok);
    }
    expect(take).toBe(4);
    expect(new Set(seen.map((p) => p.sourceAssetId)).size).toBe(16);
    expect(new Set(seen.map((p) => p.variationId)).size).toBe(16);
  });

  it("has a different layout for every take of every direction", () => {
    for (const a of ARCHETYPES)
      expect(new Set(Array.from({ length: POSTER_TAKES }, (_, t) => JSON.stringify(posterRecipe(a, t)))).size).toBe(POSTER_TAKES);
    expect(pickPosters(many(8), none, POSTER_TAKES, words)).toHaveProperty("error");
  });

  it("keeps history of times, ids and directions, and blocks a near-identical moment", () => {
    const h = historyFrom(ok(pickPosters(many(8), none, 0, words)), []);
    expect(h.usedFrameTimestamps).toHaveLength(4);
    expect(h.usedAssetIds).toHaveLength(4);
    expect(h.usedPosterArchetypes).toEqual(ARCHETYPES);
    const used = h.usedFrameTimestamps[0];
    expect(isFresh(frame(90, { at: used + 0.1 }), h)).toBe(false);
    expect(isFresh(frame(90, { at: used + 0.9 }), h)).toBe(true);
    expect(isFresh(frame(90, { at: null }), h)).toBe(true);
  });

  it("never uses a blurred frame or one with words on it", () => {
    const frames = [...many(6), frame(20, {}, { sharp: false, fit: { A_classic_editorial: 9, B_sky_negative_space: 9, C_dramatic_split: 9, D_minimalist_festival: 9 } }), frame(21, {}, { words: true })];
    const ids = ok(pickPosters(frames, none, 0, words)).map((p) => p.sourceAssetId);
    expect(ids).not.toContain("f20");
    expect(ids).not.toContain("f21");
    expect(pickPosters(frames.slice(3), none, 0, words)).toMatchObject({ error: expect.stringMatching(/3 are left/) });
  });
});

const measure: Measure = (text, size) => text.length * size * 0.56;
const faceSets = {
  "a close-up": [{ x: 0.2, y: 0.12, w: 0.55, h: 0.36 }],
  "two people": [{ x: 0.1, y: 0.25, w: 0.25, h: 0.16 }, { x: 0.6, y: 0.3, w: 0.25, h: 0.16 }],
  "someone low in the frame": [{ x: 0.35, y: 0.68, w: 0.25, h: 0.16 }],
  "nobody": [],
};

describe("one poster, all five sizes", () => {
  it("expands to each export size once", () => {
    const p = makePoster("A_classic_editorial", 0, frame(1), words);
    expect(p.expandedSizes).toEqual(POSTER_SIZES);
    expect(new Set(p.expandedSizes).size).toBe(5);
    expect(p.scrimGradientCss).toBe(scrimCss(posterRecipe("A_classic_editorial", 0).scrims));
    expect(p).toMatchObject({ fontPairing: "editorial_serif", safeTextZone: "bottom_center", sourceAssetId: "f01", frameTimestampSec: 2 });
  });

  const marks = (["centre", "action", "corner"] as const).map((placement) => ({ width: 2000, height: 883, size_pct: 32, placement }));
  for (const [who, faces] of Object.entries(faceSets))
    for (const [shape, width, height] of [["tall", 1080, 1920], ["wide", 1920, 1080], ["square", 1200, 1200]] as const)
      it(`keeps words and watermark off ${who}, from a ${shape} picture, at every size`, () => {
        for (const a of ARCHETYPES)
          for (const size of POSTER_SIZES)
            for (const title of ["MP", "The Spare Key", "Everything We Never Said Out Loud"]) {
              const l = layoutPoster(size, { width, height, faces }, posterRecipe(a, 1), { title, tag: "Episode 1" }, measure, marks[0]);
              const at = `${a} ${size} ${title}`;
              const area = safeArea(l.w, l.h);
              expect([l.w, l.h], at).toEqual([SIZE_INFO[size].w, SIZE_INFO[size].h]);
              expect(l.clear, at).toBe(true);
              expect(l.faces.every((f) => overlap(f, l.words) === 0), at).toBe(true);
              expect(l.words.x >= area.x - 1 && l.words.y >= area.y - 1, at).toBe(true);
              expect(l.words.x + l.words.w <= area.x + area.w + 1 && l.words.y + l.words.h <= area.y + area.h + 1, at).toBe(true);
              if (l.rules) {
                // The hairlines are part of what faces and the watermark keep clear of.
                expect(l.rules.from >= l.words.x - 0.01 && l.rules.to <= l.words.x + l.words.w + 0.01, at).toBe(true);
                expect(l.rules.to - l.rules.from, at).toBeGreaterThan(200);
              }
              expect(Boolean(l.tag), at).toBe(size !== "9_16_clean" && size !== "16_9_youtube_clean");
              const { sx, sy, sw, sh } = l.picture;
              expect(sx >= -0.01 && sy >= -0.01 && sx + sw <= width + 0.01 && sy + sh <= height + 0.01, at).toBe(true);
              for (const m of marks) {
                const { box, clear } = placeMark(l.w, l.h, m, [...l.faces, l.words]);
                expect(clear, `${at} ${m.placement}`).toBe(true);
                expect([...l.faces, l.words].every((b) => overlap(b, box) === 0)).toBe(true);
              }
            }
      });

  it("says so when a face fills everything, instead of pretending", () => {
    const l = layoutPoster("9_16_episode", { width: 1080, height: 1920, faces: [{ x: 0, y: 0, w: 1, h: 1 }] }, posterRecipe("A_classic_editorial", 0), words, measure);
    expect(l.clear).toBe(false);
    expect(placeMark(l.w, l.h, { width: 2000, height: 883, size_pct: 32, placement: "centre" }, l.faces).clear).toBe(false);
  });
});

describe("frames too small to look sharp", () => {
  it("are told apart from ones that are large enough", () => {
    expect(tooSmall({ width: 360, height: 360 })).toBe(true);
    expect(tooSmall({ width: 540, height: 959 })).toBe(true);
    expect(tooSmall({ width: 540, height: 960 })).toBe(false);
    expect(tooSmall({ width: 1080, height: 1920 })).toBe(false);
    expect(tooSmall({ width: 1920, height: 1080 })).toBe(false);
    expect(stretch({ width: 360, height: 360 }, 1080, 1920)).toBeCloseTo(5.33, 2);
  });

  it("are judged by how far each size really enlarges them", () => {
    const at = (width: number, height: number) =>
      POSTER_SIZES.map((size) => {
        const { picture } = layoutPoster(size, { width, height, faces: [] }, posterRecipe("A_classic_editorial", 0), words, measure);
        return picture.dw / picture.sw > MAX_STRETCH;
      });
    expect(at(360, 360)).toEqual([true, true, true, true, true]);
    expect(at(1080, 1920)).toEqual([false, false, false, false, false]);
  });
});

describe("collages with no gaps", () => {
  it("fill the frame exactly in every geometry and every take", () => {
    const seen = new Set<string>();
    for (const g of GEOMETRIES)
      for (let t = 0; t < COLLAGE_TAKES; t++) {
        const tiles = collageTiles(g, t);
        const css = tiles.map((x) => polygonCss(x.points));
        expect(tilingProblem(css), `${g} ${t}`).toBeNull();
        expect(tiles.length).toBeGreaterThanOrEqual(4);
        // No slivers: every piece is big enough to read a face in.
        expect(Math.min(...tiles.map((x) => areaOf(x.points))), `${g} ${t}`).toBeGreaterThan(500);
        seen.add(css.join());
      }
    expect(seen.size).toBe(GEOMETRIES.length * COLLAGE_TAKES);
  });

  it("catch a gap, an overlap, a piece past the edge and a shape that can't be read", () => {
    const half = "polygon(0% 0%, 50% 0%, 50% 100%, 0% 100%)";
    expect(tilingProblem([half, "polygon(50% 0%, 100% 0%, 100% 100%, 50% 100%)"])).toBeNull();
    expect(tilingProblem([half, "polygon(51% 0%, 100% 0%, 100% 100%, 51% 100%)"])).toMatch(/gap/);
    expect(tilingProblem([half, "polygon(45% 0%, 100% 0%, 100% 100%, 45% 100%)"])).toMatch(/overlap/);
    expect(tilingProblem([half, "polygon(50% 0%, 101% 0%, 101% 100%, 50% 100%)"])).toMatch(/edge/);
    expect(tilingProblem([half, "url(#x)"])).toMatch(/read/);
    expect(readPolygon("polygon(0 0, 58% 0, 42% 38%, 0 46%)")).toHaveLength(4);
  });

  it("are drawn a hair larger, so no thread of background shows at a join", () => {
    for (const g of GEOMETRIES)
      for (const { points } of collageTiles(g, 3)) expect(areaOf(bleed(points))).toBeGreaterThan(areaOf(points));
  });

  it("put each picture's face inside its own piece, at both sizes", () => {
    for (const g of GEOMETRIES)
      for (const size of ["4_5_feed", "9_16_story"] as const)
        for (const { points } of collageTiles(g, 0)) {
          const f = frame(1);
          const b = boundsOf(points);
          const [W, H] = size === "4_5_feed" ? [1080, 1350] : [1080, 1920];
          const c = coverCrop(f, (b.w * W) / 100, (b.h * H) / 100, focalPosition(points, f, size));
          const focus = focusOf(f);
          expect(focus.x * f.width).toBeGreaterThan(c.sx);
          expect(focus.x * f.width).toBeLessThan(c.sx + c.sw);
          expect(focus.y * f.height).toBeGreaterThan(c.sy);
          expect(focus.y * f.height).toBeLessThan(c.sy + c.sh);
        }
  });

  it("use each picture once in a collage, and put unused ones first in the next four", () => {
    const frames = many(40);
    const first = ok(pickCollages(frames, none, 0, "moody_noir"));
    expect(first.map((c) => c.geometryArchetype)).toEqual(GEOMETRIES);
    for (const c of first) {
      expect(c.gapPx).toBe(0);
      expect(c.unifiedLutGrade).toBe("moody_noir");
      expect(new Set(c.tiles.map((t) => t.sourceAssetId)).size).toBe(c.tiles.length);
    }
    const h = historyFrom([], first);
    expect(h.usedCollageGeometries).toEqual(GEOMETRIES);
    const second = ok(pickCollages(frames, h, 1, "moody_noir"));
    for (const c of second) expect(h.usedAssetIds).not.toContain(c.tiles[0].sourceAssetId);
    expect(new Set([...first, ...second].map((c) => c.tiles.map((t) => t.clipPathPolygonCss).join())).size).toBe(8);
    expect(pickCollages(many(4), none, 0, "moody_noir")).toMatchObject({ error: expect.stringMatching(/needs 5/) });
    expect(pickCollages(frames, none, COLLAGE_TAKES, "moody_noir")).toHaveProperty("error");
  });
});
