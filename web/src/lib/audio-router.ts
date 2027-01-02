/**
 * Music for an A/B/C cut, worked out in plain code from the songs' own beats: a set-up song that
 * skips its slow intro, a beat-matched crossfade, and a climax song whose drop lands on the cut into
 * the last act. Every track carries its dip under dialogue and its hard mutes.
 */
import type { AudioTrack } from "./variant-play";

export const DUCKED_VOLUME = 0.2;
export const PRE_FADE_SEC = 0.3;
export const BASE_VOLUME = 0.85;
export const CROSSFADE_SEC = 1;
/** A sound shorter than this is an effect (a riser or a hit), not a song. */
export const EFFECT_MAX_SEC = 15;
export const MAX_SONGS = 2;
export const MAX_EFFECTS = 1;

export type Song = {
  fileId: string;
  name: string;
  source: AudioTrack["source"];
  duration: number;
  beats: number[];
  downbeats: number[];
  /** Where a slow intro ends and where the song drops, when the worker found them. */
  introEndsAt: number | null;
  dropAt: number | null;
};
export type Mute = { startSec: number; endSec: number };

const r3 = (x: number) => Math.round(x * 1000) / 1000;
export const isEffect = (s: Pick<Song, "duration">) => s.duration < EFFECT_MAX_SEC;

/** Why these sounds can't go in one cut, or null. */
export function songsProblem(songs: readonly Song[]): string | null {
  if (songs.filter((s) => !isEffect(s)).length > MAX_SONGS) return `A cut takes up to ${MAX_SONGS} songs.`;
  if (songs.filter(isEffect).length > MAX_EFFECTS)
    return `A cut takes one short sound (under ${EFFECT_MAX_SEC} seconds), as the riser.`;
  return null;
}

/** Where a song gets going: past its slow intro, on a downbeat. */
export function introEnd(song: Song): number {
  return song.introEndsAt ?? song.downbeats[0] ?? 0;
}

/** The song's drop, or the downbeat nearest a third of the way in when none stood out. */
export function dropOf(song: Song): number {
  if (song.dropAt !== null) return song.dropAt;
  const want = song.duration / 3;
  return song.downbeats.reduce((best, d) => (Math.abs(d - want) < Math.abs(best - want) ? d : best), introEnd(song));
}

export type MusicPlan = {
  /** The song under each act, and where in it the cut's first second falls (may be before the song starts). */
  setup: { song: Song; offset: number } | null;
  climax: { song: Song; offset: number } | null;
};

/**
 * Which part of each song plays. `climaxAt` is when the last act starts. One song plays throughout,
 * placed so its drop lands on the last act if that still skips the intro; with two, the first opens
 * past its intro and the last one's drop lands on the cut.
 */
export function planMusic(songs: readonly Song[], climaxAt: number, total: number): MusicPlan {
  const full = songs.filter((s) => !isEffect(s));
  if (!full.length) return { setup: null, climax: null };
  const first = full[0];
  if (full.length === 1) {
    const onDrop = dropOf(first) - climaxAt;
    const start = onDrop >= introEnd(first) - 0.001 ? onDrop : introEnd(first);
    // Never start so late that the song runs out, if it's long enough to cover the cut at all.
    const offset = Math.max(0, Math.min(start, Math.max(introEnd(first), first.duration - total)));
    return { setup: { song: first, offset }, climax: null };
  }
  const last = full[full.length - 1];
  return {
    setup: { song: first, offset: introEnd(first) },
    climax: { song: last, offset: dropOf(last) - climaxAt },
  };
}

/** The beats a cut point can land on after `t`, in seconds from the cut's start. */
export function gridFrom(act: { song: Song; offset: number } | null): number[] {
  return act ? act.song.beats.map((b) => r3(b - act.offset)).filter((b) => b >= 0) : [];
}

/** The finished tracks: dips and mutes on all of them, and a riser that ends on the drop. */
export function routeAudio(
  songs: readonly Song[],
  plan: MusicPlan,
  climaxAt: number,
  total: number,
  mutes: readonly Mute[],
): AudioTrack[] {
  const tracks: AudioTrack[] = [];
  const add = (song: Song, role: AudioTrack["role"], cue: number, start: number, end: number) => {
    const stop = Math.min(end, total, start + song.duration - cue);
    if (stop - start < 0.2) return;
    tracks.push({
      trackId: `t${tracks.length + 1}`,
      source: song.source,
      fileId: song.fileId,
      role,
      cueStartOffsetSec: r3(cue),
      timelineStartSec: r3(start),
      timelineEndSec: r3(stop),
      baseVolume: BASE_VOLUME,
      duckedVolumeUnderDialogue: DUCKED_VOLUME,
      preFadeLeadSec: PRE_FADE_SEC,
      hardMuteWindows: mutes
        .map((m) => ({ startSec: r3(Math.max(m.startSec, start)), endSec: r3(Math.min(m.endSec, stop)) }))
        .filter((m) => m.endSec > m.startSec),
    });
  };
  const { setup, climax } = plan;
  if (setup) {
    // The fade finishes on the cut into the last act, so the drop itself is at full level.
    add(setup.song, "act1_setup_bed", setup.offset, 0, climax ? climaxAt : total);
    if (climax) {
      const start = Math.max(0, climaxAt - CROSSFADE_SEC, -climax.offset);
      add(climax.song, "act2_climax_drop", climax.offset + start, start, total);
    }
  }
  const riser = songs.find(isEffect);
  if (riser) {
    const length = Math.min(riser.duration, climaxAt);
    add(riser, "sfx_riser", riser.duration - length, climaxAt - length, climaxAt);
  }
  return tracks;
}
