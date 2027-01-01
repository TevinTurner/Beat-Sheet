import { NextResponse, type NextRequest } from "next/server";
import { capFrom, formatUsd, monthSpend, monthStart, type AiUsageRow } from "@/lib/ai-usage";
import { fail, guard, isUuid } from "@/lib/api";
import { shotNotesCeilingUsd, shotNotesProblem, shotState, type Shot, type ShotNotesRow } from "@/lib/shot-notes";
import { createClient } from "@/lib/supabase/server";
import { requestShotNotes, workerReady } from "@/lib/worker";

/**
 * Read again on an episode: asks the worker to have Claude look at frames from each shot beside
 * the episode's transcript, through the Batch API. The first reading starts on its own once the
 * shots and dialogue are ready; this is for reading it again. The worker reserves the cost against
 * the monthly cap before sending anything; the checks here just say so sooner.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/files/[id]/shot-notes">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");

  const supabase = await createClient();
  const [{ data: file }, { data: media }, { data: heard }, { data: current }, { data: calls }, { data: settings }] =
    await Promise.all([
      supabase
        .from("files")
        .select("id, kind, status, episode_id, source_file_id")
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle(),
      supabase.from("media_readings").select("status, result").eq("file_id", id).maybeSingle(),
      supabase.from("transcripts").select("status, result").eq("file_id", id).maybeSingle(),
      supabase.from("shot_notes").select("file_id, status, error, notes, updated_at").eq("file_id", id).maybeSingle(),
      supabase.from("ai_usage").select("status, estimate_usd, cost_usd").gte("created_at", monthStart()).limit(5000),
      supabase.from("settings").select("data").maybeSingle(),
    ]);
  if (!file || file.kind !== "episode" || file.status !== "ready" || file.source_file_id || !file.episode_id)
    return fail(404, "Unknown episode video.");
  if (shotState(current as ShotNotesRow | null) === "working") return fail(409, "Claude is already reading it.");

  const shots = media?.status === "done" ? ((media.result as { shots?: Shot[] } | null)?.shots ?? null) : null;
  const lines = heard?.status === "done" ? ((heard.result as { lines?: unknown[] } | null)?.lines?.length ?? 0) : 0;
  const problem = shotNotesProblem({ shots, heard: heard?.status === "done" });
  if (problem) return fail(409, problem);
  if (!workerReady()) return fail(503, "The worker isn't set up yet, so the AI can't read anything.");

  const ceiling = shotNotesCeilingUsd(shots!, lines);
  const cap = capFrom(settings?.data);
  const spent = monthSpend((calls ?? []) as AiUsageRow[]);
  if (spent + ceiling > cap)
    return fail(
      409,
      `This could cost up to ${formatUsd(ceiling)}, and ${formatUsd(cap - spent)} is left of this month's ${formatUsd(cap)} cap. Raise the cap in Settings → Usage, or wait until the 1st.`,
    );

  if (!(await requestShotNotes(id))) return fail(502, "Couldn't reach the worker. Try again in a minute.");
  return NextResponse.json({ ok: true });
}
