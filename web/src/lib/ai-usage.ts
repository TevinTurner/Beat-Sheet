/**
 * The AI cap and Usage, the parts the browser and the server share.
 * The worker reserves each Claude call against the cap in the database (ai_reserve), so the
 * numbers here are for showing, never for deciding. They must match the database's rules:
 * this calendar month in UTC, settled calls at their cost, waiting calls at their estimate.
 */

export const DEFAULT_CAP_USD = 10;
export const CAP_MIN_USD = 1;
export const CAP_MAX_USD = 50; // the database never reads a cap above this, whatever is stored

/**
 * Claude Opus 5.6's list prices, US dollars per million tokens, for showing the most a reading can
 * cost before it starts. The worker's own copy (worker/beat_sheet_worker/usage.py) is what's
 * charged against the cap, and its setup check compares that copy with Anthropic's pricing page.
 */
export const READING_PRICES = { input: 4, output: 20 } as const;

export type AiUsageRow = {
  id: string;
  created_at: string;
  purpose: string;
  label: string;
  batch: boolean;
  status: string;
  estimate_usd: number | string;
  cost_usd: number | string;
};

export const PURPOSE_LABEL: Record<string, string> = {
  story_notes: "Story notes (from a script)",
  shot_notes: "Episode reading",
  creative_help: "Creative help",
};

/** The cap saved in settings.data, or the default. Mirrors private.ai_cap(). */
export function capFrom(data: unknown): number {
  const v = data && typeof data === "object" ? (data as Record<string, unknown>).ai_cap_usd : undefined;
  const n = typeof v === "number" && Number.isFinite(v) ? v : DEFAULT_CAP_USD;
  return Math.min(Math.max(n, 0), CAP_MAX_USD);
}

/** A cap typed in Settings: whole dollars from $1 to $50, or null. */
export function parseCap(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.trim()) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < CAP_MIN_USD || n > CAP_MAX_USD) return null;
  return n;
}

/** Midnight UTC on the first of this month, as an ISO string. */
export function monthStart(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** What a row counts toward the cap: its estimate while waiting, its real cost once settled. */
export function counted(row: AiUsageRow): number {
  return Number(row.status === "reserved" ? row.estimate_usd : row.cost_usd) || 0;
}

export function monthSpend(rows: AiUsageRow[]): number {
  return rows.reduce((sum, r) => sum + counted(r), 0);
}

/** "31¢" under a dollar, "$1.24" from a dollar up; "under 1¢" for a sliver. */
export function formatUsd(v: number): string {
  if (v > 0 && v < 0.01) return "under 1¢";
  if (v < 1) return `${Math.round(v * 100)}¢`;
  return `$${v.toFixed(2)}`;
}
