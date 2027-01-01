"use client";

import { z } from "zod";
import type { ClipHearing, DailiesItem, ScoreHearing } from "./dailies";
import { DialogueSegmentSchema } from "./edl-schema";
import { probeAudio, probeImage, probeVideo } from "./probe";
import { MB, type MediaKind } from "./security";
import { createClient } from "./supabase/client";

/**
 * The footage vault: clips, scores and stamps kept in the owner's private `dailies` bucket, so saved
 * cuts reopen with their footage on any device. Files go from the browser straight to storage, never
 * through a serverless function. Row-level security and the storage policies keep it owner-only.
 */

export const BUCKET = "dailies";
/** Supabase's free plan takes files up to 50 MB. Bigger files stay in the tray for the session. */
export const MAX_SAVED_BYTES = 50 * MB;
/** The free plan's storage, for the meter. */
export const VAULT_BYTES = 1024 * MB;

const HearingSchema = z.object({
  hasAudio: z.boolean(),
  energyPeaksSec: z.array(z.number()),
  dialogue: z.array(DialogueSegmentSchema),
  note: z.string().nullable(),
});
const ScoreSchema = z.object({
  durationSec: z.number(),
  bpm: z.number().nullable(),
  beatsSec: z.array(z.number()),
  energyPeaksSec: z.array(z.number()),
});

export const FootageRowSchema = z.object({
  id: z.string(),
  storage_path: z.string(),
  name: z.string(),
  kind: z.enum(["video", "audio", "image"]),
  mime: z.string(),
  size: z.coerce.number(),
  duration_sec: z.coerce.number().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  hearing: HearingSchema.nullable(),
  score: ScoreSchema.nullable(),
  created_at: z.string(),
});
export type FootageRow = z.output<typeof FootageRowSchema>;

const COLUMNS = "id, storage_path, name, kind, mime, size, duration_sec, width, height, hearing, score, created_at";

function rows(data: unknown[] | null): FootageRow[] {
  return (data ?? []).flatMap((r) => {
    const parsed = FootageRowSchema.safeParse(r);
    return parsed.success ? [parsed.data] : [];
  });
}

export async function listFootage(): Promise<FootageRow[]> {
  const { data, error } = await createClient()
    .from("footage")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error("Couldn't read your stored footage.");
  return rows(data);
}

export async function footageByIds(ids: string[]): Promise<FootageRow[]> {
  if (!ids.length) return [];
  const { data, error } = await createClient().from("footage").select(COLUMNS).in("id", ids);
  if (error) throw new Error("Couldn't read your stored footage.");
  return rows(data);
}

const EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "image/png": "png",
};

/**
 * Keep a tray file in the vault. The same file (same name and size) is stored once: dropping it again
 * reuses it. Resolves to the footage id, or null when the file is too big to keep.
 */
export async function saveFootage(item: DailiesItem, onProgress: (fraction: number) => void): Promise<string | null> {
  if (item.size > MAX_SAVED_BYTES) return null;
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("Signed out. Sign in again to save footage.");

  const { data: existing } = await supabase
    .from("footage")
    .select("id")
    .eq("name", item.name)
    .eq("size", item.size)
    .maybeSingle();
  if (existing?.id) {
    onProgress(1);
    return existing.id as string;
  }

  const id = crypto.randomUUID();
  const path = `${session.user.id}/${id}.${EXT[item.mime] ?? "bin"}`;
  await upload(path, item.file, item.mime, session.access_token, onProgress);

  const { error } = await supabase.from("footage").insert({
    id,
    storage_path: path,
    name: item.name.slice(0, 200),
    kind: item.kind,
    mime: item.mime,
    size: item.size,
    duration_sec: item.duration,
    width: item.width,
    height: item.height,
  });
  if (error) {
    // Don't leave an orphan file behind.
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error("Couldn't record the saved file. Try again.");
  }
  return id;
}

/** A direct upload to Storage with progress (the client library's upload has none). */
function upload(path: string, file: File, mime: string, token: string, onProgress: (f: number) => void): Promise<void> {
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "");
    xhr.setRequestHeader("Content-Type", mime);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(xhr.status === 413 ? "Too big for storage." : `Upload failed (${xhr.status}).`));
    xhr.onerror = () => reject(new Error("Upload failed. Check the connection and try again."));
    xhr.send(file);
  });
}

/** Record what the app learned about a stored file: what was heard, the score's beats, its size. */
export async function rememberFootage(
  id: string,
  patch: {
    hearing?: ClipHearing;
    score?: ScoreHearing | null;
    duration?: number | null;
    width?: number | null;
    height?: number | null;
  },
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.hearing) row.hearing = patch.hearing;
  if (patch.score) row.score = patch.score;
  if (patch.duration) row.duration_sec = patch.duration;
  if (patch.width) row.width = patch.width;
  if (patch.height) row.height = patch.height;
  if (!Object.keys(row).length) return;
  await createClient().from("footage").update(row).eq("id", id);
}

/** Bring a stored file back into the tray, under the given tray id. */
export async function loadFootage(row: FootageRow, trayId: string): Promise<DailiesItem> {
  const { data, error } = await createClient().storage.from(BUCKET).download(row.storage_path);
  if (error || !data) throw new Error(`Couldn't fetch ${row.name} from storage.`);
  const file = new File([data], row.name, { type: row.mime });
  const url = URL.createObjectURL(file);
  return {
    id: trayId,
    name: row.name,
    kind: row.kind as MediaKind,
    mime: row.mime,
    size: row.size,
    url,
    duration: row.duration_sec,
    thumbnail: row.kind === "image" ? url : null,
    width: row.width,
    height: row.height,
    status: "reading",
    file,
    hearing: row.hearing ?? undefined,
    score: row.kind === "audio" ? (row.score ?? undefined) : undefined,
    footageId: row.id,
    vault: { state: "saved" },
  };
}

/** Read a tray file's length, size and still: the patch to apply to the item. */
export async function probeItem(item: DailiesItem): Promise<Partial<DailiesItem>> {
  if (item.kind === "video") {
    const p = await probeVideo(item.url);
    return { ...p, status: p.thumbnail ? "ready" : "no-preview" };
  }
  if (item.kind === "audio") return { duration: await probeAudio(item.url), status: "ready" };
  return { ...(await probeImage(item.url)), status: "ready" };
}

export async function deleteFootage(row: FootageRow): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.storage.from(BUCKET).remove([row.storage_path]);
  if (error) throw new Error(`Couldn't delete ${row.name}.`);
  await supabase.from("footage").delete().eq("id", row.id);
}

export function megabytes(bytes: number): string {
  return bytes >= 1024 * MB ? `${(bytes / (1024 * MB)).toFixed(2)} GB` : `${(bytes / MB).toFixed(1)} MB`;
}
