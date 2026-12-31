import { NextResponse, type NextRequest } from "next/server";
import { capFrom, formatUsd, monthSpend, monthStart, type AiUsageRow } from "@/lib/ai-usage";
import { fail, guard, isUuid } from "@/lib/api";
import type { ScriptReading } from "@/lib/fountain";
import type { Outline } from "@/lib/script-outline";
import { shotNotesCeilingUsd, shotNotesProblem, shotState, type Shot, type ShotNotesRow } from "@/lib/shot-notes";
import { createClient } from "@/lib/supabase/server";
import { requestShotNotes, workerReady } from "@/lib/worker";

/**
 * Read with AI on an episode: asks the worker to have Claude look at frames from each shot beside
 * the episode's script and story notes, through the Batch API. Only when the owner presses the
 * button. The worker reserves the cost against the monthly cap before sending anything; the checks
 * here just say so sooner.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/files/[id]/shot-notes">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");

  const supabase = await createClient();
  const [{ data: file }, { data: media }, { data: current }, { data: calls }, { data: settings }] = await Promise.all([
    supabase
      .from("files")
      .select("id, kind, status, series_id, episode_id, source_file_id")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase.from("media_readings").select("status, result").eq("file_id", id).maybeSingle(),
    supabase.from("shot_notes").select("file_id, status, error, notes, updated_at").eq("file_id", id).maybeSingle(),
    supabase.from("ai_usage").select("status, estimate_usd, cost_usd").gte("created_at", monthStart()).limit(5000),
    supabase.from("settings").select("data").maybeSingle(),
  ]);
  if (
    !file ||
    file.kind !== "episode" ||
    file.status !== "ready" ||
    file.source_file_id ||
    !file.episode_id ||
    !file.series_id
  )
    return fail(404, "Unknown episode video.");
  if (shotState(current as ShotNotesRow | null) === "working") return fail(409, "Claude is already reading it.");

  const [{ data: episode }, { data: script }] = await Promise.all([
    supabase.from("episodes").select("number, script_confirmed_hash").eq("id", file.episode_id).maybeSingle(),
    supabase
      .from("files")
      .select("id")
      .eq("series_id", file.series_id)
      .eq("kind", "script")
      .eq("status", "ready")
      .is("season_id", null)
      .is("source_file_id", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!episode) return fail(404, "Unknown episode.");
  const [{ data: reading }, { data: story }] = script
    ? await Promise.all([
        supabase.from("script_readings").select("reading, outline").eq("file_id", script.id).maybeSingle(),
        supabase.from("story_notes").select("status").eq("file_id", script.id).maybeSingle(),
      ])
    : [{ data: null }, { data: null }];

  const shots = media?.status === "done" ? ((media.result as { shots?: Shot[] } | null)?.shots ?? null) : null;
  const problem = shotNotesProblem({
    shots,
    outline: (reading?.outline as unknown as Outline | undefined) ?? null,
    storyNotesDone: story?.status === "done",
    episode,
  });
  if (problem) return fail(409, problem);
  if (!workerReady()) return fail(503, "The worker isn't set up yet, so the AI can't read anything.");

  const ceiling = shotNotesCeilingUsd(reading!.reading as unknown as ScriptReading, episode.number, shots!);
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
