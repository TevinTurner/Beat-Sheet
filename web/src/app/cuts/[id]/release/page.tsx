import type { Metadata } from "next";
import { Anton, Bricolage_Grotesque, Playfair_Display, Space_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/api";
import { requireOwnerPage } from "@/lib/auth";
import { loadRelease } from "@/lib/key-art-data";
import { createClient } from "@/lib/supabase/server";
import { CutShell } from "../../shell";
import { ReleaseView, type Tab } from "./release-view";

export const metadata: Metadata = { title: "Release · Beat Sheet" };

// The four poster directions' typefaces, served from this site. They load when a poster is drawn.
const serif = Playfair_Display({ subsets: ["latin", "latin-ext"], weight: "700", preload: false });
const grotesk = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], weight: "700", preload: false });
const condensed = Anton({ subsets: ["latin", "latin-ext"], weight: "400", preload: false });
const mono = Space_Mono({ subsets: ["latin", "latin-ext"], weight: "400", preload: false });
const FACES = {
  editorial_serif: serif.style.fontFamily,
  indie_grotesk: grotesk.style.fontFamily,
  condensed_cinema: condensed.style.fontFamily,
  festival_mono: mono.style.fontFamily,
};

const TABS: Tab[] = ["posters", "collages", "captions"];

/** Everything a cut needs to go out: key art posters, collages and captions (?tab=). */
export default async function ReleasePage({ params, searchParams }: PageProps<"/cuts/[id]/release">) {
  await requireOwnerPage();
  const [{ id }, q] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const page = await loadRelease(await createClient(), id);
  if (!page) notFound();
  return (
    <CutShell crumbs={[{ href: `/cuts/${id}`, label: page.cut.title }]} title="Release">
      <ReleaseView cutId={id} tab={TABS.find((t) => t === q.tab) ?? "posters"} page={page} faces={FACES} />
    </CutShell>
  );
}
