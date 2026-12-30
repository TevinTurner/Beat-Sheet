/**
 * Versions, duplicates and the storage meter.
 *
 * A new version points at the file it replaces (replaces_id). The older file counts as replaced
 * while a ready, not-deleted newer version exists, so deleting the new version brings the old one
 * back. Watermarked copies of an older version show under the newest one, marked out of date.
 */
export const STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024; // Supabase Free: 1 GB of file storage
export const STORAGE_WARN = 0.8;

type Versioned = {
  id: string;
  status: string;
  replaces_id?: string | null;
  source_file_id?: string | null;
  deleted_at?: string | null;
  created_at: string;
};

/** For each replaced file, the newest version that replaces it (following the chain). */
export function newestVersions<T extends Versioned>(files: T[]): Map<string, string> {
  const next = new Map<string, T>();
  for (const f of files) {
    if (!f.replaces_id || f.status !== "ready" || f.deleted_at) continue;
    const seen = next.get(f.replaces_id);
    if (!seen || seen.created_at < f.created_at) next.set(f.replaces_id, f);
  }
  const newest = new Map<string, string>();
  for (const id of next.keys()) {
    let at = id;
    const visited = new Set([at]);
    while (next.has(at) && !visited.has(next.get(at)!.id)) {
      at = next.get(at)!.id;
      visited.add(at);
    }
    newest.set(id, at);
  }
  return newest;
}

/**
 * The files to show: only current versions, with copies of older versions moved under the newest
 * one and marked out of date. Also the earlier versions of each current file, newest first.
 */
export function currentFiles<T extends Versioned>(
  files: T[],
): { files: (T & { outdated?: boolean; version?: number })[]; earlier: Record<string, T[]> } {
  const newest = newestVersions(files);
  const earlier: Record<string, T[]> = {};
  const shown: (T & { outdated?: boolean; version?: number })[] = [];
  for (const f of files) {
    const top = newest.get(f.id);
    if (top) {
      (earlier[top] ??= []).push(f);
      continue;
    }
    const moved = f.source_file_id ? newest.get(f.source_file_id) : undefined;
    shown.push(moved ? { ...f, source_file_id: moved, outdated: true } : { ...f });
  }
  for (const list of Object.values(earlier)) list.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  for (const f of shown) if (earlier[f.id]) f.version = earlier[f.id].length + 1;
  return { files: shown, earlier };
}

export function isHash(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

/** How full storage is: "ok", "warn" (80% or more) or "full" (no room for more). */
export function storageLevel(used: number, limit = STORAGE_LIMIT_BYTES): "ok" | "warn" | "full" {
  if (used >= limit * 0.98) return "full";
  return used >= limit * STORAGE_WARN ? "warn" : "ok";
}
