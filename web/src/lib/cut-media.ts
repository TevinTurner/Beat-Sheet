import "server-only";
import type { CutRow, cutReadiness } from "./cut-data";
import { loadSeriesFonts } from "./font-data";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** How long the player's signed addresses last: longer than a working session on one cut. */
const MEDIA_SECONDS = 4 * 60 * 60;

/** How a cut's preview copies stand: none asked for yet, being made, all made, or one failed. */
export type PreviewState = "none" | "working" | "done" | "failed";

/** What the player needs to play a cut: signed preview copies and song, and the series' fonts. */
export async function cutMedia(
  supabase: Client,
  cut: Pick<CutRow, "series_id" | "song_file_id">,
  ready: Awaited<ReturnType<typeof cutReadiness>>,
) {
  // The preview copies and the song, as short-lived signed addresses for the beat sheet's player.
  const previewPaths = Object.values(ready.previews).flatMap((p) => (p.path ? [p.path] : []));
  const { data: songRow } = cut.song_file_id
    ? await supabase.from("files").select("storage_path").eq("id", cut.song_file_id).maybeSingle()
    : { data: null };
  const paths = [...previewPaths, ...(songRow ? [songRow.storage_path] : [])];
  const { data: signed } = paths.length
    ? await supabase.storage.from("vault").createSignedUrls(paths, MEDIA_SECONDS)
    : { data: [] };
  const urlOf = new Map((signed ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : [])));
  const fonts = (await loadSeriesFonts(supabase, [cut.series_id]))[cut.series_id];
  const media = {
    fonts,
    videos: Object.fromEntries(
      Object.entries(ready.previews).map(([fileId, p]) => [fileId, p.path ? (urlOf.get(p.path) ?? null) : null]),
    ),
    song: songRow && ready.beats.length >= 8 ? (urlOf.get(songRow.storage_path) ?? null) : null,
  };
  const statuses = Object.values(ready.previews).map((p) => p.status);
  const previews: PreviewState = statuses.includes("failed")
    ? "failed"
    : statuses.includes(null)
      ? "none"
      : statuses.includes("working")
        ? "working"
        : "done";
  return { media, previews };
}
