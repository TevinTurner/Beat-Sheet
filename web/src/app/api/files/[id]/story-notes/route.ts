import { NextResponse, type NextRequest } from "next/server";
import { capFrom, formatUsd, monthSpend, monthStart, type AiUsageRow } from "@/lib/ai-usage";
import { fail, guard, isUuid } from "@/lib/api";
import type { ScriptReading } from "@/lib/fountain";
import { storyNotesCeilingUsd, storyState, type StoryNotesRow } from "@/lib/story-notes";
import { createClient } from "@/lib/supabase/server";
import { requestStoryNotes, workerReady } from "@/lib/worker";

/**
 * Read with AI: asks the worker to have Claude read this season script once and save story notes.
 * Only when the owner presses the button. The worker reserves the cost against the monthly cap
 * before sending anything; the check here just says so sooner.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/files/[id]/story-notes">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");

  const supabase = await createClient();
  const [{ data: file }, { data: reading }, { data: current }, { data: calls }, { data: settings }] = await Promise.all(
    [
      supabase.from("files").select("id, kind, status").eq("id", id).is("deleted_at", null).maybeSingle(),
      supabase.from("script_readings").select("reading").eq("file_id", id).maybeSingle(),
      supabase.from("story_notes").select("file_id, status, error, notes, updated_at").eq("file_id", id).maybeSingle(),
      supabase.from("ai_usage").select("status, estimate_usd, cost_usd").gte("created_at", monthStart()).limit(5000),
      supabase.from("settings").select("data").maybeSingle(),
    ],
  );
  if (!file || file.kind !== "script" || file.status !== "ready") return fail(404, "Unknown script.");
  const script = reading?.reading as unknown as ScriptReading | undefined;
  if (!script?.episodes?.some((e) => e.number > 0))
    return fail(409, "The script has no episodes yet. Check its episode breaks, then read it again.");
  if (storyState(current as StoryNotesRow | null) === "working") return fail(409, "Claude is already reading it.");
  if (!workerReady()) return fail(503, "The worker isn't set up yet, so the AI can't read anything.");

  const ceiling = storyNotesCeilingUsd(script);
  const cap = capFrom(settings?.data);
  const spent = monthSpend((calls ?? []) as AiUsageRow[]);
  if (spent + ceiling > cap)
    return fail(
      409,
      `This could cost up to ${formatUsd(ceiling)}, and ${formatUsd(cap - spent)} is left of this month's ${formatUsd(cap)} cap. Raise the cap in Settings → Usage, or wait until the 1st.`,
    );

  if (!(await requestStoryNotes(id))) return fail(502, "Couldn't reach the worker. Try again in a minute.");
  return NextResponse.json({ ok: true });
}
