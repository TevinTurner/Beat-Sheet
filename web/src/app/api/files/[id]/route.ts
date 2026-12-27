import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

/** Moves a file into a folder (or out of one). */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/files/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");
  const body = await request.json().catch(() => null);
  const folderId = body?.folderId === null ? null : isUuid(body?.folderId) ? body.folderId : undefined;
  if (folderId === undefined) return fail(400, "Choose a folder.");

  const supabase = await createClient();
  if (folderId) {
    const { data } = await supabase.from("folders").select("id").eq("id", folderId).maybeSingle();
    if (!data) return fail(404, "That folder wasn't found.");
  }
  const { data, error } = await supabase.from("files").update({ folder_id: folderId }).eq("id", id).select("id").maybeSingle();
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
