import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/api";
import { requireOwnerPage } from "@/lib/auth";
import { cutReadiness, loadCut, setupChoices } from "@/lib/cut-data";
import {
  ANGLES_MAX_TOKENS,
  creativeCeilingUsd,
  cutProblem,
  jobState,
  PICKS_MAX_TOKENS,
  totalShots,
  type CutFile,
} from "@/lib/cuts";
import { createClient } from "@/lib/supabase/server";
import { loadSeriesFonts } from "@/lib/font-data";
import { CutShell } from "../shell";
import { CutView, type ShotInfo } from "../cut-view";

export const metadata: Metadata = { title: "Cut · Beat Sheet" };

/** How long the player's signed addresses last: longer than a working session on one cut. */
const MEDIA_SECONDS = 4 * 60 * 60;

export default async function CutPage({ params }: PageProps<"/cuts/[id]">) {
  await requireOwnerPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const found = await loadCut(supabase, id);
  if (!found) notFound();
  const { cut } = found;
  const [choices, ready, { data: newest }, { data: made }] = await Promise.all([
    setupChoices(supabase, cut.series_id),
    cutReadiness(supabase, cut),
    supabase
      .from("cut_versions")
      .select("number, made_by, cut")
      .eq("cut_id", id)
      .order("number", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("cut_versions")
      .select("number, made_by, cut")
      .eq("cut_id", id)
      .in("made_by", ["first_cut", "take"])
      .order("number", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!choices) notFound();

  // What each shot in the cut shows, from the shot notes, to list the first cut in words.
  const fileIds = Object.values(ready.videos);
  const { data: noteRows } = fileIds.length
    ? await supabase.from("shot_notes").select("file_id, notes").in("file_id", fileIds).eq("status", "done")
    : { data: [] };
  const episodeOfFile = Object.fromEntries(
    Object.entries(ready.videos).map(([epId, fileId]) => [
      fileId,
      choices.episodes.find((e) => e.id === epId)?.number ?? 0,
    ]),
  );
  const info: Record<string, ShotInfo> = {};
  for (const row of noteRows ?? []) {
    const shots = (row.notes as { shots?: { shot: string; action?: string; characters?: string[] }[] } | null)?.shots;
    for (const sh of shots ?? [])
      info[`${row.file_id}:${sh.shot}`] = { action: sh.action ?? "", characters: sh.characters ?? [] };
  }
  // The preview copies and the song, as short-lived signed addresses for the beat sheet's player.
  const previewPaths = Object.values(ready.previews).flatMap((p) => (p.path ? [p.path] : []));
  const { data: songRow } = cut.song_file_id
    ? await supabase.from("files").select("storage_path").eq("id", cut.song_file_id).maybeSingle()
    : { data: null };
  const paths = [...previewPaths, ...(songRow ? [songRow.storage_path] : [])];
  const { data: signed } = paths.length
    ? await supabase.storage.from("vault").createSignedUrls(paths, MEDIA_SECONDS)
    : { data: [] };
  const urlOf = new Map((signed ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl]] : [])));
  const fonts = (await loadSeriesFonts(supabase, [cut.series_id]))[cut.series_id];
  const media = {
    fonts,
    videos: Object.fromEntries(
      Object.entries(ready.previews).map(([fileId, p]) => [fileId, p.path ? (urlOf.get(p.path) ?? null) : null]),
    ),
    song: songRow && ready.beats.length >= 8 ? (urlOf.get(songRow.storage_path) ?? null) : null,
  };
  const statuses = Object.values(ready.previews).map((p) => p.status);
  const previews = statuses.includes("failed")
    ? "failed"
    : statuses.includes(null)
      ? "none"
      : statuses.includes("working")
        ? "working"
        : "done";

  const first = choices.episodes.find((e) => cut.episode_ids.includes(e.id));
  const shots = totalShots(ready);

  return (
    <CutShell
      crumbs={[
        { href: `/library?series=${choices.series.id}`, label: choices.series.title },
        ...(first && cut.episode_ids.length === 1
          ? [{ href: `/library?episode=${first.id}`, label: `Episode ${first.number}` }]
          : []),
      ]}
      title={cut.title}
    >
      <CutView
        cut={cut}
        version={
          newest ? { number: newest.number, madeBy: newest.made_by, cut: newest.cut as unknown as CutFile } : null
        }
        choices={choices}
        state={jobState(cut)}
        aiProblem={cutProblem(ready, true)}
        plainProblem={cutProblem(ready, false)}
        anglesCeiling={creativeCeilingUsd(ANGLES_MAX_TOKENS, shots)}
        picksCeiling={creativeCeilingUsd(PICKS_MAX_TOKENS, shots)}
        episodeOfFile={episodeOfFile}
        info={info}
        firstCut={made ? { number: made.number, madeBy: made.made_by, cut: made.cut as unknown as CutFile } : null}
        beats={ready.beats}
        downbeats={ready.downbeats}
        media={media}
        previews={previews}
      />
    </CutShell>
  );
}
