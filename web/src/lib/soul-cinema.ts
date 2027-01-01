/** The Soul Cinema prompt: written here, pasted into Higgsfield by hand. Beat Sheet never makes the image. */
import type { z } from "zod";
import type { SoulCinemaMergeSchema } from "../schemas/beatSheetExtensions";

export type SoulCinemaMerge = z.infer<typeof SoulCinemaMergeSchema>;
export type MergeBrief = Omit<
  SoulCinemaMerge,
  "mergeId" | "lockFacialIdentity" | "lockSoulCinemaVibe" | "compiledSoulCinemaPrompt" | "uploadedStillFileId"
>;

const clean = (s: string) => s.replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");

/** What the prompt still needs, in plain words; null when it can be copied. */
export function missingFrom(b: MergeBrief): string | null {
  if (!b.characterAStillId || !b.characterBStillId) return "Choose a still for each character.";
  if (b.characterAStillId === b.characterBStillId) return "Choose two different stills.";
  if (!clean(b.location)) return "Say where they are.";
  if (!clean(b.facialExpressionAndBlocking)) return "Say how they're standing and what shows on their faces.";
  if (b.wardrobeMode === "custom_coordinated_swap" && !clean(b.customWardrobeDescription ?? ""))
    return "Describe the outfits, or keep the originals.";
  return null;
}

/** The prompt to paste into Higgsfield, with the two stills attached there as references. */
export function compilePrompt(b: MergeBrief): string {
  const wardrobe =
    b.wardrobeMode === "keep_original_outfits"
      ? "Keep each character's outfit exactly as in their reference."
      : `Wardrobe: ${clean(b.customWardrobeDescription ?? "")}.`;
  return [
    "Cinematic 35mm film still of two characters together in one frame.",
    "Character A is the person in reference image 1. Character B is the person in reference image 2.",
    "Keep both faces, hair, skin tone and build exactly as in their references.",
    `Location: ${clean(b.location)}.`,
    `Expression and blocking: ${clean(b.facialExpressionAndBlocking)}.`,
    wardrobe,
    "Match the references' lens, skin texture, film grain and colour grade. Natural light, one clear focal plane.",
    "No text, logos or borders.",
  ].join("\n");
}
