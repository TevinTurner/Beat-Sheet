import "server-only";
import { fontFace, FONT_ROLES, NO_FONTS, type FontRole, type SeriesFonts } from "./fonts";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** How long a font's signed link lasts: as long as a preview's media, so a long editing session keeps its fonts. */
export const FONT_SECONDS = 4 * 60 * 60;

/** Each series' checked fonts, with short-lived links for the browser, by series id. */
export async function loadSeriesFonts(supabase: Client, seriesIds: string[]): Promise<Record<string, SeriesFonts>> {
  const out: Record<string, SeriesFonts> = Object.fromEntries(seriesIds.map((id) => [id, { ...NO_FONTS }]));
  if (!seriesIds.length) return out;
  const { data: rows } = await supabase
    .from("series_fonts")
    .select("id, series_id, role, source, family, storage_path")
    .in("series_id", seriesIds)
    .eq("ready", true);
  if (!rows?.length) return out;
  const { data: signed } = await supabase.storage.from("vault").createSignedUrls(
    rows.map((r) => r.storage_path),
    FONT_SECONDS,
  );
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  for (const r of rows) {
    const url = urls.get(r.storage_path);
    if (!url || !FONT_ROLES.includes(r.role)) continue;
    out[r.series_id] = {
      ...out[r.series_id],
      [r.role]: { id: r.id, role: r.role, family: r.family, source: r.source, face: fontFace(r.id), url },
    };
  }
  return out;
}

/** Removes fonts' stored files, then their rows. */
export async function removeFonts(supabase: Client, rows: { id: string; storage_path: string }[]): Promise<boolean> {
  if (!rows.length) return true;
  const removed = await supabase.storage.from("vault").remove(rows.map((r) => r.storage_path));
  if (removed.error) return false;
  const { error } = await supabase
    .from("series_fonts")
    .delete()
    .in(
      "id",
      rows.map((r) => r.id),
    );
  return !error;
}

/** Makes a checked font the series' font for its role, removing the one it replaces. */
export async function makeCurrentFont(supabase: Client, seriesId: string, role: FontRole, fontId: string): Promise<boolean> {
  const { data: old } = await supabase
    .from("series_fonts")
    .select("id, storage_path")
    .eq("series_id", seriesId)
    .eq("role", role)
    .eq("ready", true)
    .neq("id", fontId);
  if (!(await removeFonts(supabase, old ?? []))) return false;
  const { error } = await supabase.from("series_fonts").update({ ready: true }).eq("id", fontId);
  return !error;
}

/** Tidies up font places reserved a day ago whose file never arrived. */
export async function tidyStaleFonts(supabase: Client): Promise<void> {
  const stale = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data } = await supabase
    .from("series_fonts")
    .select("id, storage_path")
    .eq("ready", false)
    .lt("created_at", stale);
  if (data?.length) await removeFonts(supabase, data);
}
