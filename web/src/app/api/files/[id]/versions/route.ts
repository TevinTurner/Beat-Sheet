import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { formatBytes, guessKind, KIND_LABEL, MAX_FILE_BYTES, mimeFromName, storagePath, type Kind } from "@/lib/files";
import { noRoomFor } from "@/lib/storage-use";
import { createClient } from "@/lib/supabase/server";
import { isHash } from "@/lib/versions";

/**
 * Step 1 of uploading a new version of a file: { name, size, hash }. The new file takes the old
 * one's place (series, season, episode); the old one is kept as an earlier version once the new
 * one is ready. Then the browser sends the bytes and calls /api/uploads/<id>/complete as usual.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/files/[id]/versions">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const size = typeof body?.size === "number" ? body.size : -1;
  if (!name || name.length > 255) return fail(400, "A file name is missing or too long.");
  if (!Number.isInteger(size) || size <= 0) return fail(400, `${name} is empty.`);
  if (size > MAX_FILE_BYTES)
    return fail(413, `${name} is ${formatBytes(size)}. The limit is ${formatBytes(MAX_FILE_BYTES)} a file for now.`);

  const supabase = await createClient();
  const { data: old } = await supabase
    .from("files")
    .select("id, kind, series_id, season_id, episode_id, status, deleted_at, source_file_id")
    .eq("id", id)
    .maybeSingle();
  if (!old) return fail(404, "Unknown file.");
  if (old.status !== "ready" || old.deleted_at) return fail(400, "Only a ready file can get a new version.");
  if (old.source_file_id) return fail(400, "Watermarked copies don't get versions. Replace the original instead.");
  const kind = old.kind as Kind;
  if (!mimeFromName(name) || guessKind(name) !== kind)
    return fail(400, `The new version should be a ${KIND_LABEL[kind]?.toLowerCase() ?? "file"} like the old one.`);
  const { data: newer } = await supabase
    .from("files")
    .select("id")
    .eq("replaces_id", id)
    .eq("status", "ready")
    .is("deleted_at", null)
    .limit(1);
  if (newer?.length) return fail(409, "This file already has a newer version. Replace that one instead.");
  const room = await noRoomFor(supabase, size);
  if (room) return fail(413, room);

  const newId = crypto.randomUUID();
  const path = storagePath(owner.id, newId, name);
  const contentType = mimeFromName(name)!;
  const row = await supabase.from("files").insert({
    id: newId,
    kind,
    series_id: old.series_id,
    season_id: old.season_id,
    episode_id: old.episode_id,
    replaces_id: old.id,
    content_hash: isHash(body?.hash) ? body.hash : null,
    original_name: name,
    storage_path: path,
    mime_type: contentType,
    size_bytes: size,
  });
  if (row.error) return fail(500, `Couldn't reserve a place for ${name}.`);
  const signed = await supabase.storage.from("vault").createSignedUploadUrl(path);
  if (signed.error || !signed.data) {
    await supabase.from("files").delete().eq("id", newId);
    return fail(500, `Couldn't prepare the upload for ${name}.`);
  }
  return NextResponse.json({ id: newId, path, token: signed.data.token, contentType });
}
