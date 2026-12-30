import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { LIMITS, cleanText } from "@/lib/files";
import { postedDate } from "@/lib/stages";
import { createClient } from "@/lib/supabase/server";

/**
 * Edits an episode: title and synopsis (empty clears them), `ready` (true or false: Ready to post),
 * and `posted` ({ on: "YYYY-MM-DD", tiktok, instagram }, or null for not posted). Send any of them.
 */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/episodes/[id]">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown episode.");
  const body = await request.json().catch(() => null);

  const update: {
    title?: string | null;
    synopsis?: string | null;
    ready_at?: string | null;
    posted_on?: string | null;
    posted_tiktok?: boolean;
    posted_instagram?: boolean;
  } = {};
  if (body && "title" in body) {
    const title = cleanText(body.title, LIMITS.episodeTitle);
    if (title === undefined) return fail(400, `Keep the title under ${LIMITS.episodeTitle} characters.`);
    update.title = title;
  }
  if (body && "synopsis" in body) {
    const synopsis = cleanText(body.synopsis, LIMITS.synopsis);
    if (synopsis === undefined) return fail(400, `Keep the synopsis under ${LIMITS.synopsis} characters.`);
    update.synopsis = synopsis;
  }
  if (body && "ready" in body) {
    if (typeof body.ready !== "boolean") return fail(400, "Ready to post is either on or off.");
    update.ready_at = body.ready ? new Date().toISOString() : null;
  }
  if (body && "posted" in body) {
    if (body.posted === null) {
      Object.assign(update, { posted_on: null, posted_tiktok: false, posted_instagram: false });
    } else {
      const on = postedDate(body.posted?.on);
      if (!on) return fail(400, "Choose the day it was posted (today or earlier).");
      const tiktok = body.posted.tiktok === true;
      const instagram = body.posted.instagram === true;
      if (!tiktok && !instagram) return fail(400, "Choose where it was posted: TikTok, Instagram or both.");
      Object.assign(update, { posted_on: on, posted_tiktok: tiktok, posted_instagram: instagram });
    }
  }
  if (!Object.keys(update).length) return fail(400, "Nothing to change.");

  const supabase = await createClient();
  const { data, error } = await supabase.from("episodes").update(update).eq("id", id).select("id").maybeSingle();
  if (error || !data) return fail(404, "Unknown episode.");
  return NextResponse.json({ ok: true });
}
