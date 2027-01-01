import { redirect } from "next/navigation";
import { Console } from "@/components/beatsheet/Console";
import { isOwnerEmail } from "@/lib/owner";
import { DEFAULT_PROFILE, SeriesProfileSchema, type SeriesProfile } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // The middleware already checked; checked again so this page never renders for anyone else.
  if (!user || !isOwnerEmail(user.email)) redirect("/login");

  const { data } = await supabase
    .from("series_profiles")
    .select("series_title, default_aspect_ratio, default_genre, default_lut, watermark_storage_path")
    .eq("user_id", user.id)
    .maybeSingle();
  const parsed = SeriesProfileSchema.safeParse(data);
  const profile: SeriesProfile = parsed.success ? parsed.data : DEFAULT_PROFILE;

  const meta = user.user_metadata as { full_name?: string; name?: string; avatar_url?: string; picture?: string };
  const avatar = meta.avatar_url ?? meta.picture ?? null;

  return (
    <Console
      owner={{
        id: user.id,
        email: user.email ?? "",
        name: meta.full_name ?? meta.name ?? null,
        avatarUrl: avatar && avatar.startsWith("https://lh3.googleusercontent.com/") ? avatar : null,
      }}
      initialProfile={profile}
    />
  );
}
