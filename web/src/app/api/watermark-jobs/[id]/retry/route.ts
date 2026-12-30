import { after, NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { jobViews } from "@/lib/watermark-data";
import { requestWatermark, workerReady } from "@/lib/worker";

/** Tries a failed job again, or one that has sat in the queue for more than ten minutes. */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/watermark-jobs/[id]/retry">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  if (!workerReady()) return fail(503, "The worker isn't set up yet.");
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown job.");

  const supabase = await createClient();
  const { data: job } = await supabase
    .from("watermark_jobs")
    .select("id, status, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (!job) return fail(404, "Unknown job.");
  const stuck = job.status === "queued" && Date.now() - new Date(job.updated_at).getTime() > 10 * 60 * 1000;
  if (job.status !== "failed" && !stuck) return fail(409, "This one doesn't need another try.");

  await supabase
    .from("watermark_jobs")
    .update({ status: "queued", error: null, updated_at: new Date().toISOString() })
    .eq("id", id);
  after(async () => {
    if (!(await requestWatermark(id)))
      await supabase
        .from("watermark_jobs")
        .update({ status: "failed", error: "The worker didn't answer. Try again." })
        .eq("id", id);
  });
  return NextResponse.json({ jobs: await jobViews(supabase, { ids: [id] }) });
}
