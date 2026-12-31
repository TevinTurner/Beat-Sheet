import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/api";
import { requireOwnerPage } from "@/lib/auth";
import { loadCut, setupChoices } from "@/lib/cut-data";
import { createClient } from "@/lib/supabase/server";
import { CutShell } from "../shell";
import { CutView } from "../cut-view";

export const metadata: Metadata = { title: "Cut · Beat Sheet" };

export default async function CutPage({ params }: PageProps<"/cuts/[id]">) {
  await requireOwnerPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const found = await loadCut(supabase, id);
  if (!found) notFound();
  const choices = await setupChoices(supabase, found.cut.series_id);
  if (!choices) notFound();
  const first = choices.episodes.find((e) => found.cut.episode_ids.includes(e.id));

  return (
    <CutShell
      crumbs={[
        { href: `/library?series=${choices.series.id}`, label: choices.series.title },
        ...(first && found.cut.episode_ids.length === 1
          ? [{ href: `/library?episode=${first.id}`, label: `Episode ${first.number}` }]
          : []),
      ]}
      title={found.cut.title}
    >
      <CutView cut={found.cut} version={found.version} choices={choices} />
    </CutShell>
  );
}
