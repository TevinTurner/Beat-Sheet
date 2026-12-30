import { NextResponse, type NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/api";
import { LINK_SECONDS } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";

/**
 * A short-lived signed link to one of your files, for the viewer (?download=1 for a download
 * that keeps the original file name). The bucket stays private; the link stops working after LINK_SECONDS.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/files/[id]/link">) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail(400, "Unknown file.");

  const supabase = await createClient();
  const { data: file } = await supabase
    .from("files")
    .select("storage_path, original_name, status")
    .eq("id", id)
    .maybeSingle();
  if (!file) return fail(404, "Unknown file.");
  if (file.status !== "ready") return fail(409, "This file isn't ready yet.");

  const download = request.nextUrl.searchParams.get("download") === "1";
  const signed = await supabase.storage
    .from("vault")
    .createSignedUrl(file.storage_path, LINK_SECONDS, download ? { download: file.original_name } : undefined);
  if (signed.error || !signed.data) return fail(500, "Couldn't open the file. Try again.");
  return NextResponse.json({ url: signed.data.signedUrl }, { headers: { "cache-control": "no-store" } });
}
