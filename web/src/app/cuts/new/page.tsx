import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/api";
import { requireOwnerPage } from "@/lib/auth";
import { seriesOfEpisode, setupChoices } from "@/lib/cut-data";
import { createClient } from "@/lib/supabase/server";
import { CutShell } from "../shell";
import { SetupForm } from "../setup-form";

export const metadata: Metadata = { title: "Set up a cut · Beat Sheet" };

/** Set up a cut. An episode page links here with ?episode=<id>, which is chosen to start with. */
export default async function NewCutPage({ searchParams }: PageProps<"/cuts/new">) {
  await requireOwnerPage();
  const q = await searchParams;
  const episodeId = typeof q.episode === "string" && isUuid(q.episode) ? q.episode : null;
  if (!episodeId) notFound();
  const supabase = await createClient();
  const seriesId = await seriesOfEpisode(supabase, episodeId);
  const choices = seriesId ? await setupChoices(supabase, seriesId) : null;
  const episode = choices?.episodes.find((e) => e.id === episodeId);
  if (!choices || !episode) notFound();

  return (
    <CutShell
      crumbs={[
        { href: `/library?series=${choices.series.id}`, label: choices.series.title },
        { href: `/library?episode=${episode.id}`, label: `Episode ${episode.number}` },
      ]}
      title="Set up a cut"
    >
      <SetupForm choices={choices} start={{ episodeIds: [episode.id] }} />
    </CutShell>
  );
}
