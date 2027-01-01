import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { MODE_INFO } from "../lib/cuts";
import {
  AudioTrackSchema,
  BeatSheetStudioBundleSchema,
  CutFormatSchema,
  PosterExportSizeSchema,
  PosterVariationSchema,
  SoulCinemaMergeSchema,
  TimelineClipSchema,
  TitleCardClipSchema,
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
  type: "shot",
  clipId: "c",
  sourceVideoId: "v",
  sourceShotId: "sh1",
  isLockedEnding: false,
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
const card = (over: object = {}) => ({
  type: "title_card",
  clipId: "t",
  durationSec: 3,
  text: "The Spare Key",
  stylePreset: "golden",
  ...over,
});
const track = (over: object = {}) => ({
  trackId: "t",
  source: "user_upload",
  fileId: "song-1",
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
  clips: [clip({ inPointSec: 0, outPointSec: 20 })],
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
    const withOverlays = (n: number) => variant({ totalDurationSec: 12, clips: [clip({ outPointSec: 13 - n }), ...Array(n).fill(clip({ overlay }))] });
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
    ["teaser", MODE_INFO.teaser.min, MODE_INFO.teaser.max],
    ["trailer", MODE_INFO.trailer.min, MODE_INFO.trailer.max],
    ["promo", MODE_INFO.promo.min, MODE_INFO.promo.max],
    ["montage", MODE_INFO.montage.min, MODE_INFO.montage.max],
    ["teaser_15s", 12, 28],
    ["promo_30s", 28, 50],
    ["trailer_90s", 55, 95],
    ["scene_cut_120s", 60, 130],
  ])("keeps %s between %i and %i seconds", (format, min, max) => {
    const at = (totalDurationSec: number) =>
      problems(
        VideoCutVariantSchema,
        variant({ format, totalDurationSec, clips: [clip({ inPointSec: 0, outPointSec: totalDurationSec })] }),
      );
    expect(at(min)).toEqual([]);
    expect(at(max)).toEqual([]);
    expect(at(min - 0.1)).toEqual(["totalDurationSec"]);
    expect(at(max + 0.1)).toEqual(["totalDurationSec"]);
  });

  it("needs the clips to add up to the cut's length, within 1.5 seconds", () => {
    const at = (seconds: number) =>
      problems(
        VideoCutVariantSchema,
        variant({ clips: [clip({ inPointSec: 0, outPointSec: 10 }), clip({ inPointSec: 5, outPointSec: seconds - 5 })] }),
      );
    expect(at(18.5)).toEqual([]);
    expect(at(21.5)).toEqual([]);
    expect(at(18.4)).toEqual(["totalDurationSec"]);
    expect(at(21.6)).toEqual(["totalDurationSec"]);
  });

  it("counts title cards in the cut's length, and never as an overlay", () => {
    const shot = clip({ inPointSec: 0, outPointSec: 17 });
    const at = (...clips: object[]) => problems(VideoCutVariantSchema, variant({ clips }));
    expect(at(shot, card())).toEqual([]);
    expect(at(shot)).toEqual(["totalDurationSec"]);
    expect(at(shot, card({ durationSec: 4.6 }))).toEqual(["totalDurationSec"]);
  });

  it("keeps title cards to the app's own limits", () => {
    expect(problems(TitleCardClipSchema, card())).toEqual([]);
    expect(problems(TitleCardClipSchema, card({ durationSec: 0 }))).toEqual(["durationSec"]);
    expect(problems(TitleCardClipSchema, card({ durationSec: 11 }))).toEqual(["durationSec"]);
    expect(problems(TitleCardClipSchema, card({ text: "x".repeat(121) }))).toEqual(["text"]);
    expect(problems(VideoCutVariantSchema, variant({ clips: [{ ...card(), type: "sticker" }] }))).toContain(
      "clips.0.type",
    );
  });

  it.each(CutFormatSchema.options)("keeps the locked ending out of %s, unless it's the scene cut", (format) => {
    const seconds = { promo: 8, trailer: 45, promo_30s: 40, trailer_90s: 80, scene_cut_120s: 100 }[format as string] ?? 20;
    const half = seconds / 2;
    const cut = variant({
      format,
      totalDurationSec: seconds,
      clips: [
        clip({ inPointSec: 0, outPointSec: half }),
        clip({ inPointSec: half, outPointSec: seconds, isLockedEnding: true }),
      ],
    });
    expect(problems(VideoCutVariantSchema, cut)).toEqual(
      format === "scene_cut_120s" ? [] : ["clips.1.isLockedEnding"],
    );
  });

  it("needs every clip to say which shot it is and whether it's the ending", () => {
    expect(problems(TimelineClipSchema, clip({ sourceShotId: undefined }))).toEqual(["sourceShotId"]);
    expect(problems(TimelineClipSchema, clip({ isLockedEnding: undefined }))).toEqual(["isLockedEnding"]);
  });

  it("needs mute windows to end after they start", () => {
    const at = (startSec: number, endSec: number) =>
      problems(AudioTrackSchema, track({ hardMuteWindows: [{ startSec, endSec }] }));
    expect(at(6, 7)).toEqual([]);
    expect(at(7, 7)).toEqual(["hardMuteWindows.0.endSec"]);
    expect(at(8, 7)).toEqual(["hardMuteWindows.0.endSec"]);
  });

  it("points audio at a file, not a link", () => {
    expect(problems(AudioTrackSchema, track({ fileId: undefined, url: "https://example.com/a.mp3" }))).toEqual([
      "fileId",
    ]);
  });

  it("takes a Soul Cinema merge before and after its still is uploaded", () => {
    const merge = {
      mergeId: "m",
      characterAStillId: "a",
      characterBStillId: "b",
      lockFacialIdentity: true,
      lockSoulCinemaVibe: true,
      location: "Rooftop",
      wardrobeMode: "keep_original_outfits",
      facialExpressionAndBlocking: "Forehead to forehead",
      compiledSoulCinemaPrompt: "prompt",
    };
    expect(problems(SoulCinemaMergeSchema, merge)).toEqual([]);
    expect(SoulCinemaMergeSchema.parse({ ...merge, uploadedStillFileId: "f" }).uploadedStillFileId).toBe("f");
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
