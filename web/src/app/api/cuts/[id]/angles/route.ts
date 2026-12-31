import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { checkCutJob } from "@/lib/cut-guard";
import { ANGLES_MAX_TOKENS } from "@/lib/cuts";
import { createClient } from "@/lib/supabase/server";
import { requestAngles } from "@/lib/worker";

/** Suggest angles: asks the worker to have Claude suggest two or three directions for this cut. */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/cuts/[id]/angles">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown cut.");
  const supabase = await createClient();
  const checked = await checkCutJob(supabase, id, { maxTokens: ANGLES_MAX_TOKENS });
  if ("error" in checked) return fail(checked.status, checked.error);

  const now = new Date().toISOString();
  await supabase
    .from("cuts")
    .update({ job: "angles", job_status: "working", job_error: null, job_updated_at: now })
    .eq("id", id);
  if (!(await requestAngles(id))) {
    await supabase
      .from("cuts")
      .update({ job_status: "failed", job_error: "Couldn't reach the worker. Try again in a minute." })
      .eq("id", id);
    return fail(502, "Couldn't reach the worker. Try again in a minute.");
  }
  return NextResponse.json({ ok: true });
}
