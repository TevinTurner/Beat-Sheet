import "server-only";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Removes files' stored copies, thumbnails and previews, then their rows. Returns the ids removed, or null. */
export async function removeForGood(supabase: Client, ids: string[]): Promise<string[] | null> {
  const { data: rows } = await supabase
    .from("files")
    .select("id, storage_path, thumb_path, preview_path")
    .in("id", ids);
  const paths = (rows ?? []).flatMap((r) => [r.storage_path, r.thumb_path, r.preview_path].filter((p) => p !== null));
  // Frames kept from an episode for posters and collages.
  const { data: kept } = await supabase.from("key_art_frames").select("path").in("file_id", ids);
  paths.push(...(kept ?? []).flatMap((k) => k.path ?? []));
  if (paths.length) {
    const removed = await supabase.storage.from("vault").remove(paths);
    if (removed.error) return null;
  }
  // Their watermark jobs go with them (on delete cascade); copies of them stay, unlinked.
  const { error } = await supabase.from("files").delete().in("id", ids);
  return error ? null : (rows ?? []).map((r) => r.id);
}

/** Removes deleted series that no longer hold any files (their seasons, episodes and fonts go with them). */
export async function removeEmptyDeletedSeries(supabase: Client): Promise<void> {
  const { data: gone } = await supabase.from("series").select("id").not("deleted_at", "is", null);
  if (!gone?.length) return;
  const ids = gone.map((g) => g.id);
  const { data: held } = await supabase.from("files").select("series_id").in("series_id", ids);
  const empty = ids.filter((id) => !(held ?? []).some((h) => h.series_id === id));
  if (!empty.length) return;
  // Their fonts' stored files go first; the rows go with the series.
  const { data: fonts } = await supabase.from("series_fonts").select("storage_path").in("series_id", empty);
  if (fonts?.length) {
    const removed = await supabase.storage.from("vault").remove(fonts.map((f) => f.storage_path));
    if (removed.error) return;
  }
  await supabase.from("series").delete().in("id", empty);
}
