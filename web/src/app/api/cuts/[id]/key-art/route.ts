import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { loadCut } from "@/lib/cut-data";
import { keepOut, makeRound, pickOne, setWords, type Done } from "@/lib/key-art-data";
import { createClient } from "@/lib/supabase/server";

/**
 * Posters and collages for one cut. Nothing here costs anything. `action`:
 *   posters, collages   makes the next four, never repeating a frame (posters) or a layout
 *   pick                chooses one: `round`, and `item` (null to unpick)
 *   words               the title and episode line on the posters
 *   keep                keeps a `frame` out, or lets it back in: `out`
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/cuts/[id]/key-art">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown cut.");
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const supabase = await createClient();
  const found = await loadCut(supabase, id);
  if (!found) return fail(404, "That cut wasn't found.");

  let done: Done;
  if (body.action === "posters" || body.action === "collages") done = await makeRound(supabase, found.cut, body.action);
  else if (body.action === "pick") {
    if (!isUuid(body.round) || (body.item !== null && typeof body.item !== "string")) return fail(400, "Choose one.");
    done = await pickOne(supabase, id, body.round, body.item);
  } else if (body.action === "words") done = await setWords(supabase, id, body.title, body.tag);
  else if (body.action === "keep") {
    if (!isUuid(body.frame) || typeof body.out !== "boolean") return fail(400, "Choose a frame.");
    done = await keepOut(supabase, body.frame, body.out);
  } else return fail(400, "Unknown step.");
  return "error" in done ? fail(done.status, done.error) : NextResponse.json(done);
}
