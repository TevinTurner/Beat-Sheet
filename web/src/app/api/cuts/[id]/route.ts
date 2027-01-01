import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { checkSettings } from "@/lib/cut-data";
import { readSettings } from "@/lib/cuts";
import { requestCutPreviews } from "@/lib/cut-preview";
import { createClient } from "@/lib/supabase/server";

/** Changes a cut's settings (the same form as Set up a cut). Its versions stay as they are. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/cuts/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown cut.");
  const read = readSettings(await request.json().catch(() => null));
  if ("error" in read) return fail(400, read.error);
  const supabase = await createClient();
  const { data: current } = await supabase.from("cuts").select("series_id").eq("id", id).maybeSingle();
  if (!current) return fail(404, "That cut wasn't found.");
  const checked = await checkSettings(supabase, read.ok);
  if ("error" in checked) return fail(400, checked.error);
  if (checked.seriesId !== current.series_id) return fail(400, "A cut stays in its series.");

  const { error } = await supabase
    .from("cuts")
    .update({
      title: checked.title,
      mode: read.ok.mode,
      episode_ids: read.ok.episodeIds,
      song_file_id: read.ok.songId,
      reveal: read.ok.reveal,
      platform: read.ok.platform,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return fail(500, "Couldn't save the change. Try again.");
  // An episode just added to the cut gets its preview copy made for the beat sheet.
  await requestCutPreviews(supabase, {
    series_id: current.series_id,
    episode_ids: read.ok.episodeIds,
    song_file_id: read.ok.songId,
  });
  return NextResponse.json({ ok: true });
}

/** Deletes a cut and all its versions. The episodes, song and files are untouched. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/cuts/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown cut.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("cuts").delete().eq("id", id).select("id");
  if (error) return fail(500, "Couldn't delete the cut. Try again.");
  if (!data?.length) return fail(404, "That cut wasn't found.");
  return NextResponse.json({ ok: true });
}
