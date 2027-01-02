import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/api";
import { requireOwnerPage } from "@/lib/auth";
import { loadDirector } from "@/lib/director-data";
import { signedUploadEndpoint } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";
import { CutShell } from "../../shell";
import { AbcView } from "./abc-view";

export const metadata: Metadata = { title: "A, B and C versions · Beat Sheet" };

/** The creative director's page for one cut: pick a style, music and inspiration, then make A, B and C. */
export default async function AbcPage({ params }: PageProps<"/cuts/[id]/abc">) {
  await requireOwnerPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const page = await loadDirector(await createClient(), id);
  if (!page) notFound();
  return (
    <CutShell crumbs={[{ href: `/cuts/${id}`, label: page.cut.title }]} title="A, B and C versions">
      <AbcView
        cutId={id}
        seriesId={page.cut.series_id}
        mode={page.cut.mode}
        songId={page.cut.song_file_id}
        problem={page.problem}
        trope={page.trope}
        playbooks={page.playbooks}
        madeAt={page.set?.madeAt ?? null}
        job={page.job}
        songs={page.songs}
        inspoFiles={page.inspoFiles}
        formats={page.formats}
        researchCeiling={page.researchCeiling}
        tropeCeiling={page.tropeCeiling}
        storageEndpoint={signedUploadEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL!)}
        publishableKey={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
      />
    </CutShell>
  );
}
