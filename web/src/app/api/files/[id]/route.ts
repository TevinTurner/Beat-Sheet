import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

/** Moves a file into a folder (or out of one), or gives an episode its number ({ episode: 3 }). */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/files/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");
  const body = await request.json().catch(() => null);
  if (body && "episode" in body) return numberEpisode(id, body.episode);
  const folderId = body?.folderId === null ? null : isUuid(body?.folderId) ? body.folderId : undefined;
  if (folderId === undefined) return fail(400, "Choose a folder.");

  const supabase = await createClient();
  if (folderId) {
    const { data } = await supabase.from("folders").select("id").eq("id", folderId).maybeSingle();
    if (!data) return fail(404, "That folder wasn't found.");
  }
  const { data, error } = await supabase
    .from("files")
    .update({ folder_id: folderId })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) return fail(404, "Unknown file.");
  return NextResponse.json({ ok: true });
}

/** Deletes a file and its stored copy. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/files/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");

  const supabase = await createClient();
  const { data: file } = await supabase.from("files").select("id, storage_path").eq("id", id).maybeSingle();
  if (!file) return fail(404, "Unknown file.");
  const removed = await supabase.storage.from("vault").remove([file.storage_path]);
  if (removed.error) return fail(500, "Couldn't delete the stored copy.");
  await supabase.from("files").delete().eq("id", id);
  return NextResponse.json({ ok: true });
}

/** Files an episode under its number in its season, making the episode row if it's new. */
async function numberEpisode(id: string, value: unknown) {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < 1 || number > 999)
    return fail(400, "Enter an episode number from 1 to 999.");

  const supabase = await createClient();
  const { data: file } = await supabase.from("files").select("id, kind, season_id").eq("id", id).maybeSingle();
  if (!file) return fail(404, "Unknown file.");
  if (file.kind !== "episode") return fail(400, "Only episodes take a number.");
  if (!file.season_id) return fail(400, "File this episode under a season first.");

  const existing = await supabase
    .from("episodes")
    .select("id")
    .eq("season_id", file.season_id)
    .eq("number", number)
    .maybeSingle();
  let episodeId = existing.data?.id;
  if (!episodeId) {
    const made = await supabase.from("episodes").insert({ season_id: file.season_id, number }).select("id").single();
    if (made.error || !made.data) return fail(500, "Couldn't file the episode. Try again.");
    episodeId = made.data.id;
  }
  const { error } = await supabase.from("files").update({ episode_id: episodeId }).eq("id", id);
  if (error) return fail(500, "Couldn't file the episode. Try again.");
  return NextResponse.json({ ok: true });
}
