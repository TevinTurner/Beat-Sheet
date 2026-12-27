import type { Metadata } from "next";
import { requireOwnerPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Library, type LibraryData } from "./library";

export const metadata: Metadata = { title: "Library · Beat Sheet" };

export default async function LibraryPage() {
  await requireOwnerPage();
  const supabase = await createClient();

  const [series, seasons, episodes, folders, files] = await Promise.all([
    supabase.from("series").select("id, title").order("created_at"),
    supabase.from("seasons").select("id, series_id, number").order("number"),
    supabase.from("episodes").select("id, season_id, number, title").order("number"),
    supabase.from("folders").select("id, name").order("name"),
    supabase
      .from("files")
      .select("id, kind, series_id, season_id, episode_id, folder_id, original_name, size_bytes, status, reject_reason, created_at")
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);

  const failed = [series, seasons, episodes, folders, files].some((r) => r.error);
  const data: LibraryData = {
    series: series.data ?? [],
    seasons: seasons.data ?? [],
    episodes: episodes.data ?? [],
    folders: folders.data ?? [],
    files: files.data ?? [],
  };

  return (
    <Library
      data={data}
      loadError={failed}
      storageEndpoint={`${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(".supabase.co", ".storage.supabase.co")}/storage/v1/upload/resumable`}
      publishableKey={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
    />
  );
}
