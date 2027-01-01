import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { removeFonts, makeCurrentFont } from "@/lib/font-data";
import { FONT_MAX_BYTES, fontFormatFromName, sniffFont } from "@/lib/fonts";
import { createClient } from "@/lib/supabase/server";

/**
 * Step 2 of uploading a font: reads the file that arrived and checks it really is the font file its
 * name says (by its first bytes) and not too big. Uses it, replacing the series' old font for that
 * role, or removes it and says why.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/series/[id]/fonts/[fontId]/complete">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id: seriesId, fontId } = await ctx.params;
  if (!isUuid(seriesId) || !isUuid(fontId)) return fail(400, "Unknown font.");

  const supabase = await createClient();
  const { data: font } = await supabase
    .from("series_fonts")
    .select("id, series_id, role, storage_path, size_bytes, ready")
    .eq("id", fontId)
    .eq("series_id", seriesId)
    .maybeSingle();
  if (!font) return fail(404, "Unknown font.");
  if (font.ready) return NextResponse.json({ status: "ready" });

  const signed = await supabase.storage.from("vault").createSignedUrl(font.storage_path, 60);
  if (signed.error || !signed.data) return fail(409, "The font hasn't finished arriving yet.");
  const head = await fetch(signed.data.signedUrl, { headers: { Range: "bytes=0-15" }, cache: "no-store" });
  if (!head.ok) return fail(409, "The font hasn't finished arriving yet.");
  const bytes = new Uint8Array(await head.arrayBuffer());
  const total = Number(/\/(\d+)$/.exec(head.headers.get("content-range") ?? "")?.[1] ?? bytes.length);

  const reject = async (reason: string) => {
    await removeFonts(supabase, [font]);
    return NextResponse.json({ status: "rejected", reason });
  };
  if (total !== font.size_bytes) return reject("The font arrived incomplete. Please upload it again.");
  if (total > FONT_MAX_BYTES) return reject("Keep the font file under 10 MB.");
  const said = fontFormatFromName(font.storage_path);
  const real = sniffFont(bytes);
  if (!real || real !== said)
    return reject(`This doesn't look like a ${said ?? "font"} file. Use a .ttf, .otf or .woff2 font.`);

  if (!(await makeCurrentFont(supabase, seriesId, font.role, font.id))) return fail(500, "Couldn't save the font. Try again.");
  return NextResponse.json({ status: "ready" });
}
