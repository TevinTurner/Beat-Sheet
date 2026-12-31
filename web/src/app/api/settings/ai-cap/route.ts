import { NextResponse, type NextRequest } from "next/server";
import { CAP_MAX_USD, CAP_MIN_USD, parseCap } from "@/lib/ai-usage";
import { fail, guard } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

/** Sets this month's AI cap: `{ capUsd }`, whole dollars. Other saved settings are kept. */
export async function PATCH(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const body = await request.json().catch(() => null);
  const cap = parseCap(body?.capUsd);
  if (cap === null) return fail(400, `Choose a whole number of dollars from ${CAP_MIN_USD} to ${CAP_MAX_USD}.`);

  const supabase = await createClient();
  const { data: current, error: readError } = await supabase.from("settings").select("data").maybeSingle();
  if (readError) return fail(500, "Couldn't read your settings. Please try again.");
  const data = current?.data && typeof current.data === "object" && !Array.isArray(current.data) ? current.data : {};
  const { error } = await supabase.from("settings").upsert({
    owner_id: owner.id,
    data: { ...data, ai_cap_usd: cap },
    updated_at: new Date().toISOString(),
  });
  if (error) return fail(500, "Couldn't save the cap. Please try again.");
  return NextResponse.json({ capUsd: cap });
}
