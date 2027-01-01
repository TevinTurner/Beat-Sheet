import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  AudioTrackSchema,
  BeatSheetStudioBundleSchema,
  PosterExportSizeSchema,
  PosterVariationSchema,
  TimelineClipSchema,
  VideoCutVariantSchema,
} from "./beatSheetExtensions";

const overlay = {
  type: "tiny_hearts",
  startTimeSec: 1,
  durationSec: 1,
  anchorTarget: "hands",
  maskBehindSubject: true,
  colorTintHex: "#ffffff",
  audioCue: "heartbeat_pulse",
};
const clip = (over: object = {}) => ({
  clipId: "c",
  sourceVideoId: "v",
  inPointSec: 1,
  outPointSec: 2,
  shotScale: "wide",
  transitionIn: "hard_cut",
  eyelineDirection: "center_camera",
  hasSpokenDialogue: false,
  posterSafe: false,
  overlay: null,
  ...over,
});
const track = (over: object = {}) => ({
  trackId: "t",
  source: "user_upload",
  url: "https://example.com/song.mp3",
  role: "act1_setup_bed",
  cueStartOffsetSec: 0,
  timelineStartSec: 5,
  timelineEndSec: 10,
  hardMuteWindows: [],
  ...over,
});
const variant = (over: object = {}) => ({
  variantId: "A_cold_open_hook",
  label: "A",
  format: "teaser_15s",
  totalDurationSec: 20,
  clips: [clip()],
  audioTracks: [track()],
  ...over,
});
const poster = (over: object = {}) => ({
  variationId: "p",
  archetype: "A_classic_editorial",
  sourceAssetId: "a",
  titleText: "Title",
  subtitleOrEpisodeTag: "Episode 1",
  fontPairing: "editorial_serif",
  scrimGradientCss: "none",
  safeTextZone: "center",
  expandedSizes: PosterExportSizeSchema.options,
  ...over,
});
const collage = {
  collageId: "c",
  geometryArchetype: "kinetic_shards",
  gapPx: 0,
  unifiedLutGrade: "warm",
  tiles: [0, 1, 2, 3].map((tileIndex) => ({
    tileIndex,
    sourceAssetId: "a",
    shotRole: "kinetic_wide",
    clipPathPolygonCss: "polygon(0 0, 100% 0, 0 100%)",
    focalPointObjectPosition: "50% 25%",
  })),
};
const caption = {
  variantId: "A_cliffhanger_hook",
  platform: "tiktok_reels",
  hookLine: "h",
  captionBody: "b",
  hashtagsAndKeywords: [],
};
const bundle = (variantIds: string[]) => ({
  projectId: "p",
  detectedTrope: "queer_joy",
  activeStylePreset: {
    presetId: "p",
    label: "l",
    trope: "queer_joy",
    allowHeartstopperOverlays: true,
    lutGrade: "golden_halation",
    pacingStyle: "kinetic_hook",
  },
  videoVariants: variantIds.map((variantId) => variant({ variantId })),
  posterVariations: Array(4).fill(poster()),
  collageVariations: Array(4).fill(collage),
  seoCaptionVariants: Array(3).fill(caption),
  antiRepeatHistory: {
    usedFrameTimestamps: [],
    usedAssetIds: [],
    usedPosterArchetypes: [],
    usedCollageGeometries: [],
  },
});

/** Where each problem is, as dotted paths; empty when the value is accepted. */
const problems = (schema: z.ZodType, value: unknown) =>
  (schema.safeParse(value).error?.issues ?? []).map((i) => i.path.join("."));

describe("beat sheet extension rules", () => {
  it("allows two overlays in a cut, not three", () => {
    const withOverlays = (n: number) => variant({ clips: [clip(), ...Array(n).fill(clip({ overlay }))] });
    expect(problems(VideoCutVariantSchema, withOverlays(2))).toEqual([]);
    expect(problems(VideoCutVariantSchema, withOverlays(3))).toEqual(["clips"]);
  });

  it("needs clips and audio tracks to end after they start", () => {
    expect(problems(TimelineClipSchema, clip())).toEqual([]);
    expect(problems(TimelineClipSchema, clip({ inPointSec: 2 }))).toEqual(["outPointSec"]);
    expect(problems(TimelineClipSchema, clip({ inPointSec: 9 }))).toEqual(["outPointSec"]);
    expect(problems(AudioTrackSchema, track())).toEqual([]);
    expect(problems(AudioTrackSchema, track({ timelineStartSec: 10 }))).toEqual(["timelineEndSec"]);
    expect(problems(AudioTrackSchema, track({ timelineStartSec: 11 }))).toEqual(["timelineEndSec"]);
  });

  it("keeps clips with an overlay off posters", () => {
    expect(problems(TimelineClipSchema, clip({ posterSafe: true }))).toEqual([]);
    expect(problems(TimelineClipSchema, clip({ overlay }))).toEqual([]);
    expect(problems(TimelineClipSchema, clip({ posterSafe: true, overlay }))).toEqual(["posterSafe"]);
  });

  it.each([
    ["teaser_15s", 12, 28],
    ["promo_30s", 28, 50],
    ["trailer_90s", 55, 95],
    ["scene_cut_120s", 60, 130],
  ])("keeps %s between %i and %i seconds", (format, min, max) => {
    const at = (totalDurationSec: number) =>
      problems(VideoCutVariantSchema, variant({ format, totalDurationSec }));
    expect(at(min)).toEqual([]);
    expect(at(max)).toEqual([]);
    expect(at(min - 0.1)).toEqual(["totalDurationSec"]);
    expect(at(max + 0.1)).toEqual(["totalDurationSec"]);
  });

  it("needs five different poster sizes", () => {
    const [first, , ...rest] = PosterExportSizeSchema.options;
    expect(problems(PosterVariationSchema, poster())).toEqual([]);
    expect(problems(PosterVariationSchema, poster({ expandedSizes: [first, first, ...rest] }))).toEqual([
      "expandedSizes",
    ]);
  });

  it("needs one each of the A, B and C cuts in a bundle", () => {
    const [a, b, c] = ["A_cold_open_hook", "B_emotional_overlay_cut", "C_cliffhanger_teaser"];
    expect(problems(BeatSheetStudioBundleSchema, bundle([a, b, c]))).toEqual([]);
    expect(problems(BeatSheetStudioBundleSchema, bundle([a, b, b]))).toEqual(["videoVariants"]);
  });
});
