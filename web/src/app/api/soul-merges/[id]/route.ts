import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { attachStill, readBrief, saveMerge } from "@/lib/soul-merges";
import { createClient } from "@/lib/supabase/server";

/** Changes a saved prompt, or (with `uploadedStillFileId` alone) links the still it made. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/soul-merges/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown prompt.");
  const body = (await request.json().catch(() => null)) as { uploadedStillFileId?: unknown } | null;
  const supabase = await createClient();
  if (isUuid(body?.uploadedStillFileId)) {
    const linked = await attachStill(supabase, id, body.uploadedStillFileId);
    return "ok" in linked ? NextResponse.json({ merge: linked.ok }) : fail(linked.status, linked.error);
  }
  const read = readBrief(body);
  if ("error" in read) return fail(400, read.error);
  const saved = await saveMerge(supabase, read.ok, id);
  return "ok" in saved ? NextResponse.json({ merge: saved.ok }) : fail(saved.status, saved.error);
}

/** Removes a saved prompt. Its stills stay. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/soul-merges/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown prompt.");
  const supabase = await createClient();
  const { error } = await supabase.from("soul_merges").delete().eq("id", id);
  return error ? fail(500, "Couldn't delete the prompt. Try again.") : NextResponse.json({ ok: true });
}
