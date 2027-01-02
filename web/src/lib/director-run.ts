import "server-only";
import {
  ceilingUsd,
  checkInspo,
  checkPlaybook,
  checkTrope,
  checkVariants,
  inspoKey,
  inspoRequest,
  MAX_RETRIES,
  readInspoUrl,
  researchRequest,
  retryRequest,
  tropeRequest,
  variantsRequest,
  type Checked,
  type DirectorRequest,
  type Inspo,
  type JobKind,
} from "../agents/creativeDirectorAgent";
import { captionsRequest, checkCaptions, checkFrames, framesRequest } from "../agents/keyArtAgent";
import { CutFormatSchema, TropeCategorySchema } from "../schemas/beatSheetExtensions";
import type { Trope } from "../schemas/creativeDirector";
import { isUuid } from "./api";
import { MAX_EFFECTS, MAX_SONGS } from "./audio-router";
import type { CutRow } from "./cut-data";
import { capProblem } from "./cut-guard";
import type { Json, Row } from "./database.types";
import {
  directorState,
  loadFootage,
  loadPlaybooks,
  readSources,
  variantContext,
  type VariantsInput,
} from "./director-data";
import type { Wanted } from "./key-art";
import { captionsContext, planFrames, saveFrames } from "./key-art-data";
import { requestDirector, workerReady } from "./worker";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;
type Job = Row<"director_jobs">;
export type Outcome = { ok: true; cached?: true } | { status: number; error: string };
/** A job's input. `then` is the cuts to make once an inspiration has been read. */
type Input = Partial<Omit<VariantsInput, "inspo">> & { inspo?: Inspo | null; then?: VariantsInput; frames?: Wanted[] };

const NO_WORKER = "Couldn't reach the worker. Try again in a minute.";
const save = (fields: object) => ({ ...fields, updated_at: new Date().toISOString() });

/** Opens a job and sends it. The database allows one at a time for each cut, whoever asks. */
async function start(
  supabase: Client,
  cutId: string,
  kind: JobKind,
  input: Input,
  request: DirectorRequest,
  ceiling = ceilingUsd(request),
): Promise<Outcome> {
  if (!workerReady()) return { status: 503, error: "The worker isn't set up yet." };
  const over = await capProblem(supabase, ceiling);
  if (over) return { status: 409, error: over };
  const { data, error } = await supabase
    .from("director_jobs")
    .insert({ cut_id: cutId, kind, input: input as Json })
    .select("id")
    .single();
  if (error?.code === "23505") return { status: 409, error: "Beat Sheet is already working on this." };
  if (error || !data) return { status: 500, error: "Couldn't start. Try again." };
  if (await requestDirector(data.id, request)) return { ok: true };
  await supabase.from("director_jobs").update(save({ status: "failed", error: NO_WORKER })).eq("id", data.id);
  return { status: 502, error: NO_WORKER };
}

/** Frees the cut from a job whose worker never came back, so a new one can start. */
async function clearStale(supabase: Client, cutId: string): Promise<void> {
  const { data } = await supabase.from("director_jobs").select("*").eq("cut_id", cutId).eq("status", "working");
  for (const job of data ?? []) {
    const state = directorState(job);
    if (state?.status === "failed")
      await supabase
        .from("director_jobs")
        .update(save({ status: "failed", error: state.error }))
        .eq("id", job.id)
        .eq("status", "working")
        .eq("updated_at", job.updated_at);
  }
}

export async function startTrope(supabase: Client, cut: CutRow): Promise<Outcome> {
  await clearStale(supabase, cut.id);
  const footage = await loadFootage(supabase, cut);
  if ("error" in footage) return { status: 409, error: footage.error };
  const request = tropeRequest(footage.ok.pool, cut.angle);
  return start(supabase, cut.id, "trope", {}, request);
}

/** Researches a trope, unless it has been already. `refresh` is the owner asking for a fresh look. */
export async function startResearch(supabase: Client, cutId: string, trope: Trope, refresh = false): Promise<Outcome> {
  if (!refresh && (await loadPlaybooks(supabase))[trope]) return { ok: true, cached: true };
  await clearStale(supabase, cutId);
  return start(supabase, cutId, "research", { trope }, researchRequest(trope));
}

/** Makes the A, B and C cuts, reading the inspiration first if it hasn't been read before. */
export async function startVariants(supabase: Client, cut: CutRow, input: VariantsInput): Promise<Outcome> {
  await clearStale(supabase, cut.id);
  const context = await variantContext(supabase, cut, input);
  if ("error" in context) return { status: 409, error: context.error };
  const request = variantsRequest(context.ok);
  if (!input.inspo || context.ok.inspo) return start(supabase, cut.id, "variants", input, request);
  const first = inspoRequest(input.inspo);
  // Both steps have to fit under the cap, or the reading would be paid for and the cuts refused.
  return start(
    supabase,
    cut.id,
    "inspo",
    { inspo: input.inspo, then: input },
    first,
    ceilingUsd(first) + ceilingUsd(request),
  );
}

/** Has Claude look at the frames it hasn't seen yet, for posters and collages. Each is only ever paid for once. */
export async function startFrames(supabase: Client, cut: CutRow): Promise<Outcome> {
  await clearStale(supabase, cut.id);
  const plan = await planFrames(supabase, cut);
  if ("error" in plan) return { status: 409, error: plan.error };
  if (!plan.ok.length) return { status: 409, error: "Every frame this cut may show has been looked at." };
  return start(supabase, cut.id, "frames", { frames: plan.ok }, framesRequest(plan.ok));
}

/** Writes the three caption packs, from the trope's research. */
export async function startCaptions(supabase: Client, cut: CutRow, trope: Trope): Promise<Outcome> {
  await clearStale(supabase, cut.id);
  const context = await captionsContext(supabase, cut, trope);
  if ("error" in context) return { status: 409, error: context.error };
  return start(supabase, cut.id, "captions", { trope }, captionsRequest(context.ok));
}

/** Reads the page's request for A, B and C, or says what's wrong in plain words. */
export async function readVariantsInput(
  supabase: Client,
  cut: CutRow,
  body: Record<string, unknown>,
): Promise<{ ok: VariantsInput } | { error: string }> {
  const format = CutFormatSchema.safeParse(body.format);
  if (!format.success) return { error: "Choose a format." };
  const trope = TropeCategorySchema.safeParse(body.trope);
  if (!trope.success || typeof body.presetId !== "string") return { error: "Choose a style." };
  const ids = Array.isArray(body.songIds) ? body.songIds : [];
  if (!ids.every(isUuid) || new Set(ids).size !== ids.length || ids.length > MAX_SONGS + MAX_EFFECTS)
    return { error: "Choose different songs." };
  let inspo: Inspo | null = null;
  const wanted = body.inspo as { url?: unknown; fileId?: unknown } | null | undefined;
  if (typeof wanted?.url === "string" && wanted.url.trim()) {
    const url = readInspoUrl(wanted.url);
    if ("error" in url) return url;
    inspo = { url: url.ok };
  } else if (isUuid(wanted?.fileId)) {
    const { data } = await supabase
      .from("files")
      .select("id, mime_type")
      .eq("id", wanted.fileId)
      .eq("series_id", cut.series_id)
      .eq("kind", "inspo")
      .eq("status", "ready")
      .is("deleted_at", null)
      .maybeSingle();
    if (!data) return { error: "That inspiration file isn't in this series any more." };
    inspo = { fileId: data.id, video: data.mime_type.startsWith("video/") };
  }
  return {
    ok: { format: format.data, trope: trope.data, presetId: body.presetId, songIds: ids as string[], inspo },
  };
}

type Answer = { data?: unknown; sources?: unknown; measured?: unknown } | null;
/** A checked answer: what to keep on the job, and what to start next. */
type Step = { result: unknown; store?: () => Promise<boolean>; next?: () => Promise<Outcome> };

/** Checks one job's answer. Also gives the request that made it, for a retry. */
async function check(
  supabase: Client,
  cut: CutRow,
  job: Job,
): Promise<{ request: DirectorRequest; checked: Checked<Step> } | { error: string }> {
  const input = job.input as Input;
  const answer = job.answer as Answer;
  const raw = answer?.data;
  const map = <T>(c: Checked<T>, step: (ok: T) => Step): Checked<Step> => ("ok" in c ? { ok: step(c.ok) } : c);

  if (job.kind === "trope") {
    const footage = await loadFootage(supabase, cut);
    if ("error" in footage) return footage;
    return {
      request: tropeRequest(footage.ok.pool, cut.angle),
      checked: map(checkTrope(raw), (trope) => ({
        result: trope,
        next: () => startResearch(supabase, cut.id, trope.trope),
      })),
    };
  }
  if (job.kind === "research" && input.trope) {
    const trope = input.trope;
    return {
      request: researchRequest(trope),
      checked: map(checkPlaybook(raw, trope), (playbook) => ({
        result: null,
        store: async () => {
          // A retry asks without searching again, so it has no sources: keep the ones already saved.
          const sources = readSources(answer?.sources);
          const kept = sources.length ? sources : readSources((job.result as { sources?: unknown } | null)?.sources);
          const { error } = await supabase
            .from("trope_playbooks")
            .upsert(
              { trope, playbook: playbook as Json, sources: kept, researched_at: new Date().toISOString() },
              { onConflict: "owner_id,trope" },
            );
          return !error;
        },
      })),
    };
  }
  if (job.kind === "inspo" && input.inspo) {
    const inspo = input.inspo;
    // A retry doesn't send the video again: its measurements are the first answer's.
    const measured = answer?.measured ?? (job.result as { measured?: unknown } | null)?.measured;
    return {
      request: inspoRequest(inspo),
      checked: map(checkInspo(raw, inspo, measured), (reading) => ({
        result: null,
        store: async () => {
          const { error } = await supabase.from("inspo_readings").upsert(
            {
              source: inspoKey(inspo),
              file_id: "fileId" in inspo ? inspo.fileId : null,
              reading: reading as Json,
            },
            { onConflict: "owner_id,source" },
          );
          return !error;
        },
        next: input.then ? () => startVariants(supabase, cut, input.then!) : undefined,
      })),
    };
  }
  if (job.kind === "variants") {
    const context = await variantContext(supabase, cut, input as VariantsInput);
    if ("error" in context) return context;
    return {
      request: variantsRequest(context.ok),
      checked: map(checkVariants(raw, context.ok, job.attempt >= MAX_RETRIES), (set) => ({ result: set })),
    };
  }
  if (job.kind === "frames" && input.frames) {
    const wanted = input.frames;
    // A retry doesn't send the pictures again: their measurements are the first answer's.
    const measured = answer?.measured ?? (job.result as { measured?: unknown } | null)?.measured;
    return {
      request: framesRequest(wanted),
      checked: map(checkFrames(raw, wanted, measured), (found) => ({
        result: null,
        store: () => saveFrames(supabase, job.owner_id, found),
      })),
    };
  }
  if (job.kind === "captions" && input.trope) {
    const context = await captionsContext(supabase, cut, input.trope);
    if ("error" in context) return context;
    return {
      request: captionsRequest(context.ok),
      checked: map(checkCaptions(raw), (captions) => ({ result: { trope: input.trope, captions } })),
    };
  }
  return { error: "This step can't be read. Start it again." };
}

/**
 * Checks an answer that's waiting, if there is one, and moves on: saves it, starts the step after it,
 * or asks Claude to fix it. Safe to call as often as the page likes, from two tabs at once: an answer
 * is claimed in the database before it's touched, and a claim that never finished is taken over.
 */
export async function collect(supabase: Client, cut: CutRow): Promise<void> {
  await clearStale(supabase, cut.id);
  const abandoned = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data: claimed } = await supabase
    .from("director_jobs")
    .update(save({ status: "checking" }))
    .eq("cut_id", cut.id)
    .or(`status.eq.answered,and(status.eq.checking,updated_at.lt."${abandoned}")`)
    .select("*")
    .maybeSingle();
  if (!claimed) return;
  const job = claimed as Job;
  const finish = (fields: object) =>
    supabase.from("director_jobs").update(save(fields)).eq("id", job.id).eq("status", "checking");
  const failed = (error: string) => finish({ status: "failed", error: error.slice(0, 300), answer: null });

  let found: Awaited<ReturnType<typeof check>>;
  try {
    found = await check(supabase, cut, job);
  } catch {
    await failed("Couldn't check Claude's answer. Try again.");
    return;
  }
  if ("error" in found) {
    await failed(found.error);
    return;
  }
  const { request, checked } = found;
  if ("issues" in checked) {
    if (job.attempt >= MAX_RETRIES) {
      await failed(`Claude's answer didn't pass the checks: ${checked.issues[0]}`);
      return;
    }
    const answer = job.answer as Answer;
    // What only the first answer carries (its sources, a video's measurements) waits on the row.
    const carried = job.result ?? ({ sources: answer?.sources ?? [], measured: answer?.measured ?? null } as unknown as Json);
    const { data: sent } = await finish({
      status: "working",
      attempt: job.attempt + 1,
      answer: null,
      result: carried,
    }).select("id");
    if (sent?.length && !(await requestDirector(job.id, retryRequest(request, answer?.data, checked.issues))))
      await supabase
        .from("director_jobs")
        .update(save({ status: "failed", error: NO_WORKER }))
        .eq("id", job.id)
        .eq("status", "working");
    return;
  }
  const { result, store, next } = checked.ok;
  if (store && !(await store())) {
    await failed("Couldn't save what Claude found. Try again.");
    return;
  }
  await finish({ status: "done", error: null, answer: null, result: result as Json });
  if (!next) return;
  const after = await next();
  // The next step couldn't start (the cap, say): leave the reason where the page shows it.
  if ("error" in after)
    await supabase.from("director_jobs").insert({
      cut_id: cut.id,
      kind: job.kind === "trope" ? "research" : "variants",
      status: "failed",
      input: {},
      error: after.error.slice(0, 300),
    });
}

