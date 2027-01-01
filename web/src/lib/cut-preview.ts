import "server-only";
import { cutReadiness } from "./cut-data";
import type { createClient } from "./supabase/server";
import { requestPreview } from "./worker";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Asks the worker for a preview copy of each of the cut's episode videos that has none yet (or, with
 * `again`, whose copy failed or seems stuck). Called when an episode goes into a cut, and from the
 * beat sheet. Returns how many were asked for, or null if the worker couldn't be reached.
 */
export async function requestCutPreviews(
  supabase: Client,
  cut: { series_id: string; episode_ids: string[]; song_file_id: string | null },
  again = false,
): Promise<number | null> {
  const { previews } = await cutReadiness(supabase, cut);
  const wanted = Object.entries(previews)
    .filter(([, p]) => p.status === null || (again && p.status !== "done"))
    .map(([id]) => id);
  if (!wanted.length) return 0;
  await supabase.from("files").update({ preview_status: "working" }).in("id", wanted);
  const reached = await Promise.all(wanted.map((id) => requestPreview(id)));
  const missed = wanted.filter((_, i) => !reached[i]);
  if (missed.length) {
    await supabase.from("files").update({ preview_status: "failed" }).in("id", missed);
    return null;
  }
  return wanted.length;
}
