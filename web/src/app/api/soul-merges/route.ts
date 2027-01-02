import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { readBrief, saveMerge } from "@/lib/soul-merges";
import { createClient } from "@/lib/supabase/server";

/** Saves a new Soul Cinema prompt from the Lightbox. */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const read = readBrief(await request.json().catch(() => null));
  if ("error" in read) return fail(400, read.error);
  const saved = await saveMerge(await createClient(), read.ok, null);
  return "ok" in saved ? NextResponse.json({ merge: saved.ok }) : fail(saved.status, saved.error);
}
