import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { LIMITS } from "@/lib/files";
import { matchEpisodes, scriptSeason, type Outline } from "@/lib/script-outline";
import { createClient } from "@/lib/supabase/server";

/**
 * Confirms that script episodes are the Library's episodes: "This is Episode 3? Yes."
 * Body: { episodes: [3, 4] }. Each one is matched by number in the script's season; an episode
 * the Library doesn't have yet is added, and an empty title takes the script's. What is confirmed
 * is worked out here from the saved reading, never taken from the request.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/files/[id]/reading/confirm">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");
  const body = await request.json().catch(() => null);
  const wanted: unknown = body?.episodes;
  if (
    !Array.isArray(wanted) ||
    !wanted.length ||
    wanted.length > 999 ||
    !wanted.every((n) => Number.isInteger(n) && n >= 1 && n <= 999)
  )
    return fail(400, "Choose which episodes to confirm.");

  const supabase = await createClient();
  const { data: reading } = await supabase
    .from("script_readings")
    .select("series_id, outline")
    .eq("file_id", id)
    .maybeSingle();
  if (!reading) return fail(404, "This script hasn't been read yet.");
  const outline = reading.outline as unknown as Outline;

  const { data: seasons } = await supabase.from("seasons").select("id, number").eq("series_id", reading.series_id);
  const number = scriptSeason(outline, seasons ?? []);
  let season = (seasons ?? []).find((s) => s.number === number);
  if (!season) {
    const made = await supabase
      .from("seasons")
      .insert({ series_id: reading.series_id, number })
      .select("id, number")
      .single();
    if (made.error) return fail(500, "Couldn't add the season.");
    season = made.data;
  }
  const { data: episodes } = await supabase
    .from("episodes")
    .select("id, season_id, number, title, script_confirmed_hash")
    .eq("season_id", season.id);

  const picks = new Set(wanted as number[]);
  const matches = matchEpisodes(outline, [season], episodes ?? []).filter((m) => picks.has(m.script.number));
  if (!matches.length) return fail(400, "Those episodes aren't in this script.");

  const title = (t: string | null) => (t ? t.slice(0, LIMITS.episodeTitle) : null);
  for (const m of matches) {
    const res = m.episodeId
      ? await supabase
          .from("episodes")
          .update({
            script_confirmed_hash: m.script.hash,
            ...(m.fillTitle ? { title: title(m.fillTitle) } : {}),
          })
          .eq("id", m.episodeId)
      : await supabase.from("episodes").insert({
          season_id: season.id,
          number: m.script.number,
          title: title(m.script.title),
          script_confirmed_hash: m.script.hash,
        });
    if (res.error) return fail(500, `Couldn't confirm Episode ${m.script.number}. Try again.`);
  }
  return NextResponse.json({ ok: true, confirmed: matches.length });
}
