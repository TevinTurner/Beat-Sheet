import { z } from "zod";
import type { ClipHearing, CutSettings, DailiesItem } from "./dailies";
import type { FootageRow } from "./footage";
import type { DirectResult } from "./direct-client";
import {
  BeatSheetPlanSchema,
  DialogueSegmentSchema,
  PosterPlanSchema,
  SceneBeatSchema,
  SeoSocialKitSchema,
  SourceFileSchema,
  type BeatSheetPlan,
} from "./edl-schema";

/**
 * A cut saved by Auto-direct. Cuts saved before clips carried their file name and what was heard
 * still open: they match footage by length instead, and listen again on a re-roll.
 */
export const SavedClipSchema = z.object({
  id: z.string(),
  label: z.string(),
  durationSec: z.number(),
  name: z.string().nullable().optional(),
  size: z.number().nullable().optional(),
  footageId: z.string().nullable().optional(),
  hasAudio: z.boolean().optional(),
  energyPeaksSec: z.array(z.number()).optional(),
  dialogue: z.array(DialogueSegmentSchema).optional(),
});
export type SavedClip = z.output<typeof SavedClipSchema>;

export const SavedCutRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  aspect_ratio: z.enum(["9:16", "16:9"]),
  cut_format: z.string(),
  genre_trope: z.string(),
  director_note: z.string().nullable(),
  created_at: z.string(),
  edl_json: z.object({
    edl: z.array(SceneBeatSchema).min(1),
    colorLut: BeatSheetPlanSchema.shape.colorLut,
    musicDuckingDb: z.number(),
    warnings: z.array(z.string()).optional(),
    clips: z.array(SavedClipSchema),
    score: SourceFileSchema.nullable().optional(),
    stamp: SourceFileSchema.nullable().optional(),
  }),
  poster_plan_json: PosterPlanSchema,
  seo_copy_json: SeoSocialKitSchema,
});
export type SavedCut = z.output<typeof SavedCutRowSchema> & { costUsd: number };

export type PastCutsResponse = { cuts: SavedCut[]; monthUsd: number; capUsd: number };

export function planOf(cut: SavedCut): BeatSheetPlan {
  return {
    edl: cut.edl_json.edl,
    colorLut: cut.edl_json.colorLut,
    musicDuckingDb: cut.edl_json.musicDuckingDb,
    posterPlan: cut.poster_plan_json,
    seoCopy: cut.seo_copy_json,
  };
}

export function settingsOf(cut: SavedCut): CutSettings {
  return {
    aspectRatio: cut.aspect_ratio,
    cutFormat: cut.cut_format,
    genre: cut.genre_trope,
    directorNote: cut.director_note ?? "",
  };
}

export function resultOf(cut: SavedCut, monthUsd: number, capUsd: number): DirectResult {
  return {
    type: "done",
    plan: planOf(cut),
    projectId: cut.id,
    costUsd: cut.costUsd,
    monthUsd,
    capUsd,
    warnings: cut.edl_json.warnings ?? [],
  };
}

/** What was heard in a saved clip, so a re-roll doesn't listen again and sends the same words. */
export function hearingOf(clip: SavedClip): ClipHearing | undefined {
  if (clip.hasAudio === undefined || !clip.dialogue) return undefined;
  return {
    hasAudio: clip.hasAudio,
    energyPeaksSec: clip.energyPeaksSec ?? [],
    dialogue: clip.dialogue,
    note: clip.dialogue.length ? null : clip.hasAudio ? "No dialogue heard." : "No audio track.",
  };
}

/**
 * Which tray clip is which saved clip: the same name and size first, then the same name, then the
 * same length to a tenth of a second. Each tray clip is used once. Clips still being read wait.
 * Returns saved clip id → tray item id.
 */
export function matchFootage(clips: SavedClip[], items: DailiesItem[]): Map<string, string> {
  // Clips still being read or saved wait: a new id mid-upload would lose the upload's result.
  const videos = items.filter((i) => i.kind === "video" && i.status !== "reading" && i.vault?.state !== "uploading");
  const used = new Set<string>();
  const out = new Map<string, string>();
  const tests: ((c: SavedClip, i: DailiesItem) => boolean)[] = [
    (c, i) => i.id === c.id,
    (c, i) => !!c.footageId && i.footageId === c.footageId,
    (c, i) => !!c.name && i.name === c.name && i.size === c.size,
    (c, i) => !!c.name && i.name === c.name,
    (c, i) => i.duration !== null && Math.abs(i.duration - c.durationSec) < 0.1,
  ];
  for (const test of tests) {
    for (const clip of clips) {
      if (out.has(clip.id)) continue;
      const hit = videos.find((i) => !used.has(i.id) && test(clip, i));
      if (hit) {
        out.set(clip.id, hit.id);
        used.add(hit.id);
      }
    }
  }
  return out;
}

/** The saved clips that have no footage in the tray yet. */
export function missingClips(cut: SavedCut, items: DailiesItem[]): SavedClip[] {
  const ids = new Set(items.map((i) => i.id));
  return cut.edl_json.clips.filter((c) => !ids.has(c.id));
}

/**
 * Give matched tray clips the saved clip's id (the plan refers to clips by id) and what was heard,
 * and put them in the saved order. Returns the same array when nothing changes.
 */
export function relink(cut: SavedCut, items: DailiesItem[]): DailiesItem[] {
  const match = matchFootage(cut.edl_json.clips, items);
  const rename = new Map<string, SavedClip>();
  for (const clip of cut.edl_json.clips) {
    const itemId = match.get(clip.id);
    if (itemId && itemId !== clip.id) rename.set(itemId, clip);
  }
  const needsHearing = cut.edl_json.clips.some((c) => {
    const item = items.find((i) => i.id === c.id);
    return item && !item.hearing && hearingOf(c);
  });
  if (!rename.size && !needsHearing) return items;
  const next = items.map((i) => {
    const clip = rename.get(i.id) ?? (cut.edl_json.clips.find((c) => c.id === i.id) as SavedClip | undefined);
    if (!clip) return i;
    return { ...i, id: clip.id, hearing: i.hearing ?? hearingOf(clip) };
  });
  // Clip labels (CLIP 01, 02, ...) come from tray order: keep the saved order so they read the same.
  const order = new Map(cut.edl_json.clips.map((c, n) => [c.id, n]));
  const videos = next
    .filter((i) => i.kind === "video")
    .sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  let v = 0;
  return next.map((i) => (i.kind === "video" ? (videos[v++] ?? i) : i));
}

/**
 * The stored files a reopened cut still needs in the tray, each with the tray id it should take:
 * a clip takes its saved id (the plan refers to it), a score or stamp a new one. Clips are found by
 * their footage id, then name and size, then length (for cuts saved before footage was kept).
 */
export function footageFor(
  cut: SavedCut,
  library: FootageRow[],
  items: DailiesItem[],
  newId: () => string = () => crypto.randomUUID(),
): { trayId: string; row: FootageRow }[] {
  const out: { trayId: string; row: FootageRow }[] = [];
  const used = new Set(items.map((i) => i.footageId).filter(Boolean) as string[]);
  const take = (row: FootageRow | undefined, trayId: string) => {
    if (!row || used.has(row.id)) return;
    used.add(row.id);
    out.push({ trayId, row });
  };
  const videos = library.filter((r) => r.kind === "video");
  for (const clip of missingClips(cut, relink(cut, items))) {
    const row =
      videos.find((r) => r.id === clip.footageId) ??
      videos.find((r) => !used.has(r.id) && !!clip.name && r.name === clip.name && r.size === clip.size) ??
      videos.find(
        (r) => !used.has(r.id) && r.duration_sec !== null && Math.abs(r.duration_sec - clip.durationSec) < 0.1,
      );
    take(row, clip.id);
  }
  const extra = (file: SavedCut["edl_json"]["score"], kind: "audio" | "image") => {
    if (!file || items.some((i) => i.kind === kind)) return;
    take(
      library.find(
        (r) => r.kind === kind && (r.id === file.footageId || (r.name === file.name && r.size === file.size)),
      ),
      newId(),
    );
  };
  extra(cut.edl_json.score, "audio");
  extra(cut.edl_json.stamp, "image");
  return out;
}
