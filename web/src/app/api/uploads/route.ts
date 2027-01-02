import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { noRoomFor } from "@/lib/storage-use";
import { createClient } from "@/lib/supabase/server";
import { isHash } from "@/lib/versions";
import {
  MAX_BATCH,
  MAX_FILE_BYTES,
  MAX_UPLOADS_PER_HOUR,
  allowedDescription,
  formatBytes,
  isSeriesWide,
  mimeFromName,
  storagePath,
  UPLOAD_KINDS,
  type Kind,
} from "@/lib/files";

type Item = { name: string; size: number; kind: Kind; episode: number | null; hash: string | null; site: "pixabay" | null };

/**
 * Step 1 of an upload: checks the batch, files it (series, season, episodes), reserves a path
 * for each file and returns a short-lived signed upload token. The browser then sends the
 * bytes straight to private storage; they never pass through this server.
 */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.items)) return fail(400, "Nothing to upload.");

  const rawItems: unknown[] = body.items;
  if (rawItems.length < 1) return fail(400, "Nothing to upload.");
  if (rawItems.length > MAX_BATCH) return fail(400, `Up to ${MAX_BATCH} files at a time.`);

  const items: Item[] = [];
  for (const raw of rawItems) {
    const r = raw as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim() : "";
    const size = typeof r.size === "number" ? r.size : -1;
    const kind = r.kind as Kind;
    const episode = r.episode == null || r.episode === "" ? null : Number(r.episode);
    if (!name || name.length > 255) return fail(400, "A file name is missing or too long.");
    if (kind === "logo") return fail(400, "Watermark logos go in Settings → Watermarks, not the library.");
    if (kind !== "inspo" && !(UPLOAD_KINDS as readonly string[]).includes(kind)) return fail(400, `Choose what ${name} is.`);
    if (!mimeFromName(name))
      return fail(400, `${name} isn't a type Beat Sheet takes. It takes ${allowedDescription(kind)}.`);
    if (!Number.isInteger(size) || size <= 0) return fail(400, `${name} is empty.`);
    if (size > MAX_FILE_BYTES)
      return fail(413, `${name} is ${formatBytes(size)}. The limit is ${formatBytes(MAX_FILE_BYTES)} a file for now.`);
    if (episode !== null && (!Number.isInteger(episode) || episode < 1 || episode > 999))
      return fail(400, `The episode number for ${name} should be between 1 and 999.`);
    if (kind === "episode" && episode === null) return fail(400, `Which episode is ${name}?`);
    items.push({
      name,
      size,
      kind,
      episode,
      hash: isHash(r.hash) ? r.hash : null,
      // Free music brought in through the app's Pixabay links.
      site: kind === "song" && r.site === "pixabay" ? "pixabay" : null,
    });
  }

  const seriesId: string | null = isUuid(body.seriesId) ? body.seriesId : null;
  const season = body.season == null || body.season === "" ? null : Number(body.season);
  const collectionId: string | null = isUuid(body.collectionId) ? body.collectionId : null;
  if (!seriesId) return fail(400, "Choose which series these files belong to.");
  if (season !== null && (!Number.isInteger(season) || season < 1 || season > 99))
    return fail(400, "The season should be between 1 and 99.");
  if (items.some((i) => i.episode !== null) && season === null) return fail(400, "Choose a season for the episodes.");

  const supabase = await createClient();

  // Rate limit: a generous ceiling that stops a runaway loop, not normal work.
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await supabase.from("files").select("id", { count: "exact", head: true }).gte("created_at", since);
  if ((count ?? 0) + items.length > MAX_UPLOADS_PER_HOUR)
    return fail(429, "That's a lot of uploads in one hour. Please wait a little and try again.");

  const room = await noRoomFor(
    supabase,
    items.reduce((sum, i) => sum + i.size, 0),
  );
  if (room) return fail(413, room);

  // The series and collection must be the owner's (row-level rules hide anything else).
  if (seriesId) {
    const { data } = await supabase.from("series").select("id").eq("id", seriesId).is("deleted_at", null).maybeSingle();
    if (!data) return fail(404, "That series wasn't found.");
  }
  if (collectionId) {
    const { data } = await supabase.from("collections").select("id").eq("id", collectionId).maybeSingle();
    if (!data) return fail(404, "That collection wasn't found.");
  }

  // File it: find or create the season and the episodes.
  let seasonId: string | null = null;
  if (seriesId && season !== null) {
    const found = await supabase
      .from("seasons")
      .select("id")
      .eq("series_id", seriesId)
      .eq("number", season)
      .maybeSingle();
    seasonId = found.data?.id ?? null;
    if (!seasonId) {
      const made = await supabase.from("seasons").insert({ series_id: seriesId, number: season }).select("id").single();
      if (made.error) return fail(500, "Couldn't file the season.");
      seasonId = made.data.id;
    }
  }
  const episodeIds = new Map<number, string>();
  if (seasonId) {
    const numbers = [...new Set(items.map((i) => i.episode).filter((n): n is number => n !== null))];
    if (numbers.length) {
      const existing = await supabase
        .from("episodes")
        .select("id, number")
        .eq("season_id", seasonId)
        .in("number", numbers);
      for (const e of existing.data ?? []) episodeIds.set(e.number, e.id);
      const missing = numbers.filter((n) => !episodeIds.has(n));
      if (missing.length) {
        const made = await supabase
          .from("episodes")
          .insert(missing.map((number) => ({ season_id: seasonId!, number })))
          .select("id, number");
        if (made.error) return fail(500, "Couldn't file the episodes.");
        for (const e of made.data) episodeIds.set(e.number, e.id);
      }
    }
  }

  // Reserve a path for each file, then sign an upload for exactly that path.
  const results = [];
  for (const item of items) {
    const id = crypto.randomUUID();
    const path = storagePath(owner.id, id, item.name);
    const contentType = mimeFromName(item.name)!;
    const row = await supabase.from("files").insert({
      id,
      kind: item.kind,
      series_id: seriesId,
      // Songs belong to the whole series, not a season or episode.
      season_id: isSeriesWide(item.kind) ? null : seasonId,
      episode_id: !isSeriesWide(item.kind) && item.episode !== null ? (episodeIds.get(item.episode) ?? null) : null,
      content_hash: item.hash,
      source_site: item.site,
      original_name: item.name,
      storage_path: path,
      mime_type: contentType,
      size_bytes: item.size,
    });
    if (row.error) return fail(500, `Couldn't reserve a place for ${item.name}.`);

    const signed = await supabase.storage.from("vault").createSignedUploadUrl(path);
    if (signed.error || !signed.data) {
      await supabase.from("files").delete().eq("id", id);
      return fail(500, `Couldn't prepare the upload for ${item.name}.`);
    }
    results.push({ id, path, token: signed.data.token, contentType });
  }
  // Uploading into a collection: the files join it straight away (their home is still the episode).
  if (collectionId) {
    const joined = await supabase
      .from("collection_files")
      .insert(results.map((r) => ({ collection_id: collectionId, file_id: r.id })));
    if (joined.error) return fail(500, "Couldn't add the files to the collection. Try again.");
  }

  return NextResponse.json({ items: results });
}
