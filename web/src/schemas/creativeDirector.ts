/**
 * What the creative director agent keeps and returns, built on beatSheetExtensions.ts:
 *   TropePlaybook: what's working for a trope, researched once and kept.
 *   InspoReading: the rhythm and layout of one link or inspiration file.
 *   VideoSet: the A/B/C cuts, held to the studio bundle's own rules for the parts that exist today.
 *     (BeatSheetStudioBundleSchema also needs posters, collages and captions, which aren't built.)
 */
import { z } from "zod";
import { BeatSheetStudioBundleSchema, TropeCategorySchema, TropeStylePresetSchema } from "./beatSheetExtensions";

export type Trope = z.infer<typeof TropeCategorySchema>;
export type StylePreset = z.infer<typeof TropeStylePresetSchema>;

/** The most a playbook keeps of each note written in sentences. */
export const SENTENCES_MAX = 700;
const words = (max: number) => z.string().trim().min(1).max(max);

export const TropePlaybookSchema = z
  .object({
    trope: TropeCategorySchema,
    /** How fast the strongest posts open and cut. */
    hookBySec: z.number().min(0.3).max(10),
    averageShotSec: z.number().min(0.3).max(15),
    hookPacing: words(SENTENCES_MAX),
    /** How far into a cut the music usually drops, from 0 to 1. */
    audioDropAt: z.number().min(0).max(1),
    audioDropTiming: words(SENTENCES_MAX),
    visualTrends: z.array(words(200)).min(1).max(6),
    musicMoods: z.array(words(60)).min(1).max(4),
    stylePresets: z.array(TropeStylePresetSchema).min(3).max(4),
  })
  .superRefine((p, ctx) => {
    if (new Set(p.stylePresets.map((s) => s.presetId)).size !== p.stylePresets.length)
      ctx.addIssue({ code: "custom", path: ["stylePresets"], message: "Each style needs its own id." });
    if (p.stylePresets.some((s) => s.trope !== p.trope))
      ctx.addIssue({ code: "custom", path: ["stylePresets"], message: "A style must belong to this trope." });
  });
export type TropePlaybook = z.infer<typeof TropePlaybookSchema>;

export const InspoReadingSchema = z.object({
  /** measured: a video's real cuts. image: a poster or collage that was looked at. page: only what a web page says. */
  basis: z.enum(["measured", "image", "page"]),
  averageShotSec: z.number().positive().max(3600).nullable(),
  hookBySec: z.number().nonnegative().max(3600).nullable(),
  cutsInFirst3Sec: z.number().int().nonnegative().nullable(),
  pacing: words(SENTENCES_MAX),
  layout: words(SENTENCES_MAX),
  look: words(SENTENCES_MAX),
});
export type InspoReading = z.infer<typeof InspoReadingSchema>;

const bundle = BeatSheetStudioBundleSchema.shape;
export const VideoSetSchema = z
  .object({
    projectId: bundle.projectId,
    detectedTrope: bundle.detectedTrope,
    activeStylePreset: bundle.activeStylePreset,
    referenceInspoUrl: bundle.referenceInspoUrl,
    videoVariants: bundle.videoVariants,
    /** What the app changed or couldn't get, in plain words, by variant. */
    notes: z.record(z.string(), z.array(z.string().max(300)).max(20)),
  })
  .superRefine((set, ctx) => {
    if (new Set(set.videoVariants.map((v) => v.variantId)).size !== 3)
      ctx.addIssue({
        code: "custom",
        path: ["videoVariants"],
        message: "videoVariants must be one each of A, B and C.",
      });
    if (set.activeStylePreset.trope !== set.detectedTrope)
      ctx.addIssue({ code: "custom", path: ["activeStylePreset"], message: "The style must belong to the trope." });
  });
export type VideoSet = z.infer<typeof VideoSetSchema>;
