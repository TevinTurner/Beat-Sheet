import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Everything the Library and Home show, read as the signed-in owner (row-level rules apply). */
export async function loadLibrary() {
  const supabase = await createClient();
  const [series, seasons, episodes, folders, files] = await Promise.all([
    supabase.from("series").select("id, title, description").order("created_at"),
    supabase.from("seasons").select("id, series_id, number").order("number"),
    supabase.from("episodes").select("id, season_id, number, title, synopsis").order("number"),
    supabase.from("folders").select("id, name").order("name"),
    supabase
      .from("files")
      .select(
        "id, kind, series_id, season_id, episode_id, folder_id, original_name, size_bytes, status, reject_reason, note, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);
  return {
    failed: [series, seasons, episodes, folders, files].some((r) => r.error),
    data: {
      series: series.data ?? [],
      seasons: seasons.data ?? [],
      episodes: episodes.data ?? [],
      folders: folders.data ?? [],
      files: files.data ?? [],
    },
  };
}
