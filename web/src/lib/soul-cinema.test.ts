import { describe, expect, it } from "vitest";
import { SoulCinemaMergeSchema } from "../schemas/beatSheetExtensions";
import { compilePrompt, missingFrom, type MergeBrief } from "./soul-cinema";

const brief: MergeBrief = {
  characterAStillId: "a",
  characterBStillId: "b",
  location: "Golden-hour rooftop.",
  wardrobeMode: "keep_original_outfits",
  facialExpressionAndBlocking: "Forehead to forehead,\n soft smiles",
};

describe("the Soul Cinema prompt", () => {
  it("says plainly what's still missing", () => {
    expect(missingFrom(brief)).toBeNull();
    expect(missingFrom({ ...brief, characterBStillId: "" })).toBe("Choose a still for each character.");
    expect(missingFrom({ ...brief, characterBStillId: "a" })).toBe("Choose two different stills.");
    expect(missingFrom({ ...brief, location: " " })).toBe("Say where they are.");
    expect(missingFrom({ ...brief, wardrobeMode: "custom_coordinated_swap" })).toContain("outfits");
  });

  it("fits the merge schema, with the brief written in cleanly", () => {
    const prompt = compilePrompt(brief);
    expect(prompt).toContain("Location: Golden-hour rooftop.\n");
    expect(prompt).toContain("Forehead to forehead, soft smiles.");
    expect(prompt).toContain("outfit exactly as in their reference");
    const merge = { ...brief, mergeId: "m", lockFacialIdentity: true, lockSoulCinemaVibe: true };
    expect(SoulCinemaMergeSchema.safeParse({ ...merge, compiledSoulCinemaPrompt: prompt }).success).toBe(true);
  });

  it("uses the new outfits when they change", () => {
    const prompt = compilePrompt({
      ...brief,
      wardrobeMode: "custom_coordinated_swap",
      customWardrobeDescription: "matching navy coats",
    });
    expect(prompt).toContain("Wardrobe: matching navy coats.");
    expect(prompt).not.toContain("exactly as in their reference.\nMatch");
  });
});
