import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { unsafeItems, videoLengths, type PoolShot } from "@/lib/cut-edit";
import { checkCut, jobState, type CutFile, type CutJob } from "@/lib/cuts";
import { loadEndingMarkers } from "@/lib/ending-data";
import { endingProblems } from "@/lib/locked-ending";
import { createClient } from "@/lib/supabase/server";

/**
 * Saves a change made on the beat sheet as a new version (`madeBy` edit, or restore for Back to the
 * first cut). The cut file is checked first: its shape, every shot inside its video, and every shot
 * one the pool marks safe, so a held-back shot can't be saved whatever the browser sends. The pool was
 * made with the cut, so the ending is checked again against its marker as it stands now.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/cuts/[id]/versions">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown cut.");
  const body = (await request.json().catch(() => null)) as { cut?: unknown; madeBy?: unknown } | null;
  const madeBy = body?.madeBy === "restore" ? "restore" : "edit";

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("cuts")
    .select("pool, job, job_status, job_error, job_updated_at, angles")
    .eq("id", id)
    .maybeSingle();
  if (!row) return fail(404, "That cut wasn't found.");
  if (jobState(row as unknown as CutJob) === "working")
    return fail(409, "Beat Sheet is making a new take of this cut. Wait for it to finish.");
  const pool = (row.pool ?? []) as unknown as PoolShot[];
  if (!pool.length) return fail(409, "Make the first cut again to edit it on the beat sheet.");
  const problems = [...checkCut(body?.cut, videoLengths(pool)), ...unsafeItems(body?.cut as never, pool)];
  if (problems.length) return fail(400, problems[0]);
  const { items } = body!.cut as CutFile;
  try {
    const markers = await loadEndingMarkers(
      supabase,
      items.flatMap((it) => (it.type === "shot" ? [it.file] : [])),
    );
    const late = endingProblems(items, markers);
    if (late.length) return fail(409, late[0]);
  } catch {
    return fail(500, "Couldn't check the cut against the ending. Try again.");
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: newest } = await supabase
      .from("cut_versions")
      .select("number")
      .eq("cut_id", id)
      .order("number", { ascending: false })
      .limit(1)
      .maybeSingle();
    const number = (newest?.number ?? 0) + 1;
    const { error } = await supabase
      .from("cut_versions")
      .insert({ cut_id: id, number, made_by: madeBy, cut: body!.cut as never });
    if (!error) {
      await supabase.from("cuts").update({ updated_at: new Date().toISOString() }).eq("id", id);
      return NextResponse.json({ number });
    }
    if (error.code !== "23505") break; // another save took the number: try the next one
  }
  return fail(500, "Couldn't save the change. Try again.");
}
