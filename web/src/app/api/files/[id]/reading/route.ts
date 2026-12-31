import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { readScriptFile } from "@/lib/script-reading";
import { createClient } from "@/lib/supabase/server";

/** Reads a script again (for one uploaded before reading existed, or after the reader improves). */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/files/[id]/reading">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");

  const supabase = await createClient();
  const { data: file } = await supabase
    .from("files")
    .select("id, kind, series_id, storage_path, size_bytes, status")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!file) return fail(404, "Unknown file.");
  const problem = await readScriptFile(supabase, file);
  if (problem) return fail(409, problem);
  return NextResponse.json({ ok: true });
}
