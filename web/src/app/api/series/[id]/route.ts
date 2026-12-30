import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { LIMITS, cleanText } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";

/**
 * Renames a series, edits its description, and sets its default watermark (`defaultWatermarkId`,
 * or null for the account-wide default). Send any of them.
 */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/series/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown series.");
  const body = await request.json().catch(() => null);

  const update: { title?: string; description?: string | null; default_watermark_id?: string | null } = {};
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
