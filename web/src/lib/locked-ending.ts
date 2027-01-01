/**
 * The locked ending, worked out on the server from the episode's ending marker: the owner's, or the
 * app's own reading until they set one (spoilerPoints). Whatever a cut, the browser or the AI says
 * about its own clips is never used.
 */
import { VideoCutVariantSchema } from "../schemas/beatSheetExtensions";
import type { z } from "zod";
import type { Shot } from "./shot-notes";

/** An episode video's shots, and where its ending starts in seconds (null: nothing marks one). */
export type EndingMarker = { shots: Shot[]; ending: number | null };
/** Episode videos by file id. */
export type EndingMarkers = Map<string, EndingMarker>;
/** A piece of an episode video. `shot` is null for a free range. */
export type Range = { file: string; shot: string | null; in: number; out: number };

/** Times are rounded to the millisecond, and shots to the frame, in different places. */
const SLACK = 0.05;

/** The marked shot, if the video has it ("sh3" is its third). */
function shotOf(marker: EndingMarker, sid: string): Shot | undefined {
  const m = /^sh(\d{1,4})$/.exec(sid);
  return m ? marker.shots[Number(m[1]) - 1] : undefined;
}

/**
 * Whether a range shows any of the locked ending, or a plain reason it can't be worked out. Goes by
 * the seconds it shows, so a shot that runs into the ending is fine when it's trimmed before it. The
 * shot it names must be the one those seconds are in.
 */
export function inLockedEnding(range: Range, markers: EndingMarkers): { locked: boolean } | { error: string } {
  const marker = markers.get(range.file);
  if (!marker) return { error: "comes from an episode whose shots haven't been found." };
  if (!Number.isFinite(range.in) || !Number.isFinite(range.out)) return { error: "has no start or end." };
  if (range.shot !== null) {
    const shot = shotOf(marker, range.shot);
    if (!shot) return { error: "names a shot that doesn't exist." };
    if (range.in < shot.start - SLACK || range.out > shot.end + SLACK) return { error: "runs outside its shot." };
  }
  return { locked: marker.ending !== null && range.out > marker.ending + SLACK };
}

/** The problems a saved cut's shots have with the ending as it's marked now, in plain words. */
export function endingProblems(
  items: readonly ({ type: "shot"; file: string; shot: string | null; in: number; out: number } | { type: "card" })[],
  markers: EndingMarkers,
): string[] {
  return items.flatMap((item, i) => {
    if (item.type !== "shot") return [];
    // Only the time matters here: the cut's own checks already match each shot to its pool.
    const found = inLockedEnding({ ...item, shot: null }, markers);
    if ("error" in found) return [`Item ${i + 1} ${found.error}`];
    return found.locked ? [`Item ${i + 1} runs into the ending. Trim, swap or remove it.`] : [];
  });
}

export type VideoCutVariant = z.infer<typeof VideoCutVariantSchema>;

/**
 * Takes a video cut variant from the AI (or anywhere else), stamps `isLockedEnding` on every shot from
 * the marker, over whatever it said, then checks it. The only way a variant should enter the app.
 */
export function stampVariant(raw: unknown, markers: EndingMarkers): { ok: VideoCutVariant } | { error: string } {
  const clips = (raw as { clips?: unknown } | null)?.clips;
  if (!Array.isArray(clips)) return { error: "The cut has no clips." };
  const stamped: unknown[] = [];
  for (const [i, clip] of clips.entries()) {
    const c = clip as Record<string, unknown> | null;
    if (c?.type !== "shot") {
      stamped.push(clip); // a title card, or something the schema refuses below
      continue;
    }
    const found = inLockedEnding(
      {
        file: String(c.sourceVideoId),
        shot: String(c.sourceShotId),
        in: c.inPointSec as number,
        out: c.outPointSec as number,
      },
      markers,
    );
    if ("error" in found) return { error: `Clip ${i + 1} ${found.error}` };
    stamped.push({ ...c, isLockedEnding: found.locked });
  }
  const read = VideoCutVariantSchema.safeParse({ ...(raw as object), clips: stamped });
  if (read.success) return { ok: read.data };
  const issue = read.error.issues[0];
  return { error: issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message };
}
