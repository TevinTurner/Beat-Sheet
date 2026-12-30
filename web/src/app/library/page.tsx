import type { Metadata } from "next";
import { requireOwnerPage } from "@/lib/auth";
import { signedUploadEndpoint } from "@/lib/files";
import { loadLibrary } from "@/lib/library-data";
import { Library } from "./library";

export const metadata: Metadata = { title: "Library · Beat Sheet" };

export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  await requireOwnerPage();
  const { data, failed } = await loadLibrary();
  // Home links here with ?series=<id> (a series card), ?episode=<id> (Up next), ?view=all (See all) or ?add=1 (Add files).
  const q = await searchParams;
  const seriesId = typeof q.series === "string" && data.series.some((s) => s.id === q.series) ? q.series : null;
  const episodeId = typeof q.episode === "string" && data.episodes.some((e) => e.id === q.episode) ? q.episode : null;
  const start = episodeId
    ? { type: "episode" as const, id: episodeId }
    : seriesId
      ? { type: "series" as const, id: seriesId }
      : q.view === "all"
        ? { type: "all" as const }
        : null;

  return (
    <Library
      data={data}
      loadError={failed}
      start={start}
      openPicker={q.add === "1"}
      storageEndpoint={signedUploadEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL!)}
      publishableKey={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
    />
  );
}
