import "server-only";
import { SoulCinemaMergeSchema } from "../schemas/beatSheetExtensions";
import type { Row } from "./database.types";
import { compilePrompt, missingFrom, type MergeBrief, type SoulCinemaMerge } from "./soul-cinema";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;
export type SavedMerge = SoulCinemaMerge & { seriesId: string; updatedAt: string };

const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v.trim() : null);

/** Reads the Lightbox's form, or says what's wrong. The prompt itself is never taken from the browser. */
export function readBrief(body: unknown): { ok: MergeBrief } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const location = text(b.location, 300);
  const blocking = text(b.facialExpressionAndBlocking, 500);
  const outfits = text(b.customWardrobeDescription ?? "", 300);
  if (location === null || blocking === null || outfits === null) return { error: "That's too long to save." };
  const wardrobeMode = b.wardrobeMode;
  if (wardrobeMode !== "keep_original_outfits" && wardrobeMode !== "custom_coordinated_swap")
    return { error: "Choose what they're wearing." };
  const brief: MergeBrief = {
    characterAStillId: String(b.characterAStillId ?? ""),
    characterBStillId: String(b.characterBStillId ?? ""),
    location,
    wardrobeMode,
    customWardrobeDescription: outfits,
    facialExpressionAndBlocking: blocking,
  };
  const missing = missingFrom(brief);
  return missing ? { error: missing } : { ok: brief };
}

/** A saved row as the schema describes it, or null if it can't be read. */
export function mergeFrom(row: Row<"soul_merges">): SavedMerge | null {
  const read = SoulCinemaMergeSchema.safeParse({
    mergeId: row.id,
    characterAStillId: row.character_a_still_id,
    characterBStillId: row.character_b_still_id,
    lockFacialIdentity: true,
    lockSoulCinemaVibe: true,
    location: row.location,
    wardrobeMode: row.wardrobe_mode,
    customWardrobeDescription: row.custom_wardrobe ?? undefined,
    facialExpressionAndBlocking: row.expression_and_blocking,
    compiledSoulCinemaPrompt: row.compiled_prompt,
    uploadedStillFileId: row.uploaded_still_id ?? undefined,
  });
  return read.success ? { ...read.data, seriesId: row.series_id, updatedAt: row.updated_at } : null;
}

/** The saved prompts, newest first. */
export async function loadMerges(supabase: Client): Promise<SavedMerge[]> {
  const { data, error } = await supabase
    .from("soul_merges")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Couldn't read the saved prompts: ${error.message}`);
  return (data ?? []).flatMap((row) => mergeFrom(row) ?? []);
}

/** Which of these files are the owner's own stills, by id, with their series. */
async function stillsOf(supabase: Client, ids: string[]): Promise<Map<string, string | null>> {
  const { data } = await supabase
    .from("files")
    .select("id, series_id")
    .in("id", ids)
    .eq("kind", "still")
    .eq("status", "ready")
    .is("deleted_at", null);
  return new Map((data ?? []).map((f) => [f.id, f.series_id]));
}

/** Saves a prompt, compiled here: a new one, or over the one with `id`. */
export async function saveMerge(
  supabase: Client,
  brief: MergeBrief,
  id: string | null,
): Promise<{ ok: SavedMerge } | { status: number; error: string }> {
  const stills = await stillsOf(supabase, [brief.characterAStillId, brief.characterBStillId]);
  const seriesId = stills.get(brief.characterAStillId);
  if (stills.size !== 2 || !seriesId || stills.get(brief.characterBStillId) !== seriesId)
    return { status: 404, error: "Those stills aren't both in this series any more." };
  const swap = brief.wardrobeMode === "custom_coordinated_swap";
  const fields = {
    series_id: seriesId,
    character_a_still_id: brief.characterAStillId,
    character_b_still_id: brief.characterBStillId,
    location: brief.location,
    wardrobe_mode: brief.wardrobeMode,
    custom_wardrobe: swap ? (brief.customWardrobeDescription ?? null) : null,
    expression_and_blocking: brief.facialExpressionAndBlocking,
    compiled_prompt: compilePrompt(brief),
    updated_at: new Date().toISOString(),
  };
  const table = supabase.from("soul_merges");
  const { data, error } = id
    ? await table.update(fields).eq("id", id).select("*").maybeSingle()
    : await table.insert(fields).select("*").single();
  if (error) return { status: 500, error: "Couldn't save the prompt. Try again." };
  const saved = data && mergeFrom(data);
  return saved ? { ok: saved } : { status: 404, error: "That saved prompt is gone. Save it as a new one." };
}

/** Notes the finished still, once it's back from Higgsfield. */
export async function attachStill(
  supabase: Client,
  id: string,
  stillId: string,
): Promise<{ ok: SavedMerge } | { status: number; error: string }> {
  if (!(await stillsOf(supabase, [stillId])).size) return { status: 404, error: "That still wasn't found." };
  const { data, error } = await supabase
    .from("soul_merges")
    .update({ uploaded_still_id: stillId, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) return { status: 500, error: "Couldn't link the still. Try again." };
  const saved = data && mergeFrom(data);
  return saved ? { ok: saved } : { status: 404, error: "That saved prompt is gone." };
}
