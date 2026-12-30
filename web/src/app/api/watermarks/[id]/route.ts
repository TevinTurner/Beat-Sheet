import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { cleanName, readSettings, type Settings } from "@/lib/watermarks";

/** Edits a watermark: { name, size, opacity, placement } and/or { isDefault: true }. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/watermarks/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown watermark.");
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Nothing to change.");

  const settings = readSettings(body);
  if ("error" in settings) return fail(400, settings.error);
  const update: Partial<Settings> & { name?: string; is_default?: boolean } = { ...settings.ok };
  if ("name" in body) {
    const name = cleanName(body.name);
    if (!name) return fail(400, "Give the watermark a name (up to 60 characters).");
    update.name = name;
  }

  const supabase = await createClient();
  const { data: mark } = await supabase.from("watermarks").select("id, width_px").eq("id", id).maybeSingle();
  if (!mark || !mark.width_px) return fail(404, "Unknown watermark.");
  if (body.isDefault === true) {
    // One default at a time: clear the old one first.
    const cleared = await supabase
      .from("watermarks")
      .update({ is_default: false })
      .eq("is_default", true)
      .neq("id", id);
    if (cleared.error) return fail(500, "Couldn't change the default. Try again.");
    update.is_default = true;
  }
  if (!Object.keys(update).length) return fail(400, "Nothing to change.");
  const { error } = await supabase.from("watermarks").update(update).eq("id", id);
  if (error) return fail(500, "Couldn't save. Try again.");
  return NextResponse.json({ ok: true });
}

/** Deletes a watermark and its logo. Copies already made keep their watermark. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/watermarks/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown watermark.");

  const supabase = await createClient();
  const { data: mark } = await supabase
    .from("watermarks")
    .select("id, storage_path, is_default")
    .eq("id", id)
    .maybeSingle();
  if (!mark) return fail(404, "Unknown watermark.");
  if (mark.storage_path) {
    const removed = await supabase.storage.from("vault").remove([mark.storage_path]);
    if (removed.error) return fail(500, "Couldn't delete the logo. Try again.");
  }
  await supabase.from("watermarks").delete().eq("id", id);
  if (mark.is_default) {
    // Hand the default to the oldest one left, so the station always has one.
    const next = await supabase
      .from("watermarks")
      .select("id")
      .not("width_px", "is", null)
      .order("created_at")
      .limit(1)
      .maybeSingle();
    if (next.data) await supabase.from("watermarks").update({ is_default: true }).eq("id", next.data.id);
  }
  return NextResponse.json({ ok: true });
}
