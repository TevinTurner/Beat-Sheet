import "server-only";
import { isUuid } from "./api";
import { cutReadiness, loadCut } from "./cut-data";
import { cutMedia } from "./cut-media";
import { cutSeconds, type CutFile, type Mode, type Platform } from "./cuts";
import { loadEndingMarkers } from "./ending-data";
import { THUMB_SECONDS } from "./files";
import { endingProblems } from "./locked-ending";
import { loadMerges } from "./soul-merges";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export type DailiesStill = {
  id: string;
  kind: string;
  original_name: string;
  size_bytes: number;
  note: string | null;
  series_id: string | null;
  thumb_url: string | null;
};

/** The Lightbox: every current still (no watermarked copies), newest first, and the series to file new ones in. */
export async function loadLightbox(supabase: Client) {
  const [files, series, merges] = await Promise.all([
    supabase
      .from("files")
      .select("id, kind, original_name, size_bytes, note, series_id, thumb_path, replaces_id")
      .eq("kind", "still")
      .eq("status", "ready")
      .is("source_file_id", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("series").select("id, title").is("deleted_at", null).order("created_at"),
    loadMerges(supabase).catch(() => null),
  ]);
  const rows = files.data ?? [];
  const paths = rows.flatMap((f) => (f.thumb_path ? [f.thumb_path] : []));
  const signed = paths.length ? await supabase.storage.from("vault").createSignedUrls(paths, THUMB_SECONDS) : null;
  const urls = new Map((signed?.data ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : [])));
  const replaced = new Set(rows.flatMap((f) => (f.replaces_id ? [f.replaces_id] : [])));
  const stills: DailiesStill[] = rows
    .filter((f) => !replaced.has(f.id))
    .map((f) => ({
      id: f.id,
      kind: f.kind,
      original_name: f.original_name,
      size_bytes: f.size_bytes,
      note: f.note,
      series_id: f.series_id,
      thumb_url: f.thumb_path ? (urls.get(f.thumb_path) ?? null) : null,
    }));
  return { stills, series: series.data ?? [], merges, failed: Boolean(files.error || series.error) };
}

export const SLOTS = ["A", "B", "C"] as const;
export type CutChoice = { id: string; title: string; label: string };
export type Screen = {
  id: string;
  title: string;
  mode: Mode;
  platform: Platform;
  version: number;
  seconds: number;
  cut: CutFile;
  media: Awaited<ReturnType<typeof cutMedia>>["media"];
  previews: Awaited<ReturnType<typeof cutMedia>>["previews"];
  /** Shots that run into the ending as it's marked now; null if that couldn't be checked. */
  ending: string[] | null;
};

/**
 * The Screening Room: every cut that's been made, and up to three of them ready to play. `asked` is
 * the page's ?cuts=<id>,<id>,<id>; without it, the newest cut and others from the same episodes.
 */
export async function loadScreening(supabase: Client, asked: string | null) {
  const { data, error } = await supabase
    .from("cuts")
    .select("id, title, mode, episode_ids, series_id")
    .not("pool", "is", null)
    .order("updated_at", { ascending: false })
    .limit(200);
  const cuts = data ?? [];
  const { data: series } = await supabase.from("series").select("id, title").is("deleted_at", null);
  const titles = new Map((series ?? []).map((x) => [x.id, x.title]));
  const live = cuts.filter((c) => titles.has(c.series_id));
  const known = new Set(live.map((c) => c.id));
  const picked =
    asked === null
      ? live.filter((c) => c.episode_ids.some((e) => live[0].episode_ids.includes(e))).map((c) => c.id)
      : asked.split(",").map((id) => (isUuid(id) && known.has(id) ? id : null));
  const ids = SLOTS.map((_, i) => picked[i] ?? null);
  const screens = await Promise.all(ids.map((id) => (id ? loadScreen(supabase, id) : null)));
  const choices: CutChoice[] = live.map((c) => ({
    id: c.id,
    title: c.title,
    label: `${titles.get(c.series_id)}: ${c.title}`,
  }));
  return { choices, screens, sets: await listSets(supabase, live, titles), failed: Boolean(error) };
}

/** The cuts with an A, B and C set made by the creative director, newest first. */
async function listSets(
  supabase: Client,
  cuts: { id: string; title: string; series_id: string }[],
  titles: Map<string, string>,
): Promise<CutChoice[]> {
  const { data } = await supabase
    .from("director_jobs")
    .select("cut_id")
    .eq("kind", "variants")
    .eq("status", "done")
    .order("created_at", { ascending: false })
    .limit(200);
  const byId = new Map(cuts.map((c) => [c.id, c]));
  return [...new Set((data ?? []).map((j) => j.cut_id))].flatMap((id) => {
    const c = byId.get(id);
    return c ? [{ id, title: c.title, label: `${titles.get(c.series_id)}: ${c.title}` }] : [];
  });
}

async function loadScreen(supabase: Client, id: string): Promise<Screen | null> {
  const found = await loadCut(supabase, id);
  if (!found) return null;
  const { cut } = found;
  const [ready, { data: newest }] = await Promise.all([
    cutReadiness(supabase, cut),
    supabase
      .from("cut_versions")
      .select("number, cut")
      .eq("cut_id", id)
      .order("number", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const file = newest?.cut as unknown as CutFile | undefined;
  if (!newest || !file?.items.length) return null;
  const [{ media, previews }, ending] = await Promise.all([
    cutMedia(supabase, cut, ready),
    loadEndingMarkers(
      supabase,
      file.items.flatMap((it) => (it.type === "shot" ? [it.file] : [])),
    ).then(
      (markers) => endingProblems(file.items, markers),
      () => null,
    ),
  ]);
  return {
    id,
    title: cut.title,
    mode: cut.mode,
    platform: cut.platform,
    version: newest.number,
    seconds: cutSeconds(file),
    cut: file,
    media,
    previews,
    ending,
  };
}

