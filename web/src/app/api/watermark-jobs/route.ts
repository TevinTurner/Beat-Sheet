import { after, NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { jobViews } from "@/lib/watermark-data";
import { MAX_JOBS, MAX_JOBS_PER_HOUR, OPACITY, readSettings, SIZE, WATERMARK_KINDS } from "@/lib/watermarks";
import { requestFaces, workerReady } from "@/lib/worker";

const FACES_MISSED = "Couldn't look for faces in this one yet. Try again.";

/**
 * Adds files to the station: { fileIds, watermarkId, size, opacity, placement }, one draft job per
 * file. The worker finds each file's faces straight away so the logo can be placed live; nothing is
 * made until /make.
 */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  if (!workerReady()) return fail(503, "The worker isn't set up yet, so nothing can be watermarked.");
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Choose files to watermark.");

  const ids: unknown[] = Array.isArray(body.fileIds) ? body.fileIds : [];
  const fileIds = [...new Set(ids.filter(isUuid))];
  if (!fileIds.length || fileIds.length !== ids.length) return fail(400, "Choose files to watermark.");
  if (fileIds.length > MAX_JOBS) return fail(400, `Up to ${MAX_JOBS} files at a time.`);
  if (!isUuid(body.watermarkId)) return fail(400, "Choose a watermark.");
  const settings = readSettings({
    size: body.size ?? SIZE.initial,
    opacity: body.opacity ?? OPACITY.initial,
    placement: body.placement ?? "action",
  });
  if ("error" in settings) return fail(400, settings.error);

  const supabase = await createClient();
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("watermark_jobs")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since);
  if ((count ?? 0) + fileIds.length > MAX_JOBS_PER_HOUR)
    return fail(429, "That's a lot of watermarking in one hour. Please wait a little and try again.");

  const { data: mark } = await supabase
    .from("watermarks")
    .select("id, width_px")
    .eq("id", body.watermarkId)
    .maybeSingle();
  if (!mark || !mark.width_px) return fail(404, "That watermark wasn't found. Choose another.");
  const { data: files } = await supabase
    .from("files")
    .select("id, kind, status, source_file_id, deleted_at")
    .in("id", fileIds);
  const usable = (files ?? []).filter(
    (f) => f.status === "ready" && WATERMARK_KINDS.includes(f.kind) && !f.source_file_id && !f.deleted_at,
  );
  if (usable.length !== fileIds.length)
    return fail(400, "Only ready stills and episodes from the library can be watermarked.");

  const rows = fileIds.map((file_id) => ({
    file_id,
    watermark_id: mark.id,
    status: "draft",
    ...(settings.ok as Required<typeof settings.ok>),
  }));
  const made = await supabase.from("watermark_jobs").insert(rows).select("id");
  if (made.error || !made.data) return fail(500, "Couldn't add them. Try again.");
  const jobIds = made.data.map((j) => j.id);

  after(async () => {
    const sent = await Promise.all(jobIds.map((id) => requestFaces(id)));
    const missed = jobIds.filter((_, i) => !sent[i]);
    if (missed.length) await supabase.from("watermark_jobs").update({ error: FACES_MISSED }).in("id", missed);
  });
  return NextResponse.json({ jobs: await jobViews(supabase, { ids: jobIds }) });
}

/** The latest state of some jobs (?ids=a,b,c), for the station's progress. */
export async function GET(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const ids = (request.nextUrl.searchParams.get("ids") ?? "").split(",").filter(isUuid).slice(0, 100);
  if (!ids.length) return NextResponse.json({ jobs: [] });
  const supabase = await createClient();
  return NextResponse.json({ jobs: await jobViews(supabase, { ids }) }, { headers: { "cache-control": "no-store" } });
}
