import { after, NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { jobViews } from "@/lib/watermark-data";
import { MAX_JOBS, readSettings, type Settings } from "@/lib/watermarks";
import { requestWatermark, workerReady } from "@/lib/worker";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Makes the watermarked copies: { jobs: [{ id, watermarkId, size, opacity, placement }] }, each
 * with the settings shown in its live preview. A job made before is made again, and its old copy
 * is removed.
 */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  if (!workerReady()) return fail(503, "The worker isn't set up yet, so nothing can be watermarked.");
  const body = await request.json().catch(() => null);
  const asked: unknown[] = Array.isArray(body?.jobs) ? body.jobs : [];
  if (!asked.length) return fail(400, "Nothing to make.");
  if (asked.length > MAX_JOBS) return fail(400, `Up to ${MAX_JOBS} files at a time.`);

  const wanted: { id: string; watermarkId: string; settings: Settings }[] = [];
  for (const raw of asked) {
    const r = (raw ?? {}) as Record<string, unknown>;
    if (!isUuid(r.id) || !isUuid(r.watermarkId)) return fail(400, "Nothing to make.");
    const settings = readSettings({ size: r.size, opacity: r.opacity, placement: r.placement });
    if ("error" in settings) return fail(400, settings.error);
    const s = settings.ok;
    if (s.size_pct === undefined || s.opacity_pct === undefined || !s.placement) return fail(400, "Nothing to make.");
    wanted.push({ id: r.id, watermarkId: r.watermarkId, settings: s as Settings });
  }

  const supabase = await createClient();
  const ids = [...new Set(wanted.map((w) => w.id))];
  const { data: jobs } = await supabase.from("watermark_jobs").select("id, status, result_file_id").in("id", ids);
  if ((jobs ?? []).length !== ids.length) return fail(404, "Some of these weren't found. Refresh and try again.");
  if (jobs!.some((j) => j.status === "queued" || j.status === "working"))
    return fail(409, "Some of these are still being made.");
  const marks = [...new Set(wanted.map((w) => w.watermarkId))];
  const { data: found } = await supabase.from("watermarks").select("id, width_px").in("id", marks);
  if ((found ?? []).filter((m) => m.width_px).length !== marks.length)
    return fail(404, "That watermark wasn't found. Choose another.");

  for (const job of jobs!) if (job.result_file_id) await removeCopy(supabase, job.result_file_id);
  for (const w of wanted) {
    const { error } = await supabase
      .from("watermark_jobs")
      .update({
        ...w.settings,
        watermark_id: w.watermarkId,
        status: "queued",
        error: null,
        result_file_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", w.id);
    if (error) return fail(500, "Couldn't start. Try again.");
  }

  after(async () => {
    const sent = await Promise.all(ids.map((id) => requestWatermark(id)));
    const missed = ids.filter((_, i) => !sent[i]);
    if (missed.length)
      await supabase
        .from("watermark_jobs")
        .update({ status: "failed", error: "The worker didn't answer. Try again." })
        .in("id", missed);
  });
  return NextResponse.json({ jobs: await jobViews(supabase, { ids }) });
}

/** Removes a watermarked copy (never an original) and its thumbnail. */
async function removeCopy(supabase: Client, fileId: string) {
  const { data: copy } = await supabase
    .from("files")
    .select("id, storage_path, thumb_path, source_file_id")
    .eq("id", fileId)
    .maybeSingle();
  if (!copy?.source_file_id) return;
  await supabase.storage
    .from("vault")
    .remove(copy.thumb_path ? [copy.storage_path, copy.thumb_path] : [copy.storage_path]);
  await supabase.from("files").delete().eq("id", copy.id);
}
