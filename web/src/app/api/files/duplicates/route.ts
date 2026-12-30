import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { MAX_BATCH } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";
import { isHash } from "@/lib/versions";

type Probe = { hash: string | null; name: string; size: number };

/**
 * Before uploading: which of these files are already in the library? { items: [{ hash, name, size }] }.
 * Matches the same contents (the SHA-256 the browser worked out) or, for files uploaded before
 * fingerprints were kept, the same name and size.
 */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.items) || body.items.length > MAX_BATCH) return fail(400, "Nothing to check.");
  const items: Probe[] = (body.items as Record<string, unknown>[]).map((r) => ({
    hash: isHash(r?.hash) ? r.hash : null,
    name: typeof r?.name === "string" ? r.name.trim().slice(0, 255) : "",
    size: typeof r?.size === "number" ? r.size : -1,
  }));

  const supabase = await createClient();
  const hashes = [...new Set(items.flatMap((i) => (i.hash ? [i.hash] : [])))];
  const names = [...new Set(items.map((i) => i.name).filter(Boolean))];
  const cols = "id, original_name, size_bytes, content_hash, deleted_at, series_id, season_id, episode_id";
  const [byHash, byName] = await Promise.all([
    hashes.length
      ? supabase.from("files").select(cols).eq("status", "ready").in("content_hash", hashes)
      : Promise.resolve({ data: [] }),
    names.length
      ? supabase.from("files").select(cols).eq("status", "ready").is("content_hash", null).in("original_name", names)
      : Promise.resolve({ data: [] }),
  ]);
  const rows = [...(byHash.data ?? []), ...(byName.data ?? [])];
  const matches = items.flatMap((item, index) => {
    const hit =
      rows.find((r) => item.hash && r.content_hash === item.hash) ??
      rows.find((r) => !r.content_hash && r.original_name === item.name && Number(r.size_bytes) === item.size);
    return hit ? [{ index, id: hit.id, name: hit.original_name, deleted: Boolean(hit.deleted_at), file: hit }] : [];
  });
  return NextResponse.json({
    matches: matches.map(({ file, ...m }) => ({
      ...m,
      seriesId: file.series_id,
      seasonId: file.season_id,
      episodeId: file.episode_id,
    })),
  });
}
