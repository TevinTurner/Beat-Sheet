import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { removeFonts, tidyStaleFonts, makeCurrentFont } from "@/lib/font-data";
import {
  cleanGoogleFamily,
  familyFromFileName,
  FONT_MAX_BYTES,
  FONT_MIME,
  FONT_ROLES,
  fontFormatFromName,
  fontPath,
  fontUrlFromCss,
  googleCssUrl,
  sniffFont,
  type FontRole,
} from "@/lib/fonts";
import { noRoomFor } from "@/lib/storage-use";
import { createClient } from "@/lib/supabase/server";

const FETCH_MS = 15_000;

/** Downloads one weight of a Google Fonts family as a TTF, or says why it can't. */
async function fetchGoogleFont(family: string, role: FontRole): Promise<{ bytes: Uint8Array } | { error: string }> {
  // A title is set bold when the family has a bold; otherwise, and for the companion, regular.
  const weights: (400 | 700)[] = role === "title" ? [700, 400] : [400];
  for (const weight of weights) {
    let css: Response;
    try {
      css = await fetch(googleCssUrl(family, weight), { cache: "no-store", signal: AbortSignal.timeout(FETCH_MS) });
    } catch {
      return { error: "Couldn't reach Google Fonts. Try again in a minute." };
    }
    if (css.status === 400) continue;
    if (!css.ok) return { error: "Couldn't reach Google Fonts. Try again in a minute." };
    const url = fontUrlFromCss(await css.text());
    if (!url) return { error: `Google Fonts didn't offer a usable file for ${family}.` };
    const file = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(FETCH_MS) }).catch(() => null);
    if (!file?.ok) return { error: "Couldn't download the font from Google Fonts. Try again in a minute." };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > FONT_MAX_BYTES) return { error: `${family} is too big to use here (over 10 MB).` };
    if (sniffFont(bytes) !== "ttf") return { error: `Google Fonts didn't offer a usable file for ${family}.` };
    return { bytes };
  }
  return { error: `Google Fonts has no family called “${family}”. Check the spelling, or pick one from the list.` };
}

/**
 * Sets a series' title or companion font. `{ role, source: "google", family }` downloads the family
 * from Google Fonts into private storage and uses it straight away. `{ role, source: "file",
 * fileName, fileSize }` reserves a place for an uploaded font file and returns a short-lived signed
 * upload token for exactly that place; step 2 is /fonts/[fontId]/complete.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/series/[id]/fonts">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id: seriesId } = await ctx.params;
  if (!isUuid(seriesId)) return fail(400, "Unknown series.");
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Nothing to set.");
  const role = body.role as FontRole;
  if (!FONT_ROLES.includes(role)) return fail(400, "Choose the title font or the companion font.");

  const supabase = await createClient();
  const { data: series } = await supabase
    .from("series")
    .select("id")
    .eq("id", seriesId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!series) return fail(404, "That series wasn't found.");
  await tidyStaleFonts(supabase);

  const id = crypto.randomUUID();
  if (body.source === "google") {
    const family = cleanGoogleFamily(body.family);
    if (!family) return fail(400, "Type a Google Fonts family name, like Playfair Display.");
    const got = await fetchGoogleFont(family, role);
    if ("error" in got) return fail(400, got.error);
    const room = await noRoomFor(supabase, got.bytes.length);
    if (room) return fail(413, room);
    const path = fontPath(owner.id, id, "ttf");
    const row = await supabase.from("series_fonts").insert({
      id,
      series_id: seriesId,
      role,
      source: "google",
      family,
      storage_path: path,
      size_bytes: got.bytes.length,
    });
    if (row.error) return fail(500, "Couldn't save the font. Try again.");
    const up = await supabase.storage.from("vault").upload(path, got.bytes, { contentType: FONT_MIME.ttf });
    if (up.error || !(await makeCurrentFont(supabase, seriesId, role, id))) {
      await removeFonts(supabase, [{ id, storage_path: path }]);
      return fail(500, "Couldn't save the font. Try again.");
    }
    return NextResponse.json({ status: "ready" });
  }

  if (body.source === "file") {
    const name = typeof body.fileName === "string" ? body.fileName.trim() : "";
    const format = fontFormatFromName(name);
    if (!format) return fail(400, "Use a .ttf, .otf or .woff2 font file.");
    if (typeof body.fileSize !== "number" || body.fileSize <= 0 || body.fileSize > FONT_MAX_BYTES)
      return fail(413, "Keep the font file under 10 MB.");
    const room = await noRoomFor(supabase, body.fileSize);
    if (room) return fail(413, room);
    const path = fontPath(owner.id, id, format);
    const row = await supabase.from("series_fonts").insert({
      id,
      series_id: seriesId,
      role,
      source: "file",
      family: familyFromFileName(name),
      storage_path: path,
      size_bytes: body.fileSize,
    });
    if (row.error) return fail(500, "Couldn't save the font. Try again.");
    const signed = await supabase.storage.from("vault").createSignedUploadUrl(path);
    if (signed.error || !signed.data) {
      await supabase.from("series_fonts").delete().eq("id", id);
      return fail(500, "Couldn't prepare the upload. Try again.");
    }
    return NextResponse.json({ id, path, token: signed.data.token, contentType: FONT_MIME[format] });
  }
  return fail(400, "Pick a Google font or upload a font file.");
}

/** `?role=title` or `?role=companion`: goes back to the default font for that role. */
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/series/[id]/fonts">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id: seriesId } = await ctx.params;
  if (!isUuid(seriesId)) return fail(400, "Unknown series.");
  const role = request.nextUrl.searchParams.get("role") as FontRole;
  if (!FONT_ROLES.includes(role)) return fail(400, "Choose the title font or the companion font.");
  const supabase = await createClient();
  const { data } = await supabase
    .from("series_fonts")
    .select("id, storage_path")
    .eq("series_id", seriesId)
    .eq("role", role);
  if (!(await removeFonts(supabase, data ?? []))) return fail(500, "Couldn't remove the font. Try again.");
  return NextResponse.json({ ok: true });
}
