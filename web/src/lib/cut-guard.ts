import "server-only";
import { capFrom, formatUsd, monthSpend, monthStart, type AiUsageRow } from "@/lib/ai-usage";
import { cutReadiness, loadCut, type CutRow } from "@/lib/cut-data";
import { creativeCeilingUsd, cutProblem, jobState, totalShots } from "@/lib/cuts";
import { createClient } from "@/lib/supabase/server";
import { workerReady } from "@/lib/worker";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Why this month's cap has no room for a call that could cost `ceiling`, or null. */
export async function capProblem(
  supabase: Supabase,
  ceiling: number,
  advice = "Raise the cap in Settings → Usage, or wait until the 1st.",
): Promise<string | null> {
  const [{ data: calls }, { data: settings }] = await Promise.all([
    supabase.from("ai_usage").select("status, estimate_usd, cost_usd").gte("created_at", monthStart()).limit(5000),
    supabase.from("settings").select("data").maybeSingle(),
  ]);
  const cap = capFrom(settings?.data);
  const spent = monthSpend((calls ?? []) as AiUsageRow[]);
  if (spent + ceiling <= cap) return null;
  return `This could cost up to ${formatUsd(ceiling)}, and ${formatUsd(cap - spent)} is left of this month's ${formatUsd(cap)} cap. ${advice}`;
}

/**
 * The checks before the worker starts on a cut: the cut exists, nothing is running on it, it has
 * what it needs, the worker is set up, and (for an AI step) this month's cap has room for the most
 * the call can cost. The worker reserves the real cost itself; this just says so sooner.
 */
export async function checkCutJob(
  supabase: Supabase,
  id: string,
  ai: { maxTokens: number } | null,
): Promise<{ cut: CutRow } | { status: number; error: string }> {
  const found = await loadCut(supabase, id);
  if (!found) return { status: 404, error: "That cut wasn't found." };
  const { cut } = found;
  if (jobState(cut) === "working") return { status: 409, error: "Beat Sheet is already working on this cut." };
  const ready = await cutReadiness(supabase, cut);
  const problem = cutProblem(ready, Boolean(ai));
  if (problem) return { status: 409, error: problem };
  if (!workerReady()) return { status: 503, error: "The worker isn't set up yet." };
  if (ai) {
    const over = await capProblem(
      supabase,
      creativeCeilingUsd(ai.maxTokens, totalShots(ready)),
      "Raise the cap in Settings → Usage, cut without AI help, or wait until the 1st.",
    );
    if (over) return { status: 409, error: over };
  }
  return { cut };
}
