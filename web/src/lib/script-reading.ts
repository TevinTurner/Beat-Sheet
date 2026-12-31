import "server-only";
import { createHash } from "node:crypto";
import type { Json } from "./database.types";
import type { createClient } from "./supabase/server";
import { readFountain } from "./fountain";
import { outlineOf } from "./script-outline";

/** Longer than any season script; anything bigger isn't read (it's kept, just not read). */
export const MAX_SCRIPT_BYTES = 5 * 1024 * 1024;

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

type File = {
  id: string;
  kind: string;
  series_id: string | null;
  storage_path: string;
  size_bytes: number;
  status: string;
};

/**
 * Reads a script file from the vault in plain code and saves what it found (replacing an older
 * reading of the same file). Returns a plain-words problem, or null when it worked.
 * Script text is only ever material to show; nothing in it is followed.
 */
export async function readScriptFile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  file: File,
): Promise<string | null> {
  if (file.kind !== "script" || file.status !== "ready") return "Only a finished script upload can be read.";
  if (!file.series_id) return "File the script under a series first.";
  if (file.size_bytes > MAX_SCRIPT_BYTES) return "This script is too long to read (over 5 MB of text).";

  const { data: blob, error } = await supabase.storage.from("vault").download(file.storage_path);
  if (error || !blob) return "Couldn't open the script. Try again.";
  const source = new TextDecoder("utf-8").decode(await blob.arrayBuffer());
  const reading = readFountain(source);
  const outline = outlineOf(reading, source, sha256);

  const { error: saveError } = await supabase.from("script_readings").upsert(
    {
      file_id: file.id,
      series_id: file.series_id,
      parser: reading.parser,
      season_number: reading.season,
      outline: outline as unknown as Json,
      reading: reading as unknown as Json,
      warnings: reading.warnings,
      read_at: new Date().toISOString(),
    },
    { onConflict: "file_id" },
  );
  return saveError ? "Couldn't save what the script contains. Try again." : null;
}
