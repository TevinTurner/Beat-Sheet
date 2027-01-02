/**
 * How an A/B/C cut plays: which clip is on, whose sound is heard when J- and L-cuts let it run past
 * its picture, and how loud each music track is under it. Pure maths on the variant, so the player,
 * the tests and a later export all agree.
 */
import type { z } from "zod";
import { clipSeconds, type AudioTrackSchema, type TimelineClipSchema } from "../schemas/beatSheetExtensions";
import type { VideoCutVariant } from "./locked-ending";

export type AudioTrack = z.infer<typeof AudioTrackSchema>;
export type ShotClip = z.infer<typeof TimelineClipSchema>;
type Window = { startSec: number; endSec: number };
export type SoundWindow = Window & { clip: number; file: string; sourceSec: number; spoken: boolean };

/** How long the music takes to come back up after a line. */
export const RELEASE_SEC = 0.3;
/** A hard mute is a cut, not a fade; this only keeps it from clicking. */
const CLICK_SEC = 0.01;

/** When each clip starts, with the cut's end as the last entry. */
export function clipStarts(v: Pick<VideoCutVariant, "clips">): number[] {
  const out = [0];
  for (const c of v.clips) out.push(out[out.length - 1] + clipSeconds(c));
  return out;
}

export function clipAt(starts: number[], t: number): number | null {
  for (let i = 0; i < starts.length - 1; i++) if (t < starts[i + 1] - 1e-6) return i;
  return null;
}

/** How far a clip's sound comes in before its picture (a J-cut), in seconds. */
const lead = (c: VideoCutVariant["clips"][number] | undefined) =>
  c?.type === "shot" && c.transitionIn === "j_cut_audio_lead" ? Math.abs(c.audioLeadOrTrailSec) : 0;
/** How far the clip before it is still heard over this one (an L-cut), in seconds. */
const trail = (c: VideoCutVariant["clips"][number] | undefined) =>
  c?.type === "shot" && c.transitionIn === "l_cut_audio_trail" ? Math.abs(c.audioLeadOrTrailSec) : 0;

/**
 * Each clip's own sound, where it's heard: clips with dialogue, or every clip when there's no music.
 * A J-cut starts a clip's sound early and an L-cut lets the one before run on; only one is heard at a time.
 */
export function soundWindows(v: Pick<VideoCutVariant, "clips" | "audioTracks">): SoundWindow[] {
  const starts = clipStarts(v);
  const all = !v.audioTracks.length;
  return v.clips.flatMap((c, i) => {
    if (c.type !== "shot" || !(all || c.hasSpokenDialogue)) return [];
    const next = v.clips[i + 1];
    const startSec = Math.max(0, starts[i] - lead(c) + trail(c));
    const endSec = starts[i + 1] - lead(next) + trail(next);
    if (endSec <= startSec) return [];
    return [
      {
        clip: i,
        file: c.sourceVideoId,
        startSec,
        endSec,
        sourceSec: Math.max(0, c.inPointSec + startSec - starts[i]),
        spoken: c.hasSpokenDialogue,
      },
    ];
  });
}

const isMusic = (t: AudioTrack) => t.role === "act1_setup_bed" || t.role === "act2_climax_drop";

/** How far a track is through its crossfade with another music track, from 0 (silent) to 1. Equal power. */
function crossfade(track: AudioTrack, tracks: readonly AudioTrack[], t: number): number {
  if (!isMusic(track)) return 1;
  let level = 1;
  for (const o of tracks) {
    if (o.trackId === track.trackId || !isMusic(o)) continue;
    const a = Math.max(track.timelineStartSec, o.timelineStartSec);
    const b = Math.min(track.timelineEndSec, o.timelineEndSec);
    if (b <= a || t < a || t > b) continue;
    const through = (t - a) / (b - a);
    const coming = track.timelineStartSec > o.timelineStartSec;
    level *= coming ? Math.sin((through * Math.PI) / 2) : Math.cos((through * Math.PI) / 2);
  }
  return level;
}

/**
 * One track's level at `t`: silent outside its time and in a hard mute, dipped to
 * `duckedVolumeUnderDialogue` while anyone speaks (starting `preFadeLeadSec` before the line), and
 * crossfaded where two music tracks overlap.
 */
export function trackLevel(
  track: AudioTrack,
  tracks: readonly AudioTrack[],
  spoken: readonly Window[],
  t: number,
): number {
  if (t < track.timelineStartSec || t >= track.timelineEndSec) return 0;
  if (track.hardMuteWindows.some((m) => t >= m.startSec && t < m.endSec)) return 0;
  const low = Math.min(track.baseVolume, track.duckedVolumeUnderDialogue);
  let level = track.baseVolume;
  for (const w of spoken) {
    const down = track.preFadeLeadSec > 0 ? (t - (w.startSec - track.preFadeLeadSec)) / track.preFadeLeadSec : 1;
    const up = (t - w.endSec) / RELEASE_SEC;
    if (t < w.startSec - track.preFadeLeadSec || up >= 1) continue;
    const dip = t < w.startSec ? down : t <= w.endSec ? 1 : 1 - up;
    level = Math.min(level, track.baseVolume + (low - track.baseVolume) * dip);
  }
  return level * crossfade(track, tracks, t);
}

/** A track's level as straight-line points from `from` to the cut's end, for the browser's sound engine. */
export function levelPoints(
  v: Pick<VideoCutVariant, "clips" | "audioTracks">,
  track: AudioTrack,
  from: number,
  step = 0.05,
): { at: number; level: number }[] {
  const spoken = soundWindows(v).filter((w) => w.spoken);
  const times = new Set<number>();
  for (let t = Math.max(from, track.timelineStartSec); t < track.timelineEndSec; t += step) times.add(t);
  // The exact edges, so a mute is a cut and a dip reaches the floor on the word.
  for (const m of track.hardMuteWindows)
    for (const t of [m.startSec - CLICK_SEC, m.startSec, m.endSec - CLICK_SEC, m.endSec]) times.add(t);
  for (const w of spoken)
    for (const t of [w.startSec - track.preFadeLeadSec, w.startSec, w.endSec, w.endSec + RELEASE_SEC]) times.add(t);
  return [...times]
    .filter((t) => t >= from && t >= track.timelineStartSec && t < track.timelineEndSec)
    .sort((a, b) => a - b)
    .map((at) => ({ at, level: trackLevel(track, v.audioTracks, spoken, at) }));
}
