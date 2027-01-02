import { describe, expect, it } from "vitest";
import { dropOf, introEnd, planMusic, routeAudio, songsProblem, type Song } from "./audio-router";
import { pixabayLinks } from "./free-music";
import { levelPoints, soundWindows, trackLevel, type AudioTrack } from "./variant-play";

const song = (fileId: string, over: Partial<Song> = {}): Song => ({
  fileId,
  name: fileId,
  source: "user_upload",
  duration: 120,
  beats: Array.from({ length: 240 }, (_, i) => i / 2),
  downbeats: Array.from({ length: 60 }, (_, i) => i * 2),
  introEndsAt: 8,
  dropAt: 50,
  ...over,
});
const route = (songs: Song[], climaxAt = 12, total = 20, mutes: { startSec: number; endSec: number }[] = []) =>
  routeAudio(songs, planMusic(songs, climaxAt, total), climaxAt, total, mutes);

describe("the audio router", () => {
  it("has nothing to play without songs, and offers free music to go and get", () => {
    expect(route([])).toEqual([]);
    const links = pixabayLinks("first_spark", ["Dreamy, Indie Pop!"]);
    expect(links[0].url).toBe("https://pixabay.com/music/search/dreamy%20indie%20pop/");
    expect(links.at(-1)?.kind).toBe("effect");
    expect(new Set(links.map((l) => l.url)).size).toBe(links.length);
  });

  it("puts one song's drop on the last act, or skips its intro when the drop comes too soon", () => {
    expect(route([song("a")])).toMatchObject([{ role: "act1_setup_bed", cueStartOffsetSec: 38, timelineEndSec: 20 }]);
    expect(route([song("a", { dropAt: 10 })])[0].cueStartOffsetSec).toBe(8);
  });

  it("crossfades two songs, both past their intros, with the second's drop on the cut", () => {
    const [a, b] = route([song("a"), song("b")]);
    expect(a).toMatchObject({ role: "act1_setup_bed", fileId: "a", cueStartOffsetSec: 8, timelineStartSec: 0, timelineEndSec: 12 });
    expect(b).toMatchObject({ role: "act2_climax_drop", fileId: "b", cueStartOffsetSec: 49, timelineStartSec: 11, timelineEndSec: 20 });
  });

  it("ends a riser on the drop, and never runs past a song's end", () => {
    const riser = song("r", { duration: 5, beats: [], downbeats: [], dropAt: null, introEndsAt: null });
    const tracks = route([song("a"), song("b", { duration: 54 }), riser]);
    expect(tracks[2]).toMatchObject({ role: "sfx_riser", timelineStartSec: 7, timelineEndSec: 12, cueStartOffsetSec: 0 });
    expect(tracks[1].timelineEndSec).toBe(16);
  });

  it("finds a start and a drop when the worker didn't mark them, and limits how many play", () => {
    const old = song("a", { introEndsAt: null, dropAt: null });
    expect([introEnd(old), dropOf(old)]).toEqual([0, 40]);
    expect(songsProblem([song("a"), song("b"), song("c")])).toMatch(/2 songs/);
    expect(songsProblem([song("a"), song("b")])).toBeNull();
  });

  it("puts each mute on the tracks playing then", () => {
    const [a, b] = route([song("a"), song("b")], 12, 20, [{ startSec: 11.5, endSec: 14 }]);
    expect(a.hardMuteWindows).toEqual([{ startSec: 11.5, endSec: 12 }]);
    expect(b.hardMuteWindows).toEqual([{ startSec: 11.5, endSec: 14 }]);
  });
});

describe("how it sounds", () => {
  const [a, b] = route([song("a"), song("b")], 12, 20, [{ startSec: 15, endSec: 16 }]);
  const tracks = [a, b];
  const line = [{ startSec: 4, endSec: 6 }];
  const at = (t: AudioTrack, time: number) => trackLevel(t, tracks, line, time);

  it("dips 0.3 s before a line, holds at 0.2 under it, and comes back", () => {
    expect(at(a, 3.6)).toBeCloseTo(0.85);
    expect(at(a, 3.85)).toBeCloseTo(0.525);
    expect(at(a, 4)).toBeCloseTo(0.2);
    expect(at(a, 5.9)).toBeCloseTo(0.2);
    expect(at(a, 6.4)).toBeCloseTo(0.85);
  });

  it("swaps songs at a steady level, and is silent in a hard mute and outside its time", () => {
    expect(at(a, 11.5) ** 2 + at(b, 11.5) ** 2).toBeCloseTo(0.85 ** 2);
    expect([at(b, 12), at(b, 15), at(b, 15.99), at(b, 16)].map((x) => Number(x.toFixed(2)))).toEqual([0.85, 0, 0, 0.85]);
    expect([at(a, 12), at(b, 10.9), at(b, 20)]).toEqual([0, 0, 0]);
  });

  it("gives the player the exact edges", () => {
    const shot = (over: object) => ({
      type: "shot" as const, clipId: "x", sourceVideoId: "v", sourceShotId: "sh1", isLockedEnding: false, inPointSec: 10, outPointSec: 14,
      shotScale: "wide" as const, transitionIn: "hard_cut" as const, audioLeadOrTrailSec: 0, eyelineDirection: "center_camera" as const,
      hasSpokenDialogue: false, posterSafe: false, overlay: null, ...over,
    });
    const v = {
      clips: [shot({}), shot({ hasSpokenDialogue: true, transitionIn: "j_cut_audio_lead", audioLeadOrTrailSec: -0.5 }), shot({ transitionIn: "l_cut_audio_trail", audioLeadOrTrailSec: 0.4 })],
      audioTracks: [a, b],
    };
    expect(soundWindows(v)).toEqual([{ clip: 1, file: "v", startSec: 3.5, endSec: 8.4, sourceSec: 9.5, spoken: true }]);
    expect(soundWindows({ ...v, audioTracks: [] }).map((w) => [w.startSec, w.endSec])).toEqual([[0, 3.5], [3.5, 8.4], [8.4, 12]]);
    const points = levelPoints(v, b, 0);
    expect(points.find((p) => p.at === 15)?.level).toBe(0);
    expect(points.find((p) => Math.abs(p.at - 14.99) < 1e-6)?.level).toBeCloseTo(0.85);
    expect(points.every((p, i) => i === 0 || p.at >= points[i - 1].at)).toBe(true);
  });
});
