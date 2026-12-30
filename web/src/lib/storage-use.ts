import "server-only";
import { formatBytes } from "@/lib/files";
import type { createClient } from "@/lib/supabase/server";
import { STORAGE_LIMIT_BYTES } from "@/lib/versions";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Bytes the owner's files take up (uploads in progress and Recently deleted count; refused ones don't). */
export async function storageUsed(supabase: Client): Promise<number | null> {
  const { data, error } = await supabase.from("files").select("size_bytes").neq("status", "rejected").range(0, 49999);
  if (error) return null;
  return (data ?? []).reduce((sum, r) => sum + Number(r.size_bytes), 0);
}

/** Null when there's room for these bytes, otherwise a plain message saying why not. */
export async function noRoomFor(supabase: Client, bytes: number): Promise<string | null> {
  const used = await storageUsed(supabase);
  if (used === null || used + bytes <= STORAGE_LIMIT_BYTES) return null;
  return `That would go over your ${formatBytes(STORAGE_LIMIT_BYTES)} of storage (${formatBytes(used)} used). Delete files for good in Recently deleted, or upload fewer.`;
}
