import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { requestCutPreviews } from "@/lib/cut-preview";
import { createClient } from "@/lib/supabase/server";

/**
 * Asks for the preview copies the beat sheet plays: any of the cut's episode videos without one,
 * and with `{ again: true }` any whose copy failed or got stuck. Free: it's the worker's own ffmpeg.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/cuts/[id]/preview">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown cut.");
  const body = (await request.json().catch(() => null)) as { again?: unknown } | null;
  const supabase = await createClient();
  const { data: cut } = await supabase
    .from("cuts")
    .select("series_id, episode_ids, song_file_id")
    .eq("id", id)
    .maybeSingle();
  if (!cut) return fail(404, "That cut wasn't found.");
  const asked = await requestCutPreviews(supabase, cut, body?.again === true);
  if (asked === null) return fail(502, "Couldn't reach the worker. Try again in a minute.");
  return NextResponse.json({ asked });
}
