import { z } from "zod";
import { MODE_INFO, MODES } from "../lib/cuts";

// ============================================================================
// 1. TROPE CLASSIFICATION & STYLE PRESETS ("Zero-Thinking" Creative Direction)
// ============================================================================

export const TropeCategorySchema = z.enum([
  "first_spark",
  "queer_joy",
  "enemies_to_lovers",
  "slow_burn_longing",
  "secret_confrontation",
  "anxious_overwhelm",
  "grounded_drama",
]);

export const TropeStylePresetSchema = z.object({
  presetId: z.string(),
  label: z.string(), // e.g. "Heartstopper Hand-Drawn", "35mm Golden Halation", "A24 Minimalist"
  trope: TropeCategorySchema,
  allowHeartstopperOverlays: z.boolean(),
  lutGrade: z.enum(["warm_amber_teal", "golden_halation", "moody_noir", "muted_35mm_grain"]),
  pacingStyle: z.enum(["kinetic_hook", "lingering_emotional", "rhythmic_montage", "sharp_banter"]),
});

// ============================================================================
// 2. RESTRAINED HEARTSTOPPER OVERLAY GATE (Max 1–2 Earned Beats, Null Default)
// ============================================================================

export const HeartstopperOverlayTypeSchema = z.enum([
  "electric_sparks",
  "drifting_leaves",
  "tiny_hearts",
  "anxious_scribbles",
]);

export const OverlayTriggerSchema = z
  .object({
    type: HeartstopperOverlayTypeSchema,
    startTimeSec: z.number().nonnegative(),
    durationSec: z.number().min(0.6).max(2.5),
    anchorTarget: z.enum(["hands", "shoulder_behind", "background_sky", "upper_corner"]),
    maskBehindSubject: z.literal(true), // Always rotoscoped/masked behind foreground actors
    colorTintHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    audioCue: z.enum(["indie_pop_swell", "brief_room_tone_drop", "heartbeat_pulse"]),
  })
  .nullable();

// ============================================================================
// 3. MULTI-TRACK AUDIO, FREE SOURCING & DIALOGUE AUTO-DUCKING
// ============================================================================

export const AudioTrackSchema = z.object({
  trackId: z.string(),
  source: z.enum(["user_upload", "pixabay_royalty_free", "freesound_sfx"]),
  fileId: z.string(), // The song or sound in the Library; its short-lived link is made when it's played
  role: z.enum(["act1_setup_bed", "act2_climax_drop", "sfx_riser", "ambient_room_tone"]),
  cueStartOffsetSec: z.number().nonnegative(), // Skips slow intros to start right on hook/drop
  timelineStartSec: z.number().nonnegative(),
  timelineEndSec: z.number().positive(),
  baseVolume: z.number().min(0).max(1).default(0.85),
  duckedVolumeUnderDialogue: z.number().min(0.12).max(0.28).default(0.2),
  preFadeLeadSec: z.number().default(0.3), // Dips 0.3s before dialogue starts
  hardMuteWindows: z.array(
    z.object({
      startSec: z.number(),
      endSec: z.number(), // Cuts music completely for dramatic cliffhanger lines
    }).superRefine((mute, ctx) => {
      if (mute.endSec <= mute.startSec) {
        ctx.addIssue({
          code: "custom",
          path: ["endSec"],
          message: "endSec must be after startSec.",
        });
      }
    })
  ),
}).superRefine((track, ctx) => {
  if (track.timelineEndSec <= track.timelineStartSec) {
    ctx.addIssue({
      code: "custom",
      path: ["timelineEndSec"],
      message: "timelineEndSec must be after timelineStartSec.",
    });
  }
});

// ============================================================================
// 4. MULTI-CLIP TIMELINE & A/B VIDEO CUT VARIANTS (15s–120s Formats)
// ============================================================================

export const CutFormatSchema = z.enum([
  ...MODES, // The app's own formats: teaser, trailer, promo, montage (src/lib/cuts.ts)
  "teaser_15s",      // 15–25s cold-open hook + cliffhanger
  "promo_30s",       // 30–45s character/vibe spot
  "trailer_90s",     // 60–90s 3-Act structure + post-title button
  "scene_cut_120s",  // 60–120s extended emotional scene cut
]);

export const TimelineClipSchema = z.object({
  clipId: z.string(),
  sourceVideoId: z.string(),
  sourceShotId: z.string(), // Its shot in the episode's shot notes, e.g. "sh3"
  isLockedEnding: z.boolean(), // True if the shot is at or past where the ending starts
  inPointSec: z.number().nonnegative(),
  outPointSec: z.number().positive(),
  shotScale: z.enum(["wide", "medium", "close_up", "extreme_eye_closeup", "detail_insert"]),
  transitionIn: z.enum(["hard_cut", "j_cut_audio_lead", "l_cut_audio_trail", "cut_on_action"]),
  audioLeadOrTrailSec: z.number().min(-2.0).max(2.0).default(0),
  eyelineDirection: z.enum(["left_to_right", "right_to_left", "center_camera"]),
  hasSpokenDialogue: z.boolean(),
  posterSafe: z.boolean(), // True only if sharp, unblurred, and overlay-free
  overlay: OverlayTriggerSchema, // Strictly null unless earned peak + max 2 per timeline
}).superRefine((clip, ctx) => {
  if (clip.outPointSec <= clip.inPointSec) {
    ctx.addIssue({
      code: "custom",
      path: ["outPointSec"],
      message: "outPointSec must be after inPointSec.",
    });
  }
  if (clip.posterSafe && clip.overlay !== null) {
    ctx.addIssue({
      code: "custom",
      path: ["posterSafe"],
      message: "A clip with an overlay can't be posterSafe.",
    });
  }
});

export const MAX_OVERLAYS_PER_CUT = 2;

/** How far the clips' total length may be from totalDurationSec, in seconds. */
export const DURATION_TOLERANCE_SEC = 1.5;

/** The only formats that may use the locked ending; every other format keeps it out. */
export const ENDING_ALLOWED_FORMATS: readonly z.infer<typeof CutFormatSchema>[] = ["scene_cut_120s"];

/**
 * Accepted runtime for each format, in seconds (inclusive). The app's own formats keep the app's
 * lengths; the new ones are a little wider than the targets above.
 */
export const CUT_FORMAT_SECONDS: Record<z.infer<typeof CutFormatSchema>, { min: number; max: number }> = {
  teaser: MODE_INFO.teaser,
  trailer: MODE_INFO.trailer,
  promo: MODE_INFO.promo,
  montage: MODE_INFO.montage,
  teaser_15s: { min: 12, max: 28 },
  promo_30s: { min: 28, max: 50 },
  trailer_90s: { min: 55, max: 95 },
  scene_cut_120s: { min: 60, max: 130 },
};

export const VideoCutVariantSchema = z.object({
  variantId: z.enum(["A_cold_open_hook", "B_emotional_overlay_cut", "C_cliffhanger_teaser"]),
  label: z.string(),
  format: CutFormatSchema,
  totalDurationSec: z.number().positive(),
  clips: z.array(TimelineClipSchema),
  audioTracks: z.array(AudioTrackSchema),
}).superRefine((variant, ctx) => {
  const overlays = variant.clips.filter((c) => c.overlay !== null).length;
  if (overlays > MAX_OVERLAYS_PER_CUT) {
    ctx.addIssue({
      code: "custom",
      path: ["clips"],
      message: `A cut can have at most ${MAX_OVERLAYS_PER_CUT} overlays, not ${overlays}.`,
    });
  }
  const { min, max } = CUT_FORMAT_SECONDS[variant.format];
  if (variant.totalDurationSec < min || variant.totalDurationSec > max) {
    ctx.addIssue({
      code: "custom",
      path: ["totalDurationSec"],
      message: `${variant.format} must run ${min}–${max} seconds, not ${variant.totalDurationSec}.`,
    });
  }
  const clipSeconds = variant.clips.reduce((sum, c) => sum + c.outPointSec - c.inPointSec, 0);
  // The tiny allowance keeps floating-point rounding from failing a cut exactly at the limit.
  if (Math.abs(clipSeconds - variant.totalDurationSec) > DURATION_TOLERANCE_SEC + 1e-6) {
    ctx.addIssue({
      code: "custom",
      path: ["totalDurationSec"],
      message: `The clips add up to ${clipSeconds.toFixed(1)} seconds, not ${variant.totalDurationSec}.`,
    });
  }
  if (!ENDING_ALLOWED_FORMATS.includes(variant.format)) {
    variant.clips.forEach((c, i) => {
      if (!c.isLockedEnding) return;
      ctx.addIssue({
        code: "custom",
        path: ["clips", i, "isLockedEnding"],
        message: `${variant.format} can't use the locked ending.`,
      });
    });
  }
});

// ============================================================================
// 5. HIGGSFIELD SOUL CINEMA CHARACTER MERGE & SCENE REMIX
// ============================================================================

export const SoulCinemaMergeSchema = z.object({
  mergeId: z.string(),
  characterAStillId: z.string(),
  characterBStillId: z.string(),
  lockFacialIdentity: z.literal(true),
  lockSoulCinemaVibe: z.literal(true), // Preserves 35mm lens physics, skin texture & color grade
  location: z.string(), // e.g., "Golden-hour rooftop overlooking city skyline"
  wardrobeMode: z.enum(["keep_original_outfits", "custom_coordinated_swap"]),
  customWardrobeDescription: z.string().optional(),
  facialExpressionAndBlocking: z.string(), // e.g., "Forehead-to-forehead silhouette, soft vulnerable smile"
  compiledSoulCinemaPrompt: z.string(), // Copied into Higgsfield; the app never generates the image itself
  uploadedStillFileId: z.string().optional(), // The finished still, once it's uploaded from Higgsfield
});

// ============================================================================
// 6. 4-VARIATION KEY ART POSTERS -> AUTO-EXPANDS TO ALL 5 EXPORT SIZES
// ============================================================================

export const PosterArchetypeSchema = z.enum([
  "A_classic_editorial",   // Bottom-center serif, warm golden vignette, emotional close-up
  "B_sky_negative_space",  // Top-left indie typography in open sky/space, soft radial gradient
  "C_dramatic_split",      // Oversized condensed title, deep obsidian scrim, intense confrontation
  "D_minimalist_festival", // Centered title, thin hairline dividers, muted film-grain grade
]);

export const PosterExportSizeSchema = z.enum([
  "9_16_clean",
  "9_16_episode",
  "4_5_instagram_feed",
  "16_9_youtube_clean",
  "16_9_youtube_episode",
]);

export const PosterVariationSchema = z.object({
  variationId: z.string(),
  archetype: PosterArchetypeSchema,
  sourceAssetId: z.string(), // Clean video frame, Dailies still, or Soul Cinema merged still
  frameTimestampSec: z.number().optional(),
  titleText: z.string(),
  subtitleOrEpisodeTag: z.string(),
  fontPairing: z.enum(["editorial_serif", "indie_grotesk", "condensed_cinema", "festival_mono"]),
  scrimGradientCss: z.string(),
  safeTextZone: z.enum(["bottom_center", "top_left", "bottom_left", "center"]),
  expandedSizes: z.array(PosterExportSizeSchema).length(5),
}).superRefine((poster, ctx) => {
  if (new Set(poster.expandedSizes).size !== 5) {
    ctx.addIssue({
      code: "custom",
      path: ["expandedSizes"],
      message: "expandedSizes must list each of the 5 export sizes once.",
    });
  }
});

// ============================================================================
// 7. ZERO-GAP GEOMETRIC AUTO-COLLAGES (Edge-to-Edge clip-path Shards)
// ============================================================================

export const CollageGeometryArchetypeSchema = z.enum([
  "kinetic_shards",      // Interlocking diagonal wedges
  "panoramic_wedge",     // Wide top/bottom anchors sandwiching angled eye close-up
  "dutch_angle_split",   // Tilted razor cuts for high tension
  "center_diamond_focus" // Radiating edge-to-edge panels
]);

export const CollageTileSchema = z.object({
  tileIndex: z.number().int().min(0).max(4),
  sourceAssetId: z.string(),
  frameTimestampSec: z.number().optional(),
  shotRole: z.enum(["kinetic_wide", "extreme_eye_closeup", "silhouette_anchor", "detail_insert", "reaction_medium"]),
  clipPathPolygonCss: z.string(), // e.g., "polygon(0 0, 58% 0, 42% 38%, 0 46%)"
  focalPointObjectPosition: z.string(), // e.g., "50% 25%" so faces/eyes never crop off
});

export const ZeroGapCollageVariationSchema = z.object({
  collageId: z.string(),
  geometryArchetype: CollageGeometryArchetypeSchema,
  gapPx: z.literal(0), // Strictly zero borders and zero white space
  unifiedLutGrade: z.string(),
  tiles: z.array(CollageTileSchema).min(4).max(5),
});

// ============================================================================
// 8. A/B PLATFORM SEO CAPTIONS & ANTI-REPEAT SESSION MEMORY
// ============================================================================

export const SeoCaptionVariantSchema = z.object({
  variantId: z.enum(["A_cliffhanger_hook", "B_trope_search_seo", "C_youtube_ctr_pack"]),
  platform: z.enum(["tiktok_reels", "instagram_feed", "youtube_shorts_or_ep"]),
  hookLine: z.string(),
  captionBody: z.string(),
  hashtagsAndKeywords: z.array(z.string()),
});

export const AntiRepeatHistorySchema = z.object({
  usedFrameTimestamps: z.array(z.number()),
  usedAssetIds: z.array(z.string()),
  usedPosterArchetypes: z.array(PosterArchetypeSchema),
  usedCollageGeometries: z.array(CollageGeometryArchetypeSchema),
});

export const BeatSheetStudioBundleSchema = z.object({
  projectId: z.string(),
  detectedTrope: TropeCategorySchema,
  activeStylePreset: TropeStylePresetSchema,
  referenceInspoUrl: z.string().url().optional(),
  videoVariants: z.array(VideoCutVariantSchema).length(3),
  posterVariations: z.array(PosterVariationSchema).length(4),
  collageVariations: z.array(ZeroGapCollageVariationSchema).length(4),
  seoCaptionVariants: z.array(SeoCaptionVariantSchema).length(3),
  antiRepeatHistory: AntiRepeatHistorySchema,
}).superRefine((bundle, ctx) => {
  if (new Set(bundle.videoVariants.map((v) => v.variantId)).size !== 3) {
    ctx.addIssue({
      code: "custom",
      path: ["videoVariants"],
      message: "videoVariants must be one each of A, B and C.",
    });
  }
});
