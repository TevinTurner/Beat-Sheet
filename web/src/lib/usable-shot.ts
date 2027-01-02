import type { PoolShot } from "./cut-edit";
import type { EndingMarkers } from "./locked-ending";

/** Shorter than this, a shot doesn't read. */
export const MIN_CLIP = 0.4;

/** The part of a pool shot that can be used now: safe, and trimmed before the ending as it's marked now. */
export function usable(p: PoolShot, markers: EndingMarkers): { start: number; end: number } | null {
  const marker = markers.get(p.file);
  if (!p.safe || !marker) return null;
  const end = marker.ending === null ? p.end : Math.min(p.end, marker.ending);
  return end - p.start >= MIN_CLIP ? { start: p.start, end } : null;
}
