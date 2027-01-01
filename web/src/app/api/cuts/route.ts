import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { checkSettings } from "@/lib/cut-data";
import { emptyCut, readSettings } from "@/lib/cuts";
import { requestCutPreviews } from "@/lib/cut-preview";
import { createClient } from "@/lib/supabase/server";

/** Set up a cut: saves its settings and its first version (empty until the first cut is made). */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const read = readSettings(await request.json().catch(() => null));
  if ("error" in read) return fail(400, read.error);
  const supabase = await createClient();
  const checked = await checkSettings(supabase, read.ok);
  if ("error" in checked) return fail(400, checked.error);

  const { data: cut, error } = await supabase
    .from("cuts")
    .insert({
      series_id: checked.seriesId,
      title: checked.title,
      mode: read.ok.mode,
      episode_ids: read.ok.episodeIds,
      song_file_id: read.ok.songId,
      reveal: read.ok.reveal,
      platform: read.ok.platform,
    })
    .select("id")
    .single();
  if (error || !cut) return fail(500, "Couldn't save the cut. Try again.");
  const version = await supabase
    .from("cut_versions")
    .insert({ cut_id: cut.id, number: 1, made_by: "setup", cut: emptyCut() });
  if (version.error) {
    await supabase.from("cuts").delete().eq("id", cut.id);
    return fail(500, "Couldn't save the cut. Try again.");
  }
  // The first time an episode goes into a cut, its preview copy is made for the beat sheet.
  await requestCutPreviews(supabase, {
    series_id: checked.seriesId,
    episode_ids: read.ok.episodeIds,
    song_file_id: read.ok.songId,
  });
  return NextResponse.json({ id: cut.id });
}
