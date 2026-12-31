import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { checkCutJob } from "@/lib/cut-guard";
import { PICKS_MAX_TOKENS } from "@/lib/cuts";
import { createClient } from "@/lib/supabase/server";
import { requestFirstCut } from "@/lib/worker";

const MAX_ANGLE = 300;

/**
 * Make the first cut. `{ angle: "…" }` has Claude choose the shots for that angle (a suggested one
 * or the owner's own words); `{ ai: false }` cuts without AI help. `take: true` makes another take
 * of the current cut, different from it, with the cut's angle (Claude) or without AI help. Either way the worker fits the
 * shots to the beats, checks every one against the spoiler rules, and saves a new version.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/cuts/[id]/first-cut">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown cut.");
  const body = (await request.json().catch(() => null)) as { angle?: unknown; ai?: unknown; take?: unknown } | null;
  const ai = body?.ai !== false;
  const take = body?.take === true;
  let angle = typeof body?.angle === "string" ? body.angle.replace(/\s+/g, " ").trim() : "";
  const supabase = await createClient();
  if (take && ai && !angle) {
    const { data: row } = await supabase.from("cuts").select("angle").eq("id", id).maybeSingle();
    angle = row?.angle ?? "";
  }
  if (ai && (!angle || angle.length > MAX_ANGLE))
    return fail(400, `Choose an angle, or write your own (up to ${MAX_ANGLE} characters).`);

  const checked = await checkCutJob(supabase, id, ai ? { maxTokens: PICKS_MAX_TOKENS } : null);
  if ("error" in checked) return fail(checked.status, checked.error);

  await supabase
    .from("cuts")
    .update({
      angle: ai ? angle : null,
      job: take ? "take" : "first_cut",
      job_status: "working",
      job_error: null,
      job_updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (!(await requestFirstCut(id, ai, take))) {
    await supabase
      .from("cuts")
      .update({ job_status: "failed", job_error: "Couldn't reach the worker. Try again in a minute." })
      .eq("id", id);
    return fail(502, "Couldn't reach the worker. Try again in a minute.");
  }
  return NextResponse.json({ ok: true });
}
