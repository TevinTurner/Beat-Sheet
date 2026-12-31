import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { LIMITS, cleanText } from "@/lib/files";
import { removeForGood } from "@/lib/remove-files";
import { createClient } from "@/lib/supabase/server";

/**
 * Renames a series, edits its description, sets its default watermark (`defaultWatermarkId`,
 * or null for the account-wide default), and its frame (`frame`: "vertical" or "wide"). Send any of them.
 * Or `{ deleted: true }` to move the series and all its files to Recently deleted, and
 * `{ deleted: false }` to restore them (only the files deleted with the series come back).
 */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/series/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown series.");
  const body = await request.json().catch(() => null);
  if (body && "deleted" in body) {
    if (typeof body.deleted !== "boolean") return fail(400, "Unknown change.");
    return body.deleted ? deleteSeries(id) : restoreSeries(id);
  }

  const update: {
    title?: string;
    description?: string | null;
    default_watermark_id?: string | null;
    frame?: "vertical" | "wide";
  } = {};
  if (body && "title" in body) {
    const title = cleanText(body.title, LIMITS.seriesTitle);
    if (!title) return fail(400, `Give the series a name (up to ${LIMITS.seriesTitle} characters).`);
    update.title = title;
  }
  if (body && "description" in body) {
    const description = cleanText(body.description, LIMITS.description);
    if (description === undefined) return fail(400, `Keep the description under ${LIMITS.description} characters.`);
    update.description = description;
  }
  if (body && "frame" in body) {
    if (body.frame !== "vertical" && body.frame !== "wide") return fail(400, "Choose vertical or widescreen.");
    update.frame = body.frame;
  }
  const supabase = await createClient();
  if (body && "defaultWatermarkId" in body) {
    const markId = body.defaultWatermarkId;
    if (markId === null) update.default_watermark_id = null;
    else {
      if (!isUuid(markId)) return fail(400, "That watermark wasn't found. Choose another.");
      // Row-level rules only show your own watermarks, so this also checks it's yours.
      const { data: mark } = await supabase.from("watermarks").select("id").eq("id", markId).maybeSingle();
      if (!mark) return fail(400, "That watermark wasn't found. Choose another.");
      update.default_watermark_id = markId;
    }
  }
  if (!Object.keys(update).length) return fail(400, "Nothing to change.");

  const { data, error } = await supabase.from("series").update(update).eq("id", id).select("id").maybeSingle();
  if (error || !data) return fail(404, "Unknown series.");
  return NextResponse.json({ ok: true });
}

async function deleteSeries(id: string) {
  const supabase = await createClient();
  const { data: series } = await supabase.from("series").select("id, deleted_at").eq("id", id).maybeSingle();
  if (!series) return fail(404, "Unknown series.");
  if (series.deleted_at) return NextResponse.json({ ok: true, files: 0 });
  // One moment for the series and its files, so a restore knows which files went with it.
  const at = new Date().toISOString();
  const { data: files, error } = await supabase
    .from("files")
    .update({ deleted_at: at })
    .eq("series_id", id)
    .is("deleted_at", null)
    .select("id");
  if (error) return fail(500, "Couldn't delete the series. Try again.");
  const marked = await supabase.from("series").update({ deleted_at: at }).eq("id", id);
  if (marked.error) {
    if (files?.length)
      await supabase
        .from("files")
        .update({ deleted_at: null })
        .in(
          "id",
          files.map((f) => f.id),
        );
    return fail(500, "Couldn't delete the series. Try again.");
  }
  return NextResponse.json({ ok: true, files: files?.length ?? 0 });
}

async function restoreSeries(id: string) {
  const supabase = await createClient();
  const { data: series } = await supabase.from("series").select("id, deleted_at").eq("id", id).maybeSingle();
  if (!series) return fail(404, "This series was removed for good.");
  if (!series.deleted_at) return NextResponse.json({ ok: true, files: 0 });
  const { data: files, error } = await supabase
    .from("files")
    .update({ deleted_at: null })
    .eq("series_id", id)
    .eq("deleted_at", series.deleted_at)
    .select("id");
  if (error) return fail(500, "Couldn't restore the series. Try again.");
  const back = await supabase.from("series").update({ deleted_at: null }).eq("id", id);
  if (back.error) return fail(500, "Couldn't restore the series. Try again.");
  return NextResponse.json({ ok: true, files: files?.length ?? 0 });
}

/** Removes a series in Recently deleted for good now: its files, their storage, seasons and episodes. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/series/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown series.");
  const supabase = await createClient();
  const { data: series } = await supabase.from("series").select("id, deleted_at").eq("id", id).maybeSingle();
  if (!series) return fail(404, "Unknown series.");
  if (!series.deleted_at) return fail(400, "Delete the series first; it waits in Recently deleted.");
  const { data: files } = await supabase.from("files").select("id").eq("series_id", id);
  if (files?.length) {
    const removed = await removeForGood(
      supabase,
      files.map((f) => f.id),
    );
    if (removed === null) return fail(500, "Couldn't delete the stored files. Try again.");
  }
  const { error } = await supabase.from("series").delete().eq("id", id);
  if (error) return fail(500, "Couldn't remove the series. Try again.");
  return NextResponse.json({ ok: true });
}
