import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { LOGO_MAX_BYTES, logoProblem, readPng } from "@/lib/watermarks";

/**
 * Step 2 of adding a watermark: reads the logo that arrived and checks it is a see-through PNG of a
 * usable size. Keeps it (the first one becomes the default), or removes it and says why.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/watermarks/[id]/complete">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown watermark.");

  const supabase = await createClient();
  const { data: mark } = await supabase
    .from("watermarks")
    .select("id, storage_path, width_px")
    .eq("id", id)
    .maybeSingle();
  if (!mark || !mark.storage_path) return fail(404, "Unknown watermark.");
  if (mark.width_px) return NextResponse.json({ status: "ready" });

  const signed = await supabase.storage.from("vault").createSignedUrl(mark.storage_path, 60);
  if (signed.error || !signed.data) return fail(409, "The logo hasn't finished arriving yet.");
  const res = await fetch(signed.data.signedUrl, { cache: "no-store" });
  if (!res.ok) return fail(409, "The logo hasn't finished arriving yet.");
  const bytes = new Uint8Array(await res.arrayBuffer());

  const info = bytes.length <= LOGO_MAX_BYTES ? readPng(bytes) : null;
  const problem = bytes.length > LOGO_MAX_BYTES ? "Keep the logo file under 5 MB." : logoProblem(info);
  if (problem || !info) {
    await supabase.storage.from("vault").remove([mark.storage_path]);
    await supabase.from("watermarks").delete().eq("id", id);
    return NextResponse.json({ status: "rejected", reason: problem ?? "Use a PNG file." });
  }

  const { count } = await supabase
    .from("watermarks")
    .select("id", { count: "exact", head: true })
    .eq("is_default", true);
  const { error } = await supabase
    .from("watermarks")
    .update({ width_px: info.width, height_px: info.height, is_default: (count ?? 0) === 0 })
    .eq("id", id);
  if (error) return fail(500, "Couldn't save the watermark. Try again.");
  return NextResponse.json({ status: "ready" });
}
