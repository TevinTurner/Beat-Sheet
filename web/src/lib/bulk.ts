/** Rules for acting on many library files at once: move, add to or take out of a collection, delete, restore, delete for good. */

// The same check as isUuid in api.ts, which is server-only; this file is also used in the browser.
const isUuidLike = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export const MAX_BULK = 500;
export const KEEP_DAYS = 30;

export type Destination =
  | { type: "series"; seriesId: string }
  | { type: "season"; seasonId: string }
  | { type: "episode"; episodeId: string }
  | { type: "newSeason"; seriesId: string; number: number }
  | { type: "newEpisode"; seasonId: string; number: number };

export type Bulk =
  | { action: "move"; ids: string[]; to: Destination }
  | { action: "collect" | "uncollect"; ids: string[]; collectionId: string }
  | { action: "delete" | "restore" | "purge"; ids: string[] };

const whole = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

function readDestination(v: unknown): Destination | null {
  if (!v || typeof v !== "object") return null;
  const d = v as Record<string, unknown>;
  switch (d.type) {
    case "series":
      return isUuidLike(d.seriesId) ? { type: "series", seriesId: d.seriesId } : null;
    case "season":
      return isUuidLike(d.seasonId) ? { type: "season", seasonId: d.seasonId } : null;
    case "episode":
      return isUuidLike(d.episodeId) ? { type: "episode", episodeId: d.episodeId } : null;
    case "newSeason": {
      const number = whole(d.number, 1, 99);
      return isUuidLike(d.seriesId) && number ? { type: "newSeason", seriesId: d.seriesId, number } : null;
    }
    case "newEpisode": {
      const number = whole(d.number, 1, 999);
      return isUuidLike(d.seasonId) && number ? { type: "newEpisode", seasonId: d.seasonId, number } : null;
    }
    default:
      return null;
  }
}

/** Reads a bulk request, or says what's wrong with it. */
export function readBulk(body: unknown): { ok: Bulk } | { error: string } {
  if (!body || typeof body !== "object") return { error: "Choose some files first." };
  const b = body as Record<string, unknown>;
  const raw: unknown[] = Array.isArray(b.ids) ? b.ids : [];
  const valid = raw.filter(isUuidLike);
  const ids = [...new Set(valid)];
  if (!ids.length || valid.length !== raw.length) return { error: "Choose some files first." };
  if (ids.length > MAX_BULK) return { error: `Up to ${MAX_BULK} files at a time.` };
  if (b.action === "delete" || b.action === "restore" || b.action === "purge") return { ok: { action: b.action, ids } };
  if (b.action === "collect" || b.action === "uncollect")
    return isUuidLike(b.collectionId)
      ? { ok: { action: b.action, ids, collectionId: b.collectionId } }
      : { error: "Choose a collection." };
  if (b.action !== "move") return { error: "Unknown action." };
  const to = readDestination(b.to);
  return to ? { ok: { action: "move", ids, to } } : { error: "Choose where to move them." };
}

/** The ids plus any watermarked copies made from them: copies follow their originals. */
export function withCopies(ids: string[], rows: { id: string; source_file_id: string | null }[]): string[] {
  const chosen = new Set(ids);
  return [
    ...new Set([...ids, ...rows.filter((r) => r.source_file_id && chosen.has(r.source_file_id)).map((r) => r.id)]),
  ];
}

/** Days left before a deleted file is removed for good (never below 0). */
export function daysLeft(deletedAt: string, now = Date.now()): number {
  const gone = new Date(deletedAt).getTime() + KEEP_DAYS * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((gone - now) / (24 * 60 * 60 * 1000)));
}
