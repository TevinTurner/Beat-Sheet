import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { loadCut } from "@/lib/cut-data";
import { collect, readVariantsInput, startCaptions, startFrames, startResearch, startTrope, startVariants, type Outcome } from "@/lib/director-run";
import { createClient } from "@/lib/supabase/server";
import { TropeCategorySchema } from "@/schemas/beatSheetExtensions";

/**
 * The creative director on one cut. `action` is the step to take:
 *   trope      has Claude name the trope, then researches it if it's new
 *   research   researches `trope` (free if it has been; `refresh` looks again)
 *   variants   makes the A, B and C cuts
 *   frames     looks at new frames for posters and collages
 *   captions   writes the caption packs for `trope`, which has to be researched
 *   collect    checks an answer that has come back; the page calls this while it waits
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/cuts/[id]/director">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown cut.");
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const supabase = await createClient();
  const found = await loadCut(supabase, id);
  if (!found) return fail(404, "That cut wasn't found.");
  const { cut } = found;

  let done: Outcome;
  if (body.action === "collect") {
    await collect(supabase, cut);
    done = { ok: true };
  } else if (body.action === "trope") done = await startTrope(supabase, cut);
  else if (body.action === "research") {
    const trope = TropeCategorySchema.safeParse(body.trope);
    if (!trope.success) return fail(400, "Choose a trope.");
    done = await startResearch(supabase, id, trope.data, body.refresh === true);
  } else if (body.action === "frames") done = await startFrames(supabase, cut);
  else if (body.action === "captions") {
    const trope = TropeCategorySchema.safeParse(body.trope);
    if (!trope.success) return fail(400, "Choose a trope.");
    done = await startCaptions(supabase, cut, trope.data);
  } else if (body.action === "variants") {
    const input = await readVariantsInput(supabase, cut, body);
    if ("error" in input) return fail(400, input.error);
    done = await startVariants(supabase, cut, input.ok);
  } else return fail(400, "Unknown step.");
  return "error" in done ? fail(done.status, done.error) : NextResponse.json(done);
}
