import { after, NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { allowedDescription, isAllowed, KIND_LABEL, mimeOf, sniff, THUMB_KINDS, type Kind } from "@/lib/files";
import { readScriptFile } from "@/lib/script-reading";
import { requestReading, requestThumbnail } from "@/lib/worker";

/**
 * Step 2 of an upload: checks what actually arrived. Reads the first bytes to confirm the real
 * file type (not just its name) and the size, then marks it ready, or removes it and says why.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/uploads/[id]/complete">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");

  const supabase = await createClient();
  const { data: file } = await supabase.from("files").select("*").eq("id", id).maybeSingle();
  if (!file) return fail(404, "Unknown file.");
  if (file.status === "ready") return NextResponse.json({ status: "ready" });

  const reject = async (reason: string) => {
    await supabase.storage.from("vault").remove([file.storage_path]);
    await supabase.from("files").update({ status: "rejected", reject_reason: reason }).eq("id", id);
    return NextResponse.json({ status: "rejected", reason });
  };

  const signed = await supabase.storage.from("vault").createSignedUrl(file.storage_path, 60);
  if (signed.error || !signed.data) return fail(409, "The file hasn't finished arriving yet.");

  const head = await fetch(signed.data.signedUrl, { headers: { Range: "bytes=0-63" }, cache: "no-store" });
  if (!head.ok) return fail(409, "The file hasn't finished arriving yet.");
  const bytes = new Uint8Array(await head.arrayBuffer());
  const total = Number(/\/(\d+)$/.exec(head.headers.get("content-range") ?? "")?.[1] ?? bytes.length);

  if (total !== file.size_bytes) return reject("The file arrived incomplete. Please upload it again.");

  const kind = file.kind as Kind;
  const detected = sniff(bytes);
  if (!isAllowed(kind, detected))
    return reject(
      `This doesn't look like ${allowedDescription(kind)}, so it can't be filed as a ${KIND_LABEL[kind].toLowerCase()}.`,
    );

  const { error } = await supabase
    .from("files")
    .update({
      status: "ready",
      mime_type: mimeOf(detected) ?? file.mime_type,
      ready_at: new Date().toISOString(),
      reject_reason: null,
    })
    .eq("id", id);
  if (error) return fail(500, "Couldn't mark the file as ready.");
  // A new version joins the collections the old one was in (the old one stays as an earlier version).
  if (file.replaces_id) {
    const { data: members } = await supabase
      .from("collection_files")
      .select("collection_id")
      .eq("file_id", file.replaces_id);
    if (members?.length)
      await supabase.from("collection_files").upsert(
        members.map((m) => ({ collection_id: m.collection_id, file_id: id })),
        { onConflict: "collection_id,file_id", ignoreDuplicates: true },
      );
  }
  // A script is read straight away, in plain code (a few milliseconds). If it can't be, the upload
  // still counts, and the Library offers to read it again.
  if (kind === "script") await readScriptFile(supabase, { ...file, status: "ready" });
  // After the response is sent, ask the worker for a thumbnail.
  if (THUMB_KINDS.includes(kind)) after(() => requestThumbnail(id));
  // And to find an episode's shots or a song's beats.
  if (kind === "episode" || kind === "song") after(() => requestReading(id, kind));
  return NextResponse.json({ status: "ready" });
}
