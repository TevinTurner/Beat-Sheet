import "server-only";
import { z } from "zod";
import { ceilingUsd, type JobKind } from "../agents/creativeDirectorAgent";
import {
  captionsRequest,
  FacesSchema,
  FrameReadingSchema,
  framesRequest,
  type CaptionsContext,
  type LookedAt,
  type SeoCaption,
} from "../agents/keyArtAgent";
import {
  PosterVariationSchema,
  SeoCaptionVariantSchema,
  ZeroGapCollageVariationSchema,
} from "../schemas/beatSheetExtensions";
import type { Trope } from "../schemas/creativeDirector";
import { pickCollages, tilingProblem } from "./collage";
import { loadCut, type CutRow } from "./cut-data";
import type { Json, Row } from "./database.types";
import { directorState, latestResult, loadFootage, loadPlaybooks, loadSet, loadTrope, type Footage } from "./director-data";
import { loadSeriesFonts } from "./font-data";
import {
  framesToLook,
  historyFrom,
  pickPosters,
  shotAt,
  TAG_MAX,
  TITLE_MAX,
  type CollageVariation,
  type Frame,
  type Grade,
  type PosterVariation,
  type Wanted,
  type Words,
} from "./key-art";
import { clock } from "./shot-notes";
import type { createClient } from "./supabase/server";
import { loadWatermarks } from "./watermark-data";

type Client = Awaited<ReturnType<typeof createClient>>;
export type Done = { ok: true } | { status: number; error: string };
/** Long enough to work through a page of posters without a reload. */
const PICTURE_SECONDS = 4 * 60 * 60;
export type RoundKind = "posters" | "collages";

/** Where an episode's frame is kept: the same path as frame_path in the worker's key_art.py. */
export const framePath = (ownerId: string, fileId: string, at: number) =>
  `${ownerId}/keyart/${fileId}/${Math.round(at * 1000)}.jpg`;

type Still = { id: string; name: string; path: string; made: boolean };

/** The series' stills from Dailies, without watermarked copies or replaced versions; Soul Cinema results first. */
async function loadStills(supabase: Client, seriesId: string): Promise<Still[]> {
  const [{ data: files }, { data: merges }] = await Promise.all([
    supabase
      .from("files")
      .select("id, original_name, storage_path, replaces_id")
      .eq("series_id", seriesId)
      .eq("kind", "still")
      .eq("status", "ready")
      .is("source_file_id", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("soul_merges").select("uploaded_still_id").eq("series_id", seriesId),
  ]);
  const made = new Set((merges ?? []).map((m) => m.uploaded_still_id));
  const replaced = new Set((files ?? []).map((f) => f.replaces_id).filter(Boolean));
  return (files ?? [])
    .filter((f) => !replaced.has(f.id))
    .map((f) => ({ id: f.id, name: f.original_name, path: f.storage_path, made: made.has(f.id) }))
    .sort((a, b) => Number(b.made) - Number(a.made));
}

async function loadRows(supabase: Client, files: string[]): Promise<Row<"key_art_frames">[]> {
  if (!files.length) return [];
  const { data, error } = await supabase.from("key_art_frames").select("*").in("file_id", files).limit(1000);
  if (error) throw new Error(`Couldn't read the frames: ${error.message}`);
  return data ?? [];
}

const filesOf = (footage: Footage, stills: Still[]) => [
  ...new Set([...footage.pool.map((p) => p.file), ...stills.map((s) => s.id)]),
];

async function loadSources(supabase: Client, cut: CutRow) {
  const [footage, stills] = await Promise.all([loadFootage(supabase, cut), loadStills(supabase, cut.series_id)]);
  if ("error" in footage) return footage;
  const rows = await loadRows(supabase, filesOf(footage.ok, stills));
  const wanted = framesToLook(
    footage.ok.pool,
    footage.ok.markers,
    stills.map((s) => s.id),
    rows.map((r) => ({ file: r.file_id, at: r.at_sec === null ? null : Number(r.at_sec) })),
  );
  return { ok: { footage: footage.ok, stills, rows, wanted } };
}

export async function planFrames(supabase: Client, cut: CutRow): Promise<{ ok: Wanted[] } | { error: string }> {
  const found = await loadSources(supabase, cut);
  return "error" in found ? found : { ok: found.ok.wanted };
}

export async function saveFrames(supabase: Client, ownerId: string, found: LookedAt[]): Promise<boolean> {
  const saved = await Promise.all(
    found.map((f) =>
      supabase.from("key_art_frames").upsert(
        {
          file_id: f.file,
          at_sec: f.at,
          path: f.at === null ? null : framePath(ownerId, f.file, f.at),
          width: f.width,
          height: f.height,
          faces: f.faces as unknown as Json,
          reading: f.reading as unknown as Json,
        },
        { onConflict: "file_id,at_sec" },
      ),
    ),
  );
  return saved.every((s) => !s.error);
}

export type PoolFrame = Frame & { url: string; name: string; made: boolean; keptOut: boolean };

/**
 * The frames that may be used as things stand now. One from an episode counts only while its moment is in
 * a shot the cut may show, before the ending as it's marked today, so moving the ending or hiding a shot
 * takes its frames out of every poster and collage, saved ones included.
 */
function usableFrames(rows: Row<"key_art_frames">[], footage: Footage, stills: Still[]) {
  const stillOf = new Map(stills.map((s) => [s.id, s]));
  return rows.flatMap((r) => {
    const reading = FrameReadingSchema.safeParse(r.reading);
    const faces = FacesSchema.safeParse(r.faces);
    if (!reading.success || !faces.success) return [];
    const at = r.at_sec === null ? null : Number(r.at_sec);
    const still = at === null ? stillOf.get(r.file_id) : undefined;
    const sid = at === null ? null : shotAt(r.file_id, at, footage.pool, footage.markers);
    const path = still?.path ?? r.path;
    if ((at === null ? !still : !sid) || !path) return [];
    const episode = footage.pool.find((p) => p.file === r.file_id)?.episode;
    return [
      {
        id: r.id,
        file: r.file_id,
        at,
        shot: still ? still.id : `${r.file_id}:${sid}`,
        width: r.width,
        height: r.height,
        faces: faces.data,
        reading: reading.data,
        path,
        name: still ? still.name : `Episode ${episode}, ${clock(at!)}`,
        made: still?.made ?? false,
        keptOut: r.kept_out,
      },
    ];
  });
}

export type Round<T> = { id: string; take: number; picked: string | null; items: T[] };

async function loadRounds(supabase: Client, cutId: string) {
  const { data, error } = await supabase
    .from("key_art_rounds")
    .select("*")
    .eq("cut_id", cutId)
    .order("take", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Couldn't read the posters and collages: ${error.message}`);
  const of = <T>(kind: RoundKind, schema: z.ZodType<T>): Round<T>[] =>
    (data ?? [])
      .filter((r) => r.kind === kind)
      .map((r) => ({ id: r.id, take: r.take, picked: r.picked, items: z.array(schema).safeParse(r.items).data ?? [] }))
      .sort((a, b) => b.take - a.take);
  const collages = of<CollageVariation>("collages", ZeroGapCollageVariationSchema).map((r) => ({
    ...r,
    items: r.items.filter((c) => !tilingProblem(c.tiles.map((t) => t.clipPathPolygonCss))),
  }));
  return { posters: of<PosterVariation>("posters", PosterVariationSchema), collages };
}

async function episodeTag(supabase: Client, cut: CutRow): Promise<string> {
  const { data } = await supabase.from("episodes").select("id, number").in("id", cut.episode_ids);
  const numbers = (data ?? []).map((e) => e.number).sort((a, b) => a - b);
  return numbers.length === 1 ? `Episode ${numbers[0]}` : numbers.length ? `Episodes ${numbers[0]}–${numbers.at(-1)}` : "";
}

/** The next four posters or collages. Free: Claude has already looked at every frame. */
export async function makeRound(supabase: Client, cut: CutRow, kind: RoundKind): Promise<Done> {
  const [found, rounds, set] = await Promise.all([
    loadSources(supabase, cut),
    loadRounds(supabase, cut.id),
    loadSet(supabase, cut.id),
  ]);
  if ("error" in found) return { status: 409, error: found.error };
  const { footage, stills, rows } = found.ok;
  const frames = usableFrames(rows, footage, stills).filter((f) => !f.keptOut);
  const take = (rounds[kind][0]?.take ?? -1) + 1;
  let made: { ok: PosterVariation[] | CollageVariation[] } | { error: string };
  if (kind === "posters") {
    const last = rounds.posters[0]?.items[0];
    const words: Words = last
      ? { title: last.titleText, tag: last.subtitleOrEpisodeTag }
      : { title: footage.seriesTitle.slice(0, TITLE_MAX), tag: await episodeTag(supabase, cut) };
    made = pickPosters(frames, historyFrom(rounds.posters.flatMap((r) => r.items), []), take, words);
  } else {
    const grade: Grade = set?.set.activeStylePreset.lutGrade ?? "muted_35mm_grain";
    made = pickCollages(frames, historyFrom([], rounds.collages.flatMap((r) => r.items)), take, grade);
  }
  if ("error" in made) return { status: 409, error: made.error };
  const { error } = await supabase
    .from("key_art_rounds")
    .insert({ cut_id: cut.id, kind, take, items: made.ok as unknown as Json });
  // Another tab made this same round a moment ago: it's the one to show.
  if (error && error.code !== "23505") return { status: 500, error: "Couldn't save those. Try again." };
  return { ok: true };
}

/** Keeps one of a round's four as the chosen one, in place of any other of its kind; null unpicks it. */
export async function pickOne(supabase: Client, cutId: string, roundId: string, item: string | null): Promise<Done> {
  const rounds = await loadRounds(supabase, cutId);
  const kind = rounds.posters.some((r) => r.id === roundId) ? "posters" : "collages";
  const round = rounds[kind].find((r) => r.id === roundId);
  const ids = (round?.items ?? []).map((x) => ("variationId" in x ? x.variationId : x.collageId));
  if (!round || (item !== null && !ids.includes(item))) return { status: 404, error: "That one isn't here any more." };
  const others = rounds[kind].filter((r) => r.id !== roundId && r.picked).map((r) => r.id);
  const set = await supabase.from("key_art_rounds").update({ picked: item }).eq("id", roundId);
  const cleared = others.length ? await supabase.from("key_art_rounds").update({ picked: null }).in("id", others) : null;
  return set.error || cleared?.error ? { status: 500, error: "Couldn't save your choice. Try again." } : { ok: true };
}

/** The title and episode line, on every poster of this cut. */
export async function setWords(supabase: Client, cutId: string, title: unknown, tag: unknown): Promise<Done> {
  const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
  const words = { title: clean(title), tag: clean(tag) };
  if (!words.title || words.title.length > TITLE_MAX) return { status: 400, error: `The title needs 1 to ${TITLE_MAX} characters.` };
  if (words.tag.length > TAG_MAX) return { status: 400, error: `Keep the episode line under ${TAG_MAX} characters.` };
  const { posters } = await loadRounds(supabase, cutId);
  const saved = await Promise.all(
    posters.map((r) =>
      supabase
        .from("key_art_rounds")
        .update({
          items: r.items.map((p) => ({ ...p, titleText: words.title, subtitleOrEpisodeTag: words.tag })) as unknown as Json,
        })
        .eq("id", r.id),
    ),
  );
  return saved.some((s) => s.error) ? { status: 500, error: "Couldn't save the words. Try again." } : { ok: true };
}

/** The owner's own say: keeps a frame out of the next posters and collages, or lets it back in. */
export async function keepOut(supabase: Client, frameId: string, out: boolean): Promise<Done> {
  const { data, error } = await supabase.from("key_art_frames").update({ kept_out: out }).eq("id", frameId).select("id");
  if (error) return { status: 500, error: "Couldn't save that. Try again." };
  return data?.length ? { ok: true } : { status: 404, error: "That frame isn't here any more." };
}

// ---------------------------------------------------------------------------------------------
// Captions

export async function captionsContext(
  supabase: Client,
  cut: CutRow,
  trope: Trope,
): Promise<{ ok: CaptionsContext } | { error: string }> {
  const [footage, playbooks, tag] = await Promise.all([
    loadFootage(supabase, cut),
    loadPlaybooks(supabase),
    episodeTag(supabase, cut),
  ]);
  if ("error" in footage) return footage;
  const playbook = playbooks[trope]?.playbook;
  if (!playbook) return { error: "Research this trope first, on the A, B and C page." };
  if (!footage.ok.pool.some((p) => p.safe)) return { error: "No shots in this cut are safe to show yet." };
  return { ok: { seriesTitle: footage.ok.seriesTitle, episodeTag: tag, angle: cut.angle, pool: footage.ok.pool, playbook } };
}

async function loadCaptions(supabase: Client, cutId: string): Promise<{ packs: SeoCaption[]; madeAt: string } | null> {
  const row = await latestResult(supabase, cutId, "captions");
  const read = z.array(SeoCaptionVariantSchema).length(3).safeParse((row?.result as { captions?: unknown } | null)?.captions);
  return row && read.success ? { packs: read.data, madeAt: row.updated_at } : null;
}

// ---------------------------------------------------------------------------------------------
// The page

export async function loadRelease(supabase: Client, cutId: string) {
  const found = await loadCut(supabase, cutId);
  if (!found) return null;
  const { cut } = found;
  const kinds: JobKind[] = ["frames", "captions"];
  const [sources, rounds, captions, playbooks, named, set, marks, fonts, { data: series }, { data: job }, tag] =
    await Promise.all([
      loadSources(supabase, cut),
      loadRounds(supabase, cutId),
      loadCaptions(supabase, cutId),
      loadPlaybooks(supabase),
      loadTrope(supabase, cutId),
      loadSet(supabase, cutId),
      loadWatermarks(supabase),
      loadSeriesFonts(supabase, [cut.series_id]),
      supabase.from("series").select("title, default_watermark_id").eq("id", cut.series_id).maybeSingle(),
      supabase
        .from("director_jobs")
        .select("kind, status, attempt, error, updated_at")
        .eq("cut_id", cutId)
        .in("kind", kinds)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      episodeTag(supabase, cut),
    ]);
  const open = "ok" in sources ? usableFrames(sources.ok.rows, sources.ok.footage, sources.ok.stills) : [];
  const paths = [...new Set(open.map((f) => f.path))];
  const { data: signed } = paths.length
    ? await supabase.storage.from("vault").createSignedUrls(paths, PICTURE_SECONDS)
    : { data: [] };
  const urlOf = new Map((signed ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : [])));
  const frames: PoolFrame[] = open.flatMap(({ path, ...f }) => {
    const url = urlOf.get(path);
    return url ? [{ ...f, url }] : [];
  });
  const researched = Object.keys(playbooks) as Trope[];
  const likely = set?.set.detectedTrope ?? named?.trope;
  const trope = researched.find((t) => t === likely) ?? researched[0] ?? null;
  const usableMarks = marks.filter((m) => m.logo_url);
  const wanted = "ok" in sources ? sources.ok.wanted : [];
  return {
    cut,
    problem: "error" in sources ? sources.error : null,
    frames,
    /** How many haven't been looked at yet. */
    wanted: wanted.length,
    lookCeiling: wanted.length ? ceilingUsd(framesRequest(wanted)) : 0,
    posters: rounds.posters,
    collages: rounds.collages,
    words: { title: series?.title ?? "", tag },
    captions,
    researched,
    trope,
    captionsCeiling:
      trope && "ok" in sources
        ? ceilingUsd(
            captionsRequest({
              seriesTitle: series?.title ?? "",
              episodeTag: tag,
              angle: cut.angle,
              pool: sources.ok.footage.pool,
              playbook: playbooks[trope]!.playbook,
            }),
          )
        : 0,
    job: directorState(job),
    marks: usableMarks,
    markId: (usableMarks.find((m) => m.id === series?.default_watermark_id) ?? usableMarks[0])?.id ?? null,
    fonts: fonts[cut.series_id],
  };
}
export type ReleasePage = NonNullable<Awaited<ReturnType<typeof loadRelease>>>;
