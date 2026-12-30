import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { cleanName, LOGO_MAX_BYTES, logoPath, MAX_WATERMARKS, readSettings } from "@/lib/watermarks";

/**
 * Step 1 of adding a watermark: checks the name and file, reserves a place for the logo and
 * returns a short-lived signed upload token for exactly that place. Step 2 is /complete.
 */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Nothing to add.");
  const name = cleanName(body.name);
  if (!name) return fail(400, "Give the watermark a name (up to 60 characters).");
  if (typeof body.fileName !== "string" || !/\.png$/i.test(body.fileName.trim()))
    return fail(400, "Use a PNG with a see-through background.");
  if (typeof body.fileSize !== "number" || body.fileSize <= 0 || body.fileSize > LOGO_MAX_BYTES)
    return fail(413, "Keep the logo file under 5 MB.");
  const settings = readSettings(body);
  if ("error" in settings) return fail(400, settings.error);

  const supabase = await createClient();
  // Tidy up any logo that was reserved a day ago and never arrived.
  const stale = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const old = await supabase.from("watermarks").select("id, storage_path").is("width_px", null).lt("created_at", stale);
  if (old.data?.length) {
    await supabase.storage.from("vault").remove(old.data.flatMap((w) => (w.storage_path ? [w.storage_path] : [])));
    await supabase
      .from("watermarks")
      .delete()
      .in(
        "id",
        old.data.map((w) => w.id),
      );
  }
  const { count } = await supabase.from("watermarks").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_WATERMARKS) return fail(400, "That's a lot of watermarks. Delete one you don't use first.");

  const id = crypto.randomUUID();
  const path = logoPath(owner.id, id);
  const row = await supabase.from("watermarks").insert({ id, name, storage_path: path, ...settings.ok });
  if (row.error) return fail(500, "Couldn't save the watermark. Try again.");
  const signed = await supabase.storage.from("vault").createSignedUploadUrl(path);
  if (signed.error || !signed.data) {
    await supabase.from("watermarks").delete().eq("id", id);
    return fail(500, "Couldn't prepare the upload. Try again.");
  }
  return NextResponse.json({ id, path, token: signed.data.token, contentType: "image/png" });
}
