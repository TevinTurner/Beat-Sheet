import { z } from "zod";
import { LUTS } from "./security";

/**
 * The schemas that govern BeatSheet's AI director. The wire schemas below are what Claude must
 * return (the Anthropic SDK turns them into structured output and checks the number and length
 * limits itself); `sanitizePlan` then strips anything but plain text from every string, and
 * `validatePlan` (in plan-checks.ts) holds the plan to the clips and the playbook.
 */

export const TRANSITIONS = ["cut", "cross_dissolve", "dip_to_black", "flash_white", "glitch"] as const;
export const CAMERA_MOTIONS = ["static", "slow_push_in", "subtle_drift", "quick_punch"] as const;
export const DOODLES = [
  "none",
  "heartstopper_leaves",
  "electric_sparks",
  "floating_hearts",
  "comic_split_panel",
  "tension_scribbles",
] as const;
export const TEXT_STYLES = ["none", "hook_title", "timestamp_typewriter", "whisper_caption", "impact_caption"] as const;
export const POSTER_THEMES = [
  "bl_golden_hour",
  "coming_of_age_35mm",
  "revenge_noir",
  "luxury_ceo",
  "campus_autumn",
  "romcom_pop",
] as const;

export type Transition = (typeof TRANSITIONS)[number];
export type CameraMotion = (typeof CAMERA_MOTIONS)[number];
export type Doodle = (typeof DOODLES)[number];
export type TextStyle = (typeof TEXT_STYLES)[number];
export type PosterTheme = (typeof POSTER_THEMES)[number];

/** What each overlay is called on screen. Original sketch-style drawings, named by what they show. */
export const DOODLE_LABELS: Record<Doodle, string> = {
  none: "None",
  heartstopper_leaves: "Falling leaves (sketch)",
  electric_sparks: "Electric sparks",
  floating_hearts: "Floating hearts",
  comic_split_panel: "Comic split panel",
  tension_scribbles: "Tension scribbles",
};

const LUT_VALUES = LUTS.map((l) => l.value) as [string, ...string[]];

export const SceneBeatSchema = z.object({
  id: z.string().describe("A short unique id for this beat, e.g. b01."),
  sourceClipId: z.string().describe("The id of the clip this beat uses. Must be one of the clip ids given."),
  roleLabel: z.string().max(40).describe('Numbered role, e.g. "01 // COLD OPEN HOOK".'),
  trimStartSec: z.number().min(0).describe("Where the beat starts in its source clip, in seconds."),
  trimEndSec: z.number().positive().describe("Where the beat ends in its source clip, in seconds."),
  speedMultiplier: z.number().min(0.25).max(3.0),
  smoothSloMo: z.boolean(),
  blackoutVoiceover: z
    .boolean()
    .describe("Picture cuts to black with typewriter captions while this clip's dialogue plays over ducked music."),
  audioOnlyJCutSec: z
    .number()
    .min(0)
    .max(2.5)
    .describe("Seconds of this clip's dialogue that start before the picture cuts to it. 0 for none."),
  transitionIn: z.enum(TRANSITIONS),
  cameraMotion: z.enum(CAMERA_MOTIONS),
  doodleOverlay: z.enum(DOODLES),
  onScreenText: z.string().max(120).optional().describe("Plain text only. Hook titles, time cards or subtitles."),
  textStyle: z.enum(TEXT_STYLES),
});

export const PosterPlanSchema = z.object({
  keyFrameClipId: z.string(),
  keyFrameTimestampSec: z.number().min(0),
  themePreset: z.enum(POSTER_THEMES),
  tagline: z.string().max(60).describe("A wide-tracked uppercase hook."),
  seriesTitle: z.string().max(50),
  episodeBadge: z.string().max(20).describe('Shown only on the episode posters, e.g. "EP. 01".'),
});

export const SeoSocialKitSchema = z.object({
  instagramReels: z.object({
    hookLine: z.string().max(150),
    caption: z.string().max(2200),
    hashtags: z.array(z.string().max(60)).max(15),
  }),
  instagramStory: z.object({
    stickerPrompt: z.string().max(100),
    shortTeaserText: z.string().max(200),
  }),
  youtube: z.object({
    seoTitle: z.string().max(100),
    description: z.string().max(5000),
    tags: z.array(z.string().max(60)).max(20),
  }),
});

export const BeatSheetPlanSchema = z.object({
  edl: z.array(SceneBeatSchema).min(1).max(16),
  colorLut: z.enum(LUT_VALUES),
  musicDuckingDb: z.number().min(-40).max(0).describe("How far the music dips under dialogue, in dB. Usually -14."),
  posterPlan: PosterPlanSchema,
  seoCopy: SeoSocialKitSchema,
});

export type SceneBeat = z.output<typeof SceneBeatSchema>;
export type PosterPlan = z.output<typeof PosterPlanSchema>;
export type SeoSocialKit = z.output<typeof SeoSocialKitSchema>;
export type BeatSheetPlan = z.output<typeof BeatSheetPlanSchema>;

// ---------------------------------------------------------------------------------------------
// Plain text only

/** Control characters, angle brackets and backticks out; whitespace runs folded; trimmed. */
export function plainText(s: string, max: number): string {
  return s
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F<>`]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, max);
}

/** A hashtag or tag: letters, digits and underscores only, no leading #. */
export function tagText(s: string, max = 60): string {
  return s
    .replace(/^#+/, "")
    .replace(/[^\p{L}\p{N}_]/gu, "")
    .slice(0, max);
}

/** Every string in the plan, cleaned. Newlines survive only where copy is long (captions, descriptions). */
export function sanitizePlan(plan: BeatSheetPlan): BeatSheetPlan {
  const line = (s: string, max: number) => plainText(s.replace(/\s*\n\s*/g, " "), max);
  const para = (s: string, max: number) => plainText(s, max).replace(/\n{3,}/g, "\n\n");
  return {
    ...plan,
    edl: plan.edl.map((b) => ({
      ...b,
      id: line(b.id, 24),
      sourceClipId: line(b.sourceClipId, 64),
      roleLabel: line(b.roleLabel, 40),
      onScreenText: b.onScreenText === undefined ? undefined : line(b.onScreenText, 120) || undefined,
    })),
    posterPlan: {
      ...plan.posterPlan,
      keyFrameClipId: line(plan.posterPlan.keyFrameClipId, 64),
      tagline: line(plan.posterPlan.tagline, 60).toUpperCase(),
      seriesTitle: line(plan.posterPlan.seriesTitle, 50),
      episodeBadge: line(plan.posterPlan.episodeBadge, 20),
    },
    seoCopy: {
      instagramReels: {
        hookLine: line(plan.seoCopy.instagramReels.hookLine, 150),
        caption: para(plan.seoCopy.instagramReels.caption, 2200),
        hashtags: [...new Set(plan.seoCopy.instagramReels.hashtags.map((t) => tagText(t)).filter(Boolean))].slice(
          0,
          15,
        ),
      },
      instagramStory: {
        stickerPrompt: line(plan.seoCopy.instagramStory.stickerPrompt, 100),
        shortTeaserText: line(plan.seoCopy.instagramStory.shortTeaserText, 200),
      },
      youtube: {
        seoTitle: line(plan.seoCopy.youtube.seoTitle, 100),
        description: para(plan.seoCopy.youtube.description, 5000),
        tags: [...new Set(plan.seoCopy.youtube.tags.map((t) => plainText(t, 60)).filter(Boolean))].slice(0, 20),
      },
    },
  };
}

// ---------------------------------------------------------------------------------------------
// What the browser sends to /api/direct

export const DialogueSegmentSchema = z.object({
  start: z.number().min(0).max(86400),
  end: z.number().min(0).max(86400),
  text: z.string().max(400),
});
export type DialogueSegment = z.output<typeof DialogueSegmentSchema>;

export const ClipInputSchema = z.object({
  id: z.string().regex(/^[0-9a-f-]{36}$/),
  label: z.string().max(20),
  durationSec: z.number().positive().max(86400),
  width: z.number().int().positive().max(16384).nullable(),
  height: z.number().int().positive().max(16384).nullable(),
  hasAudio: z.boolean(),
  energyPeaksSec: z.array(z.number().min(0).max(86400)).max(64),
  dialogue: z.array(DialogueSegmentSchema).max(200),
});
export type ClipInput = z.output<typeof ClipInputSchema>;

export const ScoreInputSchema = z.object({
  durationSec: z.number().positive().max(86400),
  bpm: z.number().min(40).max(240).nullable(),
  beatsSec: z.array(z.number().min(0).max(86400)).max(256),
  energyPeaksSec: z.array(z.number().min(0).max(86400)).max(64),
});
export type ScoreInput = z.output<typeof ScoreInputSchema>;

/** A small JPEG still the director looks at (384 px on the long edge). */
export const FrameInputSchema = z.object({
  clipId: z.string().regex(/^[0-9a-f-]{36}$/),
  atSec: z.number().min(0).max(86400),
  dataUrl: z
    .string()
    .max(90_000)
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/),
});
export type FrameInput = z.output<typeof FrameInputSchema>;

/** At most this many stills go to the director per cut, so a request stays well under 4 MB. */
export const MAX_FRAMES = 48;

/** The file a clip, score or stamp came from, so a saved cut can find the same footage again. Never sent to the model. */
export const SourceFileSchema = z.object({
  name: z.string().max(200),
  size: z.number().int().min(0).max(1e12),
  /** The file's row in the footage vault, when it was saved there. */
  footageId: z
    .string()
    .regex(/^[0-9a-f-]{36}$/)
    .nullable()
    .optional(),
});
export type SourceFile = z.output<typeof SourceFileSchema>;

export const SourcesSchema = z.object({
  clips: z.array(SourceFileSchema.extend({ id: z.string().regex(/^[0-9a-f-]{36}$/) })).max(40),
  score: SourceFileSchema.nullable(),
  stamp: SourceFileSchema.nullable(),
});
export type Sources = z.output<typeof SourcesSchema>;

export const DirectRequestSchema = z.object({
  clips: z.array(ClipInputSchema).min(1).max(40),
  frames: z.array(FrameInputSchema).max(MAX_FRAMES),
  score: ScoreInputSchema.nullable(),
  aspectRatio: z.enum(["9:16", "16:9"]),
  cutFormat: z.enum(["15s Suspense Trailer", "30s Velocity Fan Edit", "Scene Cut"]),
  genreTrope: z.enum([
    "BL / Slow-Burn",
    "Billionaire / CEO",
    "Professor / Campus",
    "Revenge",
    "K-Drama",
    "Coming-of-Age",
    "Rom-Com",
  ]),
  directorNote: z.string().max(300),
  rerollSeed: z.number().int().min(0).max(9999).optional(),
  seriesTitle: z.string().max(60),
  sources: SourcesSchema.optional(),
});
export type DirectRequest = z.output<typeof DirectRequestSchema>;
