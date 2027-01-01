import "server-only";
import type { PoolShot } from "@/lib/cut-edit";
import {
  cutTitle,
  type CutJob,
  type CutSettings,
  type Mode,
  type Platform,
  type Readiness,
  type Reveal,
} from "@/lib/cuts";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type SetupEpisode = {
  id: string;
  number: number;
  title: string | null;
  season: number;
  /** Its shot notes are done, so the first cut can follow the story. */
  notes: boolean;
};
export type SetupSong = { id: string; name: string; found: string | null };
/** What Set up a cut offers for one series. */
export type SetupChoices = {
  series: { id: string; title: string; frame: "vertical" | "wide" };
  episodes: SetupEpisode[];
  songs: SetupSong[];
};
export type CutRow = CutJob & {
  pool: PoolShot[] | null;
  id: string;
  series_id: string;
  title: string;
  mode: Mode;
  episode_ids: string[];
  song_file_id: string | null;
  reveal: Reveal;
  platform: Platform;
  angle: string | null;
  created_at: string;
  updated_at: string;
};

/** A series' episodes (with their season) and its ready songs. Row-level rules keep it to the owner's. */
export async function setupChoices(supabase: Supabase, seriesId: string): Promise<SetupChoices | null> {
  const { data: series } = await supabase
    .from("series")
    .select("id, title, frame")
    .eq("id", seriesId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!series) return null;
  const { data: seasons } = await supabase.from("seasons").select("id, number").eq("series_id", seriesId);
  const seasonNumber = new Map((seasons ?? []).map((x) => [x.id, x.number]));
  const [{ data: episodes }, { data: songs }] = await Promise.all([
    seasonNumber.size
      ? supabase
          .from("episodes")
          .select("id, season_id, number, title")
          .in("season_id", [...seasonNumber.keys()])
      : Promise.resolve({ data: [] as { id: string; season_id: string; number: number; title: string | null }[] }),
    supabase
      .from("files")
      .select("id, original_name, media_readings(status, result)")
      .eq("series_id", seriesId)
      .eq("kind", "song")
      .eq("status", "ready")
      .is("source_file_id", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
  ]);
  const ids = (episodes ?? []).map((e) => e.id);
  const { data: notes } = ids.length
    ? await supabase.from("shot_notes").select("episode_id").in("episode_id", ids).eq("status", "done")
    : { data: [] as { episode_id: string }[] };
  const withNotes = new Set((notes ?? []).map((n) => n.episode_id));
  return {
    series: { id: series.id, title: series.title, frame: series.frame === "wide" ? "wide" : "vertical" },
    episodes: (episodes ?? [])
      .map((e) => ({
        id: e.id,
        number: e.number,
        title: e.title,
        season: seasonNumber.get(e.season_id) ?? 1,
        notes: withNotes.has(e.id),
      }))
      .sort((a, b) => a.season - b.season || a.number - b.number),
    songs: (songs ?? []).map((f) => {
      const m = (Array.isArray(f.media_readings) ? f.media_readings[0] : f.media_readings) as
        | { status: string; result: { bpm?: number } | null }
        | null
        | undefined;
      const bpm = m?.status === "done" ? m.result?.bpm : undefined;
      return { id: f.id, name: f.original_name, found: bpm ? `${Math.round(bpm)} BPM` : null };
    }),
  };
}

/**
 * Checks a cut's settings against the library: every episode in one series, a song from that series.
 * Returns the series and the cut's title, or a plain reason.
 */
export async function checkSettings(
  supabase: Supabase,
  settings: CutSettings,
): Promise<{ seriesId: string; title: string } | { error: string }> {
  const { data: eps } = await supabase.from("episodes").select("id, season_id, number").in("id", settings.episodeIds);
  if (!eps || eps.length !== settings.episodeIds.length) return { error: "One of those episodes wasn't found." };
  const { data: seasons } = await supabase
    .from("seasons")
    .select("id, series_id, number")
    .in("id", [...new Set(eps.map((e) => e.season_id))]);
  const seriesIds = new Set((seasons ?? []).map((x) => x.series_id));
  if (seriesIds.size !== 1) return { error: "A cut uses episodes from one series." };
  const seriesId = [...seriesIds][0];
  const { data: series } = await supabase
    .from("series")
    .select("id")
    .eq("id", seriesId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!series) return { error: "That series is in Recently deleted." };
  if (settings.songId) {
    const { data: song } = await supabase
      .from("files")
      .select("id")
      .eq("id", settings.songId)
      .eq("series_id", seriesId)
      .eq("kind", "song")
      .eq("status", "ready")
      .is("source_file_id", null)
      .is("deleted_at", null)
      .maybeSingle();
    if (!song) return { error: "That song isn't in this series. Choose another, or none." };
  }
  const seasonOf = new Map((seasons ?? []).map((x) => [x.id, x.number]));
  const title = cutTitle(
    settings.mode,
    eps.map((e) => ({ id: e.id, number: e.number, season: seasonOf.get(e.season_id) ?? 1 })),
  );
  return { seriesId, title };
}

/** One cut, with its newest version's number. */
export async function loadCut(supabase: Supabase, id: string): Promise<{ cut: CutRow; version: number } | null> {
  const { data } = await supabase
    .from("cuts")
    .select(
      "id, series_id, title, mode, episode_ids, song_file_id, reveal, platform, angle, created_at, updated_at, job, job_status, job_error, job_updated_at, angles, pool",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const { data: v } = await supabase
    .from("cut_versions")
    .select("number")
    .eq("cut_id", id)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  return { cut: data as CutRow, version: v?.number ?? 1 };
}

/** The series an episode belongs to. */
export async function seriesOfEpisode(supabase: Supabase, episodeId: string): Promise<string | null> {
  const { data: ep } = await supabase.from("episodes").select("season_id").eq("id", episodeId).maybeSingle();
  if (!ep) return null;
  const { data: season } = await supabase.from("seasons").select("series_id").eq("id", ep.season_id).maybeSingle();
  return season?.series_id ?? null;
}

/** An episode video's preview copy for the beat sheet: not asked for yet (null), being made, made, or failed. */
export type Preview = { status: "working" | "done" | "failed" | null; path: string | null };

/**
 * What a cut has to work with: for each episode its newest episode video, how many shots were found
 * and whether its shot notes are done; the series' story notes; the song's beats.
 */
export async function cutReadiness(
  supabase: Supabase,
  cut: Pick<CutRow, "series_id" | "episode_ids" | "song_file_id">,
): Promise<
  Readiness & {
    videos: Record<string, string>;
    previews: Record<string, Preview>;
    beats: number[];
    downbeats: number[];
  }
> {
  const [{ data: eps }, { data: videos }, { data: script }] = await Promise.all([
    supabase.from("episodes").select("id, number").in("id", cut.episode_ids),
    supabase
      .from("files")
      .select("id, episode_id, created_at, preview_path, preview_status")
      .in("episode_id", cut.episode_ids)
      .eq("kind", "episode")
      .eq("status", "ready")
      .is("source_file_id", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("files")
      .select("id")
      .eq("series_id", cut.series_id)
      .eq("kind", "script")
      .eq("status", "ready")
      .is("source_file_id", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const newest = new Map<string, string>();
  const previews: Record<string, Preview> = {};
  for (const v of videos ?? [])
    if (v.episode_id && !newest.has(v.episode_id)) {
      newest.set(v.episode_id, v.id);
      previews[v.id] = {
        status: (v.preview_status as Preview["status"]) ?? null,
        path: v.preview_status === "done" ? v.preview_path : null,
      };
    }
  const fileIds = [...newest.values()];
  const [{ data: media }, { data: notes }, { data: story }, { data: song }] = await Promise.all([
    fileIds.length
      ? supabase.from("media_readings").select("file_id, status, result").in("file_id", fileIds)
      : Promise.resolve({ data: [] as { file_id: string; status: string; result: unknown }[] }),
    fileIds.length
      ? supabase.from("shot_notes").select("file_id").in("file_id", fileIds).eq("status", "done")
      : Promise.resolve({ data: [] as { file_id: string }[] }),
    script
      ? supabase.from("story_notes").select("status").eq("file_id", script.id).maybeSingle()
      : Promise.resolve({ data: null }),
    cut.song_file_id
      ? supabase.from("media_readings").select("status, result").eq("file_id", cut.song_file_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const shotsOf = new Map(
    (media ?? []).map((m) => [
      m.file_id,
      m.status === "done" ? (((m.result as { shots?: unknown[] } | null)?.shots ?? []).length as number) : 0,
    ]),
  );
  const noted = new Set((notes ?? []).map((n) => n.file_id));
  const beats = (song?.result as { beats?: unknown[] } | null)?.beats;
  const downbeats = (song?.result as { downbeats?: unknown[] } | null)?.downbeats;
  return {
    episodes: (eps ?? [])
      .map((e) => {
        const file = newest.get(e.id);
        return {
          number: e.number,
          video: Boolean(file),
          shots: file ? (shotsOf.get(file) ?? 0) : 0,
          notes: file ? noted.has(file) : false,
        };
      })
      .sort((a, b) => a.number - b.number),
    storyNotes: story?.status === "done",
    songBeats: cut.song_file_id ? song?.status === "done" && Array.isArray(beats) && beats.length >= 8 : null,
    videos: Object.fromEntries(newest),
    previews,
    beats:
      song?.status === "done" && Array.isArray(beats) ? beats.filter((b): b is number => typeof b === "number") : [],
    downbeats:
      song?.status === "done" && Array.isArray(downbeats)
        ? downbeats.filter((b): b is number => typeof b === "number")
        : [],
  };
}
