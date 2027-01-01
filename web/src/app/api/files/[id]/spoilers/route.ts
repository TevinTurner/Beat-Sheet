import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import type { Shot } from "@/lib/shot-notes";
import { parseMarks } from "@/lib/spoilers";
import { createClient } from "@/lib/supabase/server";

/**
 * Saves the owner's spoiler marks for one episode video: where the story turns, where the ending
 * starts, and "show" or "keep out" on any shot. Cuts made from now on use them; the worker still
 * never lets anything past the cutoff in.
 */
export async function PUT(request: NextRequest, ctx: RouteContext<"/api/files/[id]/spoilers">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");
  const body = await request.json().catch(() => null);

  const supabase = await createClient();
  const [{ data: file }, { data: media }] = await Promise.all([
    supabase.from("files").select("id, kind, status, source_file_id").eq("id", id).is("deleted_at", null).maybeSingle(),
    supabase.from("media_readings").select("status, result").eq("file_id", id).maybeSingle(),
  ]);
  if (!file || file.kind !== "episode" || file.status !== "ready" || file.source_file_id)
    return fail(404, "Unknown episode video.");
  const result = media?.status === "done" ? (media.result as { shots?: Shot[]; duration?: number } | null) : null;
  const shots = result?.shots ?? [];
  if (!shots.length) return fail(409, "The episode's shots haven't been found yet.");
  const duration = Number(result?.duration) || shots.at(-1)!.end;

  const marks = parseMarks(body, shots.length, duration);
  if (typeof marks === "string") return fail(400, marks);
  const { error } = await supabase
    .from("spoiler_marks")
    .upsert({ file_id: id, ...marks, updated_at: new Date().toISOString() }, { onConflict: "file_id" });
  if (error) return fail(500, "Couldn't save your marks. Try again.");
  return NextResponse.json({ ok: true });
}
