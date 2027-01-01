import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { DEFAULT_PROFILE, SeriesProfileSchema } from "@/lib/security";

const COLUMNS = "series_title, default_aspect_ratio, default_genre, default_lut, watermark_storage_path, updated_at";

/** The owner's series profile, or the defaults before the first save. */
export async function GET() {
  const g = await guard("profile:get");
  if (g instanceof NextResponse) return g;
  const { data, error } = await g.supabase
    .from("series_profiles")
    .select(COLUMNS)
    .eq("user_id", g.user.id)
    .maybeSingle();
  if (error) return fail(500, "Couldn't load the series profile.");
  return NextResponse.json({ profile: data ?? DEFAULT_PROFILE });
}

/** Saves the series profile. The watermark path, if any, must be in the owner's own folder. */
export async function PUT(request: NextRequest) {
  const g = await guard("profile:put");
  if (g instanceof NextResponse) return g;
  const body = await request.json().catch(() => null);
  const parsed = SeriesProfileSchema.safeParse(body);
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Check the profile and try again.");
  const profile = parsed.data;
  if (profile.watermark_storage_path && profile.watermark_storage_path !== `${g.user.id}/watermark.png`)
    return fail(400, "That watermark isn't yours.");

  const { data, error } = await g.supabase
    .from("series_profiles")
    .upsert({ ...profile, user_id: g.user.id, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
    .select(COLUMNS)
    .single();
  if (error) return fail(500, "Couldn't save the series profile.");
  return NextResponse.json({ profile: data });
}
