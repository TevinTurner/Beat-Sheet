import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { collectionName, COLLECTION_NAME_MAX } from "@/lib/collections";
import { createClient } from "@/lib/supabase/server";

/** Renames a collection: { name }. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/collections/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown collection.");
  const name = collectionName((await request.json().catch(() => null))?.name);
  if (!name) return fail(400, `Give the collection a name (up to ${COLLECTION_NAME_MAX} characters).`);

  const supabase = await createClient();
  const { data, error } = await supabase.from("collections").update({ name }).eq("id", id).select("id").maybeSingle();
  if (error?.code === "23505") return fail(409, "You already have a collection with that name.");
  if (error || !data) return fail(404, "Unknown collection.");
  return NextResponse.json({ ok: true });
}

/** Deletes a collection. Its files stay where they are; only the collection goes. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/collections/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown collection.");
  const supabase = await createClient();
  const { data, error } = await supabase.from("collections").delete().eq("id", id).select("id").maybeSingle();
  if (error || !data) return fail(404, "Unknown collection.");
  return NextResponse.json({ ok: true });
}
