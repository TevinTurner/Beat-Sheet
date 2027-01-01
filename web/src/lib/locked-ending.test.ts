import { describe, expect, it } from "vitest";
import { endingProblems, inLockedEnding, stampVariant, type EndingMarkers } from "./locked-ending";

// Five 8-second shots, with the ending marked from 24 seconds (sh4 on).
const shots = [0, 8, 16, 24, 32].map((s) => ({ start: s, end: s + 8 }));
const markers: EndingMarkers = new Map([["v1", { shots, ending: 24 }]]);
const range = (shot: string | null, from: number, to: number) => ({ file: "v1", shot, in: from, out: to });

describe("the locked ending", () => {
  it("goes by where the ending starts, not by what a clip says", () => {
    expect(inLockedEnding(range("sh3", 16, 24), markers)).toEqual({ locked: false });
    expect(inLockedEnding(range("sh4", 24, 26), markers)).toEqual({ locked: true });
    expect(inLockedEnding(range("sh5", 32, 40), markers)).toEqual({ locked: true });
    expect(inLockedEnding(range(null, 20, 25), markers)).toEqual({ locked: true });
  });

  it("allows the part of a shot before the ending", () => {
    const mid: EndingMarkers = new Map([["v1", { shots, ending: 28 }]]);
    expect(inLockedEnding(range("sh4", 24, 28), mid)).toEqual({ locked: false });
    expect(inLockedEnding(range("sh4", 24, 28.2), mid)).toEqual({ locked: true });
  });

  it("refuses what it can't work out", () => {
    expect(inLockedEnding({ ...range("sh1", 0, 2), file: "other" }, markers)).toHaveProperty("error");
    expect(inLockedEnding(range("sh9", 0, 2), markers)).toHaveProperty("error");
    expect(inLockedEnding(range("sh0", 0, 2), markers)).toHaveProperty("error");
    expect(inLockedEnding(range("sh1", 0, NaN), markers)).toHaveProperty("error");
    // Saying "sh1" over the ending's seconds doesn't get it in.
    expect(inLockedEnding(range("sh1", 32, 40), markers)).toHaveProperty("error");
  });

  it("finds a saved cut's shots that the marker has since moved over", () => {
    const items = [
      { type: "shot" as const, ...range("sh1", 0, 2) },
      { type: "card" as const },
      { type: "shot" as const, ...range("sh4", 24, 26) },
    ];
    expect(endingProblems(items, markers)).toEqual(["Item 3 runs into the ending. Trim, swap or remove it."]);
    expect(endingProblems(items, new Map([["v1", { shots, ending: 32 }]]))).toEqual([]);
    expect(endingProblems(items, new Map())).toHaveLength(2);
  });
});

describe("stamping a variant", () => {
  const clip = (sourceShotId: string, inPointSec: number, outPointSec: number, over: object = {}) => ({
    type: "shot",
    clipId: sourceShotId,
    sourceVideoId: "v1",
    sourceShotId,
    inPointSec,
    outPointSec,
    shotScale: "wide",
    transitionIn: "hard_cut",
    eyelineDirection: "center_camera",
    hasSpokenDialogue: false,
    posterSafe: false,
    overlay: null,
    ...over,
  });
  const card = { type: "title_card", clipId: "t", durationSec: 3, text: "The Spare Key", stylePreset: "golden" };
  const variant = (clips: unknown[], over: object = {}) => ({
    variantId: "A_cold_open_hook",
    label: "A",
    format: "teaser_15s",
    totalDurationSec: 19,
    clips,
    audioTracks: [],
    ...over,
  });

  it("writes the flag itself, whether the AI said yes, no or nothing", () => {
    for (const said of [{}, { isLockedEnding: true }, { isLockedEnding: "no" }]) {
      const made = stampVariant(variant([clip("sh1", 0, 8, said), clip("sh2", 8, 16), card]), markers);
      expect("ok" in made && made.ok.clips.map((c) => (c.type === "shot" ? c.isLockedEnding : null))).toEqual([
        false,
        false,
        null,
      ]);
    }
  });

  it("refuses an ending the AI called safe", () => {
    const clips = [clip("sh1", 0, 8), clip("sh4", 24, 32, { isLockedEnding: false }), card];
    expect(stampVariant(variant(clips), markers)).toEqual({
      error: "clips.1.isLockedEnding: teaser_15s can't use the locked ending.",
    });
  });

  it("refuses clips it can't place, and things that aren't a cut", () => {
    expect(stampVariant(variant([clip("sh1", 32, 40), clip("sh2", 8, 16), card]), markers)).toEqual({
      error: "Clip 1 runs outside its shot.",
    });
    expect(stampVariant(variant([{ ...clip("sh4", 24, 32), type: "Shot" }, card]), markers)).toHaveProperty("error");
    for (const bad of [null, "cut", {}, { clips: [null] }]) expect(stampVariant(bad, markers)).toHaveProperty("error");
  });
});
