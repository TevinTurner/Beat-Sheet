import "server-only";
import {
  ceilingUsd,
  recheckSet,
  researchRequest,
  tropeRequest,
  VARIANT_IDS,
  wholeSentences,
  variantsProblem,
  variantsRequest,
  type Inspo,
  type TropeReading,
  type VariantContext,
  type VariantId,
} from "../agents/creativeDirectorAgent";
import { TropeCategorySchema } from "../schemas/beatSheetExtensions";
import {
  InspoReadingSchema,
  SENTENCES_MAX,
  TropePlaybookSchema,
  VideoSetSchema,
  type InspoReading,
  type Trope,
  type TropePlaybook,
  type VideoSet,
} from "../schemas/creativeDirector";
import { isEffect, songsProblem, type Song } from "./audio-router";
import { isUuid } from "./api";
import { cutReadiness, loadCut, type CutRow } from "./cut-data";
import type { PoolShot } from "./cut-edit";
import { cutMedia } from "./cut-media";
import { JOB_STALE_MS, MODES, type Mode } from "./cuts";
import { loadEndingMarkers } from "./ending-data";
import { mimeFromName } from "./files";
import type { EndingMarkers } from "./locked-ending";
import { dialogueLines } from "./media-readings";
import type { Shot, ShotNotes } from "./shot-notes";
import { marksFrom, shotVerdicts } from "./spoilers";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** What a set of cuts was asked for: kept on its job, so a retry or a second step asks for the same. */
export type VariantsInput = {
  format: Mode;
  trope: Trope;
  presetId: string;
  songIds: string[];
  inspo: Inspo | null;
};

export type Playbook = {
  playbook: TropePlaybook;
  sources: { url: string; title: string }[];
  researchedAt: string;
};

/** The pages Claude was shown, kept to real web links. */
export function readSources(raw: unknown): Playbook["sources"] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((s: { url?: unknown; title?: unknown } | null) =>
    typeof s?.url === "string" && /^https?:\/\//.test(s.url)
      ? [{ url: s.url.slice(0, 500), title: (typeof s.title === "string" && s.title ? s.title : s.url).slice(0, 200) }]
      : [],
  );
}

/** Every trope researched so far. One that no longer reads is left out, so it's simply researched again. */
export async function loadPlaybooks(supabase: Client): Promise<Partial<Record<Trope, Playbook>>> {
  const { data, error } = await supabase.from("trope_playbooks").select("trope, playbook, sources, researched_at");
  if (error) throw new Error(`Couldn't read the playbooks: ${error.message}`);
  const out: Partial<Record<Trope, Playbook>> = {};
  for (const row of data ?? []) {
    const read = TropePlaybookSchema.safeParse(row.playbook);
    if (read.success && read.data.trope === row.trope)
      out[read.data.trope] = {
        // Ones saved before notes were kept whole can stop mid-sentence.
        playbook: {
          ...read.data,
          hookPacing: wholeSentences(read.data.hookPacing, SENTENCES_MAX),
          audioDropTiming: wholeSentences(read.data.audioDropTiming, SENTENCES_MAX),
        },
        sources: readSources(row.sources),
        researchedAt: row.researched_at,
      };
  }
  return out;
}

export async function loadInspo(supabase: Client, source: string): Promise<InspoReading | null> {
  const { data } = await supabase.from("inspo_readings").select("reading").eq("source", source).maybeSingle();
  const read = InspoReadingSchema.safeParse(data?.reading);
  return read.success ? read.data : null;
}

export type Footage = {
  pool: PoolShot[];
  markers: EndingMarkers;
  lines: VariantContext["lines"];
  seriesTitle: string;
};

/**
 * The cut's shots as they may be used now. The pool was saved with the first cut, so each shot is
 * checked again against the spoiler marks and the AI's reading as they stand: a shot hidden since, or
 * past a turn that has moved, is held back. Nothing here ever opens up a shot the pool held back.
 */
export async function loadFootage(supabase: Client, cut: CutRow): Promise<{ ok: Footage } | { error: string }> {
  const saved = cut.pool ?? [];
  if (!saved.length) return { error: "Make a first cut before the A, B and C versions." };
  const ready = await cutReadiness(supabase, cut);
  const current = new Set(Object.values(ready.videos));
  const files = [...new Set(saved.map((p) => p.file))].filter((f) => current.has(f));
  if (!files.length) return { error: "This episode's video has changed. Make the first cut again." };
  const [markers, media, notes, marks, heard, series] = await Promise.all([
    loadEndingMarkers(supabase, files),
    supabase.from("media_readings").select("file_id, result").in("file_id", files).eq("status", "done"),
    supabase.from("shot_notes").select("file_id, notes").in("file_id", files).eq("status", "done"),
    supabase.from("spoiler_marks").select("file_id, turn_at, ending_at, shots").in("file_id", files),
    supabase.from("transcripts").select("file_id, status, result").in("file_id", files).eq("status", "done"),
    supabase.from("series").select("title").eq("id", cut.series_id).maybeSingle(),
  ]);
  if (media.error || notes.error || marks.error || heard.error || series.error)
    return { error: "Couldn't read the episode's shots. Try again." };
  // Without the dialogue, music would play over lines at full level, and lines would be cut in half.
  if ((heard.data ?? []).length < files.length)
    return { error: "The episode's dialogue hasn't been heard yet. Try again in a few minutes." };
  const now = new Map<string, { end: number }>();
  for (const m of media.data ?? []) {
    const result = m.result as { shots?: Shot[]; duration?: number } | null;
    const n = (notes.data ?? []).find((x) => x.file_id === m.file_id)?.notes as unknown as ShotNotes | undefined;
    const verdicts = shotVerdicts(
      result?.shots ?? [],
      n ?? null,
      marksFrom((marks.data ?? []).find((x) => x.file_id === m.file_id)),
      cut.reveal,
      Number(result?.duration) || undefined,
    );
    for (const v of verdicts) if (v.safe) now.set(`${m.file_id}:${v.sid}`, { end: v.usableEnd });
  }
  return {
    ok: {
      pool: saved
        .filter((p) => current.has(p.file))
        .map((p) => {
          const v = now.get(`${p.file}:${p.shot}`);
          return v ? { ...p, end: Math.min(p.end, v.end) } : { ...p, safe: false };
        }),
      markers,
      lines: Object.fromEntries(
        (heard.data ?? []).map((t) => [t.file_id, dialogueLines({ status: "done", result: t.result } as never)]),
      ),
      seriesTitle: series.data?.title ?? "",
    },
  };
}

export type SongChoice = { id: string; name: string; effect: boolean; pixabay: boolean; problem: string | null };
type SongRow = { choice: SongChoice; song: Song | null };

/** The series' songs and sounds, and whether each can be used yet. */
async function seriesSongs(supabase: Client, seriesId: string): Promise<SongRow[]> {
  const { data } = await supabase
    .from("files")
    .select("id, original_name, source_site, media_readings(status, result)")
    .eq("series_id", seriesId)
    .eq("kind", "song")
    .eq("status", "ready")
    .is("source_file_id", null)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  const nums = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : []);
  return (data ?? []).map((f) => {
    const m = (Array.isArray(f.media_readings) ? f.media_readings[0] : f.media_readings) as
      | { status: string; result: Record<string, unknown> | null }
      | null
      | undefined;
    const r = m?.status === "done" ? m.result : null;
    const duration = Number(r?.duration) || 0;
    const at = (v: unknown) => (typeof v === "number" ? v : null);
    const song: Song | null =
      r && duration > 0
        ? {
            fileId: f.id,
            name: f.original_name,
            source: f.source_site === "pixabay" ? "pixabay_royalty_free" : "user_upload",
            duration,
            beats: nums(r.beats),
            downbeats: nums(r.downbeats),
            introEndsAt: at(r.intro_ends_at),
            dropAt: at(r.drop_at),
          }
        : null;
    const problem = song
      ? null
      : m?.status === "failed"
        ? "Its beats couldn't be found."
        : "Its beats are being found. Usually a minute or two.";
    return {
      choice: {
        id: f.id,
        name: f.original_name,
        effect: song ? isEffect(song) : false,
        pixabay: f.source_site === "pixabay",
        problem,
      },
      song,
    };
  });
}

/** Everything the agent needs for the cuts, loaded fresh, or a plain reason it can't be made. */
export async function variantContext(
  supabase: Client,
  cut: CutRow,
  input: VariantsInput,
): Promise<{ ok: VariantContext } | { error: string }> {
  const [footage, playbooks, songs, reading] = await Promise.all([
    loadFootage(supabase, cut),
    loadPlaybooks(supabase),
    input.songIds.length ? seriesSongs(supabase, cut.series_id) : Promise.resolve([] as SongRow[]),
    input.inspo ? loadInspo(supabase, "url" in input.inspo ? input.inspo.url : `file:${input.inspo.fileId}`) : null,
  ]);
  if ("error" in footage) return footage;
  const playbook = playbooks[input.trope]?.playbook;
  const preset = playbook?.stylePresets.find((p) => p.presetId === input.presetId);
  if (!playbook || !preset) return { error: "Choose a style again: this trope's styles have changed." };
  const picked: Song[] = [];
  for (const id of input.songIds) {
    const row = songs.find((s) => s.choice.id === id);
    if (!row) return { error: "One of those songs isn't in this series any more." };
    if (!row.song) return { error: `${row.choice.name}: ${row.choice.problem}` };
    picked.push(row.song);
  }
  const wrong = songsProblem(picked);
  if (wrong) return { error: wrong };
  const { pool, markers, lines, seriesTitle } = footage.ok;
  const short = variantsProblem({ pool, markers, format: input.format });
  if (short) return { error: short };
  return {
    ok: {
      projectId: cut.id,
      seriesTitle,
      format: input.format,
      angle: cut.angle,
      playbook,
      preset,
      inspo:
        input.inspo && reading ? { url: "url" in input.inspo ? input.inspo.url : null, reading } : null,
      pool,
      markers,
      lines,
      songs: picked,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Jobs, and the page

export type JobState = {
  kind: "trope" | "research" | "inspo" | "variants" | "frames" | "captions";
  status: "working" | "done" | "failed";
  retry: boolean;
  error: string | null;
};

/** A job that has said nothing for this long is over: the worker stops at 15 minutes. */
const STALE_MS = JOB_STALE_MS + 60_000;

export function directorState(
  job: { kind: string; status: string; attempt: number; error: string | null; updated_at: string } | null,
  now = Date.now(),
): JobState | null {
  if (!job) return null;
  const running = job.status === "working" || job.status === "answered" || job.status === "checking";
  const stale = job.status === "working" && now - Date.parse(job.updated_at) > STALE_MS;
  return {
    kind: job.kind as JobState["kind"],
    status: stale ? "failed" : running ? "working" : (job.status as "done" | "failed"),
    retry: job.attempt > 0,
    error: stale ? "This step took too long and was stopped. Try again." : job.error,
  };
}

export async function latestResult(supabase: Client, cutId: string, kind: string) {
  const { data } = await supabase
    .from("director_jobs")
    .select("id, input, result, updated_at")
    .eq("cut_id", cutId)
    .eq("kind", kind)
    .eq("status", "done")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

/** What the trope was last read as on this cut, if Claude was asked. */
export async function loadTrope(supabase: Client, cutId: string): Promise<TropeReading | null> {
  const found = (await latestResult(supabase, cutId, "trope"))?.result as Partial<TropeReading> | null | undefined;
  const trope = TropeCategorySchema.safeParse(found?.trope);
  return trope.success ? { trope: trope.data, why: String(found?.why ?? "") } : null;
}

export async function loadSet(supabase: Client, cutId: string): Promise<{ set: VideoSet; madeAt: string } | null> {
  const row = await latestResult(supabase, cutId, "variants");
  const read = VideoSetSchema.safeParse(row?.result);
  return row && read.success ? { set: read.data, madeAt: row.updated_at } : null;
}

/** Stands in for a researched playbook when only the cost of a request is wanted. */
const SAMPLE: TropePlaybook = {
  trope: "first_spark",
  hookBySec: 1,
  averageShotSec: 1.5,
  hookPacing: "x".repeat(300),
  audioDropAt: 0.6,
  audioDropTiming: "x".repeat(300),
  visualTrends: Array.from({ length: 6 }, () => "x".repeat(120)),
  musicMoods: ["x"],
  stylePresets: [],
};

/** The A, B and C page: the trope, its styles, the music, the last set, and what each step could cost. */
export async function loadDirector(supabase: Client, cutId: string) {
  const found = await loadCut(supabase, cutId);
  if (!found) return null;
  const { cut } = found;
  const [footage, playbooks, trope, made, songs, { data: job }, { data: files }] = await Promise.all([
    loadFootage(supabase, cut),
    loadPlaybooks(supabase),
    loadTrope(supabase, cutId),
    loadSet(supabase, cutId),
    seriesSongs(supabase, cut.series_id),
    supabase
      .from("director_jobs")
      .select("kind, status, attempt, error, updated_at")
      .eq("cut_id", cutId)
      // The Release page's own steps show there.
      .in("kind", ["trope", "research", "inspo", "variants"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("files")
      .select("id, original_name, mime_type")
      .eq("series_id", cut.series_id)
      .eq("kind", "inspo")
      .eq("status", "ready")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const formats = Object.fromEntries(
    MODES.map((format) => {
      if ("error" in footage) return [format, { problem: footage.error, ceiling: 0 }];
      const c = {
        ...footage.ok,
        projectId: cut.id,
        format,
        angle: cut.angle,
        playbook: SAMPLE,
        preset: { ...SAMPLE_PRESET },
        inspo: null,
        songs: [],
      };
      return [format, { problem: variantsProblem(c), ceiling: ceilingUsd(variantsRequest(c)) }];
    }),
  ) as Record<Mode, { problem: string | null; ceiling: number }>;
  return {
    cut,
    problem: "error" in footage ? footage.error : null,
    trope,
    playbooks,
    set: made,
    job: directorState(job),
    songs: songs.map((s) => s.choice),
    inspoFiles: (files ?? []).map((f) => ({
      id: f.id,
      name: f.original_name,
      video: (mimeFromName(f.original_name) ?? f.mime_type).startsWith("video/"),
    })),
    formats,
    researchCeiling: ceilingUsd(researchRequest("first_spark")),
    tropeCeiling: "error" in footage ? 0 : ceilingUsd(tropeRequest(footage.ok.pool, cut.angle)),
  };
}
const SAMPLE_PRESET = {
  presetId: "sample",
  label: "Sample",
  trope: "first_spark",
  allowHeartstopperOverlays: true,
  lutGrade: "warm_amber_teal",
  pacingStyle: "kinetic_hook",
} as const;
export type DirectorPage = NonNullable<Awaited<ReturnType<typeof loadDirector>>>;

// ---------------------------------------------------------------------------------------------
// The Screening Room

/** How long the player's signed addresses last. */
const MEDIA_SECONDS = 4 * 60 * 60;

/** One cut's A, B and C, ready to play, each checked again against the ending as it's marked now. */
export async function loadSetScreen(supabase: Client, cutId: string) {
  if (!isUuid(cutId)) return null;
  const [found, made] = await Promise.all([loadCut(supabase, cutId), loadSet(supabase, cutId)]);
  if (!found || !made) return null;
  const { cut } = found;
  const { set } = made;
  const clips = set.videoVariants.flatMap((v) => v.clips.flatMap((c) => (c.type === "shot" ? [c.sourceVideoId] : [])));
  const songIds = [...new Set(set.videoVariants.flatMap((v) => v.audioTracks.map((t) => t.fileId)))];
  const ready = await cutReadiness(supabase, cut);
  const [{ media, previews }, problems, { data: rows }] = await Promise.all([
    cutMedia(supabase, { ...cut, song_file_id: null }, ready),
    loadEndingMarkers(supabase, clips).then(
      (markers) => recheckSet(set, markers),
      () =>
        Object.fromEntries(
          VARIANT_IDS.map((id) => [id, "Couldn't check it against the ending. Reload to try again."]),
        ) as Record<VariantId, string>,
    ),
    songIds.length
      ? supabase
          .from("files")
          .select("id, original_name, storage_path")
          .in("id", songIds)
          .eq("kind", "song")
          .is("deleted_at", null)
      : Promise.resolve({ data: [] as { id: string; original_name: string; storage_path: string }[] }),
  ]);
  const paths = (rows ?? []).map((r) => r.storage_path);
  const { data: signed } = paths.length
    ? await supabase.storage.from("vault").createSignedUrls(paths, MEDIA_SECONDS)
    : { data: [] };
  const urlOf = new Map((signed ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : [])));
  return {
    cutId,
    title: cut.title,
    platform: cut.platform,
    madeAt: made.madeAt,
    set,
    problems,
    previews,
    media: {
      videos: media.videos,
      fonts: media.fonts,
      songs: Object.fromEntries((rows ?? []).map((r) => [r.id, urlOf.get(r.storage_path) ?? null])),
    },
    songNames: Object.fromEntries((rows ?? []).map((r) => [r.id, r.original_name])),
  };
}
export type SetScreen = NonNullable<Awaited<ReturnType<typeof loadSetScreen>>>;
