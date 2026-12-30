/** What Home flags under "Needs attention", worked out from the Library's rows each time Home opens. No browser or server APIs. */

import { STORAGE_LIMIT_BYTES } from "./versions";
export { STORAGE_LIMIT_BYTES };
/** An upload still "uploading" after this long has stopped (a dropped connection or a closed tab). */
export const STUCK_AFTER_MS = 60 * 60 * 1000;
export const STORAGE_WARN = 0.8;
export const STORAGE_FULL = 0.95;

type Series = { id: string; title: string };
type Season = { id: string; series_id: string; number: number };
type FileRow = {
  id: string;
  kind: string;
  series_id: string | null;
  season_id: string | null;
  episode_id: string | null;
  original_name: string;
  size_bytes: number;
  status: string;
  reject_reason: string | null;
  created_at: string;
};
export type AttentionData = {
  series: Series[];
  seasons: Season[];
  files: FileRow[];
  /** Storage used as the library's meter counts it (Recently deleted included); worked out from files if missing. */
  storage?: { used: number };
};

export type Attention =
  | { type: "stuck"; fileId: string; name: string }
  | { type: "rejected"; fileId: string; name: string; reason: string }
  | { type: "storage"; level: "low" | "full"; used: number; limit: number }
  | { type: "noScript"; seriesId: string; seasonId: string; label: string }
  | { type: "noNumber"; fileId: string; name: string; seasonLabel: string };

/** Bytes a file holds in storage. Refused files are removed from storage when they're refused. */
export function storedBytes(files: FileRow[]): number {
  return files.reduce((sum, f) => (f.status === "rejected" ? sum : sum + f.size_bytes), 0);
}

export function attention(data: AttentionData, now: number, limit = STORAGE_LIMIT_BYTES): Attention[] {
  const items: Attention[] = [];
  const seriesTitle = (id: string | null) => data.series.find((s) => s.id === id)?.title ?? "Untitled series";
  const seasonLabel = (id: string | null) => {
    const season = data.seasons.find((s) => s.id === id);
    return season ? `${seriesTitle(season.series_id)}, Season ${season.number}` : seriesTitle(null);
  };

  for (const f of data.files) {
    if (f.status === "uploading" && now - Date.parse(f.created_at) >= STUCK_AFTER_MS)
      items.push({ type: "stuck", fileId: f.id, name: f.original_name });
    if (f.status === "rejected")
      items.push({ type: "rejected", fileId: f.id, name: f.original_name, reason: f.reject_reason ?? "Refused." });
  }

  const used = data.storage?.used ?? storedBytes(data.files);
  if (used >= limit * STORAGE_WARN)
    items.push({ type: "storage", level: used >= limit * STORAGE_FULL ? "full" : "low", used, limit });

  // A season with finished episodes needs its script: cutting from the script starts in milestone 3.
  // A script filed for the whole series (no season) counts for every season.
  const live = data.files.filter((f) => f.status !== "rejected");
  for (const season of data.seasons) {
    const hasEpisodes = live.some((f) => f.kind === "episode" && f.season_id === season.id);
    const hasScript = live.some(
      (f) =>
        f.kind === "script" &&
        (f.season_id === season.id || (f.season_id === null && f.series_id === season.series_id)),
    );
    if (hasEpisodes && !hasScript)
      items.push({ type: "noScript", seriesId: season.series_id, seasonId: season.id, label: seasonLabel(season.id) });
  }

  // An episode filed without a number won't sort into place.
  for (const f of live)
    if (f.kind === "episode" && f.season_id && !f.episode_id)
      items.push({ type: "noNumber", fileId: f.id, name: f.original_name, seasonLabel: seasonLabel(f.season_id) });

  return items;
}

/** attention() as of this moment, for the Home page. */
export function attentionNow(data: AttentionData, limit = STORAGE_LIMIT_BYTES): Attention[] {
  return attention(data, Date.now(), limit);
}
