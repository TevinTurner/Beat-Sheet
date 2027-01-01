import "server-only";
import type { EndingMarkers } from "./locked-ending";
import type { Shot, ShotNotes } from "./shot-notes";
import { marksFrom, spoilerPoints } from "./spoilers";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Where the ending starts in each episode video, as it's marked right now. A video whose shots aren't
 * known is left out, and anything that can't be read throws, so nothing passes unchecked.
 */
export async function loadEndingMarkers(supabase: Client, fileIds: string[]): Promise<EndingMarkers> {
  const ids = [...new Set(fileIds)];
  if (!ids.length) return new Map();
  const [media, notes, marks] = await Promise.all([
    supabase.from("media_readings").select("file_id, result").in("file_id", ids).eq("status", "done"),
    supabase.from("shot_notes").select("file_id, notes").in("file_id", ids).eq("status", "done"),
    supabase.from("spoiler_marks").select("file_id, turn_at, ending_at, shots").in("file_id", ids),
  ]);
  const failed = media.error ?? notes.error ?? marks.error;
  if (failed) throw new Error(`Couldn't read the ending markers: ${failed.message}`);
  const notesOf = new Map((notes.data ?? []).map((n) => [n.file_id, n.notes as unknown as ShotNotes | null]));
  const marksOf = new Map((marks.data ?? []).map((m) => [m.file_id, marksFrom(m)]));
  const out: EndingMarkers = new Map();
  for (const m of media.data ?? []) {
    const result = m.result as { shots?: Shot[]; duration?: number } | null;
    const shots = result?.shots ?? [];
    if (!shots.length) continue;
    const { ending } = spoilerPoints(
      shots,
      notesOf.get(m.file_id) ?? null,
      marksOf.get(m.file_id) ?? null,
      Number(result?.duration) || undefined,
    );
    out.set(m.file_id, { shots, ending });
  }
  return out;
}
