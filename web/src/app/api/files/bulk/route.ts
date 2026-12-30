import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { readBulk, withCopies, type Destination } from "@/lib/bulk";
import { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;
type Placement = { series_id: string; season_id: string | null; episode_id: string | null };

/**
 * Acts on many files at once: { action: "move", ids, to }, { action: "collect" | "uncollect", ids,
 * collectionId }, { action: "delete" | "restore" | "purge", ids }. Watermarked copies follow their
 * originals when moving and deleting; collections take exactly the files chosen. Delete only marks files (Recently deleted keeps them
 * 30 days); purge removes files already in Recently deleted for good. Answers with the ids changed.
 */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const read = readBulk(await request.json().catch(() => null));
  if ("error" in read) return fail(400, read.error);
  const bulk = read.ok;

  const supabase = await createClient();
  const { data: chosen } = await supabase.from("files").select("id, kind, deleted_at").in("id", bulk.ids);
  if ((chosen ?? []).length !== bulk.ids.length)
    return fail(404, "Some of these files weren't found. Refresh and try again.");
  const { data: copies } = await supabase.from("files").select("id, source_file_id").in("source_file_id", bulk.ids);
  const ids = withCopies(bulk.ids, copies ?? []);

  switch (bulk.action) {
    case "delete": {
      const { data, error } = await supabase
        .from("files")
        .update({ deleted_at: new Date().toISOString() })
        .in("id", ids)
        .is("deleted_at", null)
        .select("id");
      if (error) return fail(500, "Couldn't delete them. Try again.");
      return NextResponse.json({ ids: (data ?? []).map((r) => r.id) });
    }
    case "restore": {
      const { data, error } = await supabase
        .from("files")
        .update({ deleted_at: null })
        .in("id", ids)
        .not("deleted_at", "is", null)
        .select("id");
      if (error) return fail(500, "Couldn't restore them. Try again.");
      return NextResponse.json({ ids: (data ?? []).map((r) => r.id) });
    }
    case "purge": {
      if (chosen!.some((f) => !f.deleted_at))
        return fail(400, "Only files in Recently deleted can be deleted for good.");
      const removed = await removeForGood(supabase, ids);
      if (removed === null) return fail(500, "Couldn't delete the stored files. Try again.");
      return NextResponse.json({ ids: removed });
    }
    case "collect":
    case "uncollect": {
      const { data: collection } = await supabase
        .from("collections")
        .select("id")
        .eq("id", bulk.collectionId)
        .maybeSingle();
      if (!collection) return fail(404, "That collection wasn't found. Refresh and try again.");
      if (bulk.action === "uncollect") {
        const { error } = await supabase
          .from("collection_files")
          .delete()
          .eq("collection_id", collection.id)
          .in("file_id", bulk.ids);
        if (error) return fail(500, "Couldn't take them out of the collection. Try again.");
        return NextResponse.json({ ids: bulk.ids });
      }
      if (chosen!.some((f) => f.deleted_at)) return fail(400, "Restore these files before adding them.");
      const { error } = await supabase.from("collection_files").upsert(
        bulk.ids.map((file_id) => ({ collection_id: collection.id, file_id })),
        { onConflict: "collection_id,file_id", ignoreDuplicates: true },
      );
      if (error) return fail(500, "Couldn't add them to the collection. Try again.");
      return NextResponse.json({ ids: bulk.ids });
    }
    case "move": {
      if (chosen!.some((f) => f.deleted_at)) return fail(400, "Restore these files before moving them.");
      const place = await placementFor(supabase, bulk.to);
      if ("error" in place) return fail(place.status, place.error);
      // Earlier versions move with the current one, so deleting the new version brings the old one back
      // in the same place.
      let back = ids;
      for (let i = 0; i < 20 && back.length; i++) {
        const { data: rows } = await supabase.from("files").select("replaces_id").in("id", back);
        back = (rows ?? []).flatMap((r) => (r.replaces_id && !ids.includes(r.replaces_id) ? [r.replaces_id] : []));
        ids.push(...back);
      }
      // A series has one script, so a script always files to the whole series, wherever it's moved.
      const { data: kinds } = await supabase.from("files").select("id, kind").in("id", ids);
      const scripts = new Set((kinds ?? []).filter((f) => f.kind === "script").map((f) => f.id));
      const rest = ids.filter((id) => !scripts.has(id));
      const moved: string[] = [];
      if (rest.length) {
        const { data, error } = await supabase.from("files").update(place.ok).in("id", rest).select("id");
        if (error) return fail(500, "Couldn't move them. Try again.");
        moved.push(...(data ?? []).map((r) => r.id));
      }
      if (scripts.size) {
        const { data, error } = await supabase
          .from("files")
          .update({ series_id: place.ok.series_id, season_id: null, episode_id: null })
          .in("id", [...scripts])
          .select("id");
        if (error) return fail(500, "Couldn't move them. Try again.");
        moved.push(...(data ?? []).map((r) => r.id));
      }
      return NextResponse.json({ ids: moved });
    }
  }
}

/** Where a destination files things: a series, a season or an episode (making new ones). */
async function placementFor(
  supabase: Client,
  to: Destination,
): Promise<{ ok: Placement } | { error: string; status: number }> {
  const missing = (what: string) => ({ error: `That ${what} wasn't found. Refresh and try again.`, status: 404 });
  switch (to.type) {
    case "series": {
      const { data } = await supabase.from("series").select("id").eq("id", to.seriesId).maybeSingle();
      if (!data) return missing("series");
      return { ok: { series_id: data.id, season_id: null, episode_id: null } };
    }
    case "season": {
      const { data } = await supabase.from("seasons").select("id, series_id").eq("id", to.seasonId).maybeSingle();
      if (!data) return missing("season");
      return { ok: { series_id: data.series_id, season_id: data.id, episode_id: null } };
    }
    case "episode": {
      const { data: ep } = await supabase.from("episodes").select("id, season_id").eq("id", to.episodeId).maybeSingle();
      if (!ep) return missing("episode");
      const { data: season } = await supabase
        .from("seasons")
        .select("id, series_id")
        .eq("id", ep.season_id)
        .maybeSingle();
      if (!season) return missing("season");
      return { ok: { series_id: season.series_id, season_id: season.id, episode_id: ep.id } };
    }
    case "newSeason": {
      const { data: series } = await supabase.from("series").select("id").eq("id", to.seriesId).maybeSingle();
      if (!series) return missing("series");
      const found = await supabase
        .from("seasons")
        .select("id")
        .eq("series_id", series.id)
        .eq("number", to.number)
        .maybeSingle();
      let seasonId = found.data?.id;
      if (!seasonId) {
        const made = await supabase
          .from("seasons")
          .insert({ series_id: series.id, number: to.number })
          .select("id")
          .single();
        if (made.error || !made.data) return { error: "Couldn't make the season. Try again.", status: 500 };
        seasonId = made.data.id;
      }
      return { ok: { series_id: series.id, season_id: seasonId, episode_id: null } };
    }
    case "newEpisode": {
      const { data: season } = await supabase
        .from("seasons")
        .select("id, series_id")
        .eq("id", to.seasonId)
        .maybeSingle();
      if (!season) return missing("season");
      const found = await supabase
        .from("episodes")
        .select("id")
        .eq("season_id", season.id)
        .eq("number", to.number)
        .maybeSingle();
      let episodeId = found.data?.id;
      if (!episodeId) {
        const made = await supabase
          .from("episodes")
          .insert({ season_id: season.id, number: to.number })
          .select("id")
          .single();
        if (made.error || !made.data) return { error: "Couldn't make the episode. Try again.", status: 500 };
        episodeId = made.data.id;
      }
      return { ok: { series_id: season.series_id, season_id: season.id, episode_id: episodeId } };
    }
  }
}

/** Removes files' stored copies and thumbnails, then their rows. Returns the ids removed, or null. */
async function removeForGood(supabase: Client, ids: string[]): Promise<string[] | null> {
  const { data: rows } = await supabase.from("files").select("id, storage_path, thumb_path").in("id", ids);
  const paths = (rows ?? []).flatMap((r) => (r.thumb_path ? [r.storage_path, r.thumb_path] : [r.storage_path]));
  if (paths.length) {
    const removed = await supabase.storage.from("vault").remove(paths);
    if (removed.error) return null;
  }
  // Their watermark jobs go with them (on delete cascade); copies of them stay, unlinked.
  const { error } = await supabase.from("files").delete().in("id", ids);
  return error ? null : (rows ?? []).map((r) => r.id);
}
