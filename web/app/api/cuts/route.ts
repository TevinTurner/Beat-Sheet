import { NextResponse } from "next/server";
import { MONTHLY_CAP_USD } from "@/lib/ai-cost";
import { fail, guard } from "@/lib/api";
import { SavedCutRowSchema, type PastCutsResponse } from "@/lib/past-cuts";

export const runtime = "nodejs";

/** The owner's saved cuts, newest first, with what each cost and this month's AI spending. */
export async function GET() {
  const g = await guard("cuts", 30);
  if (g instanceof NextResponse) return g;
  const { supabase } = g;

  const { data: rows, error } = await supabase
    .from("projects")
    .select(
      "id, title, aspect_ratio, cut_format, genre_trope, director_note, edl_json, poster_plan_json, seo_copy_json, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(40);
  if (error) return fail(500, "Couldn't load your past cuts. Try again.");

  const cuts = (rows ?? []).flatMap((r) => {
    const parsed = SavedCutRowSchema.safeParse(r);
    return parsed.success ? [parsed.data] : [];
  });

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const since = cuts.at(-1)?.created_at ?? monthStart.toISOString();
  const { data: usage } = await supabase
    .from("ai_usage")
    .select("project_id, cost_usd, created_at")
    .gte("created_at", since < monthStart.toISOString() ? since : monthStart.toISOString());
  const costs = new Map<string, number>();
  let monthUsd = 0;
  for (const u of usage ?? []) {
    const cost = Number(u.cost_usd);
    if (u.project_id) costs.set(u.project_id, (costs.get(u.project_id) ?? 0) + cost);
    if (u.created_at >= monthStart.toISOString()) monthUsd += cost;
  }

  const body: PastCutsResponse = {
    cuts: cuts.map((c) => ({ ...c, costUsd: costs.get(c.id) ?? 0 })),
    monthUsd,
    capUsd: MONTHLY_CAP_USD,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
