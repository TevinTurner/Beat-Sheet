import "server-only";
import { LINK_SECONDS, THUMB_SECONDS } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";
import { readLayout, WATERMARK_KINDS, type Layout, type Placement } from "@/lib/watermarks";

type Client = Awaited<ReturnType<typeof createClient>>;

export type WatermarkView = {
  id: string;
  name: string;
  size_pct: number;
  opacity_pct: number;
  placement: Placement;
  is_default: boolean;
  width_px: number;
  height_px: number;
  logo_url: string | null;
};

export type JobView = {
  id: string;
  status: "draft" | "queued" | "working" | "done" | "failed";
  error: string | null;
  watermark_id: string | null;
  size_pct: number;
  opacity_pct: number;
  placement: Placement;
  layout: Layout | null;
  file: { id: string; name: string; kind: string; thumb_url: string | null; url: string | null } | null;
  result: { id: string; name: string; thumb_url: string | null; url: string | null } | null;
};

export type Candidate = {
  id: string;
  name: string;
  kind: string;
  series: string | null;
  /** The series' own default watermark, if it has one. */
  mark?: string | null;
  thumb_url: string | null;
};

/** Signs many private paths at once. A path that fails just gets no link. */
async function sign(supabase: Client, paths: (string | null | undefined)[], seconds: number) {
  const list = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (!list.length) return new Map<string, string>();
  const { data } = await supabase.storage.from("vault").createSignedUrls(list, seconds);
  return new Map((data ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl] as const] : [])));
}

/** The finished watermarks (logo uploaded and checked), default first, with a short-lived link to each logo. */
export async function loadWatermarks(supabase?: Client): Promise<WatermarkView[]> {
  const db = supabase ?? (await createClient());
  const { data } = await db
    .from("watermarks")
    .select("id, name, storage_path, width_px, height_px, size_pct, opacity_pct, placement, is_default, created_at")
    .not("width_px", "is", null)
    .order("is_default", { ascending: false })
    .order("created_at");
  const rows = data ?? [];
  const urls = await sign(
    db,
    rows.map((r) => r.storage_path),
    THUMB_SECONDS,
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    size_pct: r.size_pct,
    opacity_pct: r.opacity_pct,
    placement: r.placement as Placement,
    is_default: r.is_default,
    width_px: r.width_px!,
    height_px: r.height_px!,
    logo_url: r.storage_path ? (urls.get(r.storage_path) ?? null) : null,
  }));
}

const JOB_FIELDS =
  "id, file_id, watermark_id, size_pct, opacity_pct, placement, status, error, result_file_id, layout, created_at";

/** Jobs with their original and result files, and links for the preview (full stills; posters for episodes). */
export async function jobViews(supabase: Client, filter: { ids?: string[]; since?: string }): Promise<JobView[]> {
  let q = supabase.from("watermark_jobs").select(JOB_FIELDS).order("created_at", { ascending: true }).limit(100);
  if (filter.ids) q = q.in("id", filter.ids);
  if (filter.since) q = q.gte("created_at", filter.since);
  const { data: jobs } = await q;
  if (!jobs?.length) return [];
  const fileIds = [
    ...new Set(jobs.flatMap((j) => [j.file_id, j.result_file_id]).filter((x): x is string => Boolean(x))),
  ];
  const { data: files } = await supabase
    .from("files")
    .select("id, original_name, kind, storage_path, thumb_path, status, deleted_at")
    .in("id", fileIds);
  const byId = new Map((files ?? []).map((f) => [f.id, f]));
  const stills = (files ?? []).filter((f) => f.kind === "still" && f.status === "ready").map((f) => f.storage_path);
  const [thumbs, full] = await Promise.all([
    sign(
      supabase,
      (files ?? []).map((f) => f.thumb_path),
      THUMB_SECONDS,
    ),
    sign(supabase, stills, LINK_SECONDS),
  ]);
  const view = (id: string | null) => {
    const f = id ? byId.get(id) : undefined;
    if (!f || f.deleted_at) return null; // in Recently deleted: not shown in the station
    return {
      id: f.id,
      name: f.original_name,
      kind: f.kind,
      thumb_url: f.thumb_path ? (thumbs.get(f.thumb_path) ?? null) : null,
      url: f.kind === "still" ? (full.get(f.storage_path) ?? null) : null,
    };
  };
  // A job whose file was deleted leaves the station with it.
  return jobs
    .filter((j) => !byId.get(j.file_id)?.deleted_at)
    .map((j) => {
      const result = view(j.result_file_id);
      return {
        id: j.id,
        status: j.status as JobView["status"],
        error: j.error,
        watermark_id: j.watermark_id,
        size_pct: j.size_pct,
        opacity_pct: j.opacity_pct,
        placement: j.placement as Placement,
        layout: readLayout(j.layout),
        file: view(j.file_id),
        result: result && { id: result.id, name: result.name, thumb_url: result.thumb_url, url: result.url },
      };
    });
}

/** Everything the watermark station opens with. Jobs from the last day show, so a batch survives a reload. */
export async function loadStation() {
  const supabase = await createClient();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [watermarks, jobs, files, series] = await Promise.all([
    loadWatermarks(supabase),
    jobViews(supabase, { since }),
    supabase
      .from("files")
      .select("id, original_name, kind, series_id, thumb_path, created_at, replaces_id")
      .eq("status", "ready")
      .in("kind", [...WATERMARK_KINDS])
      .is("source_file_id", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("series").select("id, title, default_watermark_id").is("deleted_at", null),
  ]);
  const titles = new Map((series.data ?? []).map((s) => [s.id, s.title]));
  const marks = new Map((series.data ?? []).map((s) => [s.id, s.default_watermark_id]));
  const thumbs = await sign(
    supabase,
    (files.data ?? []).map((f) => f.thumb_path),
    THUMB_SECONDS,
  );
  // Only current versions: a file that a newer version replaced isn't offered.
  const replaced = new Set((files.data ?? []).flatMap((f) => (f.replaces_id ? [f.replaces_id] : [])));
  const candidates: Candidate[] = (files.data ?? [])
    .filter((f) => !replaced.has(f.id))
    .map((f) => ({
      id: f.id,
      name: f.original_name,
      kind: f.kind,
      series: f.series_id ? (titles.get(f.series_id) ?? null) : null,
      mark: f.series_id ? (marks.get(f.series_id) ?? null) : null,
      thumb_url: f.thumb_path ? (thumbs.get(f.thumb_path) ?? null) : null,
    }));
  return { watermarks, jobs, candidates, failed: Boolean(files.error || series.error) };
}
