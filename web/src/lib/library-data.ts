import "server-only";
import { THUMB_SECONDS } from "@/lib/files";
import { storageUsed } from "@/lib/storage-use";
import { readingSummary, transcriptSummary } from "@/lib/media-readings";
import type { ScriptReading } from "@/lib/fountain";
import type { Outline } from "@/lib/script-outline";
import { shotNotesCeilingUsd, shotNotesProblem, type Shot, type ShotNotesRow } from "@/lib/shot-notes";
import { storyNotesCeilingUsd, type StoryNotesRow } from "@/lib/story-notes";
import { createClient } from "@/lib/supabase/server";
import type { CutSummary } from "@/lib/cuts";
import { currentFiles, STORAGE_LIMIT_BYTES } from "@/lib/versions";

/** Everything the Library and Home show, read as the signed-in owner (row-level rules apply). */
export async function loadLibrary() {
  const supabase = await createClient();
  const [series, seasons, episodes, collections, members, files, watermarks, readings, media, transcripts, story, shotRows, cuts] =
    await Promise.all([
      supabase
        .from("series")
        .select("id, title, description, default_watermark_id, frame, deleted_at")
        .order("created_at"),
      supabase.from("seasons").select("id, series_id, number").order("number"),
      supabase
        .from("episodes")
        .select(
          "id, season_id, number, title, synopsis, ready_at, posted_on, posted_tiktok, posted_instagram, script_confirmed_hash",
        )
        .order("number"),
      supabase.from("collections").select("id, name").order("name"),
      supabase.from("collection_files").select("collection_id, file_id").order("added_at"),
      supabase
        .from("files")
        .select(
          "id, kind, series_id, season_id, episode_id, replaces_id, original_name, size_bytes, status, reject_reason, note, thumb_path, source_file_id, created_at, deleted_at",
        )
        .order("created_at", { ascending: false })
        .limit(1000),
      // Names only, for choosing a series' default watermark.
      supabase.from("watermarks").select("id, name, is_default").order("created_at"),
      // What each script contains (the short outline; the whole reading stays on the server, used
      // only to work out the most an AI reading of it can cost).
      supabase.from("script_readings").select("file_id, parser, outline, warnings, read_at, reading"),
      // Shots and beats the worker found (summed up in a few words on each file).
      supabase.from("media_readings").select("file_id, what, status, error, result, updated_at"),
      // Each episode's dialogue, as the worker heard it.
      supabase.from("transcripts").select("file_id, status, error, result, updated_at"),
      // What Claude found in each script, after the worker checked it (Read with AI).
      supabase.from("story_notes").select("file_id, status, error, notes, updated_at"),
      // What Claude saw in each episode's shots, after the worker checked it (Read with AI).
      supabase.from("shot_notes").select("file_id, status, error, notes, updated_at"),
      supabase
        .from("cuts")
        .select("id, series_id, title, mode, episode_ids, updated_at")
        .order("updated_at", { ascending: false })
        .limit(500),
    ]);
  // Thumbnails are private: sign them all in one request. A missing link just shows the plain tile.
  const paths = (files.data ?? []).flatMap((f) => (f.thumb_path ? [f.thumb_path] : []));
  const signed = paths.length ? await supabase.storage.from("vault").createSignedUrls(paths, THUMB_SECONDS) : null;
  const urls = new Map((signed?.data ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : [])));
  const found = new Map((media.data ?? []).map((m) => [m.file_id, m]));
  const heard = new Map((transcripts.data ?? []).map((t) => [t.file_id, t]));
  const now = Date.now();
  const withThumbs = (files.data ?? []).map(({ thumb_path, ...f }) => ({
    ...f,
    thumb_url: thumb_path ? (urls.get(thumb_path) ?? null) : null,
    found:
      [
        readingSummary(found.get(f.id), found.get(f.id)?.updated_at, now),
        transcriptSummary(heard.get(f.id), heard.get(f.id)?.updated_at, now),
      ]
        .filter(Boolean)
        .join(" · ") || null,
  }));

  // Deleted files wait in Recently deleted. Of the rest, only current versions show; earlier ones
  // are listed with the file that replaced them.
  const live = currentFiles(withThumbs.filter((f) => !f.deleted_at));
  // Deleted series wait in Recently deleted with the files deleted at the same moment.
  const liveSeries = (series.data ?? []).filter((x) => !x.deleted_at);
  const goneSeries = (series.data ?? []).filter((x) => x.deleted_at);
  const goneAt = new Set(goneSeries.map((x) => `${x.id}|${Date.parse(x.deleted_at!)}`));
  const deletedFiles = withThumbs.filter((f) => f.deleted_at);
  const used = await storageUsed(supabase);

  // For each episode video: what must happen before its shots can be read, and the most it can cost.
  const readingOf = new Map((readings.data ?? []).map((r) => [r.file_id, r]));
  const storyDone = new Set((story.data ?? []).filter((n) => n.status === "done").map((n) => n.file_id));
  const shotReady = live.files.flatMap((f) => {
    if (f.kind !== "episode" || f.source_file_id || f.status !== "ready" || !f.episode_id) return [];
    const episode = (episodes.data ?? []).find((e) => e.id === f.episode_id);
    if (!episode) return [];
    const script = live.files.find(
      (x) =>
        x.kind === "script" && x.series_id === f.series_id && !x.season_id && !x.source_file_id && x.status === "ready",
    );
    const sr = script ? readingOf.get(script.id) : undefined;
    const m = found.get(f.id);
    const shots =
      m?.status === "done" ? (((m.result as { shots?: Shot[] } | null)?.shots ?? null) as Shot[] | null) : null;
    const problem = shotNotesProblem({
      shots,
      outline: (sr?.outline as unknown as Outline | undefined) ?? null,
      storyNotesDone: Boolean(script && storyDone.has(script.id)),
      episode,
    });
    const ceiling =
      sr && shots ? shotNotesCeilingUsd(sr.reading as unknown as ScriptReading, episode.number, shots) : null;
    return [{ file_id: f.id, episode_id: episode.id, problem, ai_ceiling_usd: ceiling }];
  });
  return {
    failed: [series, seasons, episodes, collections, members, files].some((r) => r.error),
    data: {
      series: liveSeries,
      deletedSeries: goneSeries.map((x) => ({
        id: x.id,
        title: x.title,
        deleted_at: x.deleted_at!,
        files: deletedFiles.filter(
          (f) => f.series_id === x.id && Date.parse(f.deleted_at!) === Date.parse(x.deleted_at!),
        ).length,
      })),
      seasons: seasons.data ?? [],
      episodes: episodes.data ?? [],
      collections: (collections.data ?? []).map((c) => ({
        ...c,
        file_ids: (members.data ?? []).filter((m) => m.collection_id === c.id).map((m) => m.file_id),
      })),
      files: live.files,
      earlier: live.earlier,
      storage: { used: used ?? 0, limit: STORAGE_LIMIT_BYTES },
      watermarks: watermarks.data ?? [],
      // Files deleted with a series are listed under that series, not one by one.
      deleted: deletedFiles.filter((f) => !goneAt.has(`${f.series_id}|${Date.parse(f.deleted_at!)}`)),
      readings: (readings.data ?? []).map(({ reading, ...r }) => ({
        ...r,
        outline: r.outline as unknown as Outline,
        ai_ceiling_usd: storyNotesCeilingUsd(reading as unknown as ScriptReading),
      })),
      storyNotes: (story.data ?? []) as unknown as StoryNotesRow[],
      shotNotes: (shotRows.data ?? []) as unknown as ShotNotesRow[],
      shotReady,
      cuts: (cuts.data ?? []) as CutSummary[],
    },
  };
}
