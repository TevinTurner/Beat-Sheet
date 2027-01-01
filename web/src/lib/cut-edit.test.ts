import { describe, expect, it } from "vitest";
import {
  addCard,
  beatGrid,
  captionText,
  dropIndex,
  duplicate,
  move,
  nearestDownbeat,
  remove,
  setCardText,
  setSongMix,
  setSongStart,
  setSound,
  setText,
  shiftStart,
  snap,
  soundsForSong,
  split,
  swap,
  swapChoices,
  trim,
  unsafeItems,
  videoLengths,
  type PoolShot,
} from "./cut-edit";
import { checkCut, cutSeconds, FULL_SONG, songLevel, textWindow, type CutFile } from "./cuts";

const shot = (n: number, start: number, end: number, extra: Partial<PoolShot> = {}): PoolShot => ({
  id: `1.sh${n}`,
  file: "v1",
  shot: `sh${n}`,
  episode: 1,
  start,
  end,
  safe: true,
  why: null,
  action: `action ${n}`,
  characters: [],
  charge: n,
  line: null,
  ...extra,
});
const pool = [
  shot(1, 0, 6.375),
  shot(2, 6.375, 7.917),
  shot(3, 7.917, 9.875),
  shot(4, 9.875, 11.375),
  shot(5, 12.667, 15.166, { safe: false, why: "Held back as the ending (no shot notes yet)." }),
];
// Petrified: beats about 0.7 s apart from its first downbeat at 0.3 s.
const beats = [0.3, 1, 1.7, 2.4, 3.12, 3.8, 4.5, 5.2, 5.9, 6.58, 7.3, 7.98, 8.68, 9.38, 10.08];
const grid = beatGrid(beats, 0.3);
const cut: CutFile = {
  v: 1,
  songStart: 0.3,
  items: [
    { type: "shot", file: "v1", shot: "sh1", in: 2.138, out: 4.238, sound: "song" },
    { type: "shot", file: "v1", shot: "sh2", in: 6.446, out: 7.846, sound: "song" },
    { type: "shot", file: "v1", shot: "sh3", in: 8.196, out: 9.596, sound: "song" },
    { type: "shot", file: "v1", shot: "sh4", in: 9.935, out: 11.315, sound: "song" },
  ],
};
const onBeats = (c: CutFile) => {
  let t = 0;
  return c.items.every((it) => {
    t = Math.round((t + (it.type === "card" ? it.length : it.out - it.in)) * 1000) / 1000;
    return grid.some((g) => Math.abs(g - t) < 0.002);
  });
};

describe("the beat sheet's edits", () => {
  it("measures the beats from where the cut starts in the song", () => {
    expect(grid.slice(0, 4)).toEqual([0, 0.7, 1.4, 2.1]);
  });

  it("keeps the first cut as it is", () => {
    expect(onBeats(cut)).toBe(true);
    expect(snap(cut, pool, grid)).toEqual(cut);
  });

  it("keeps every cut on a beat after reordering, removing and swapping", () => {
    const moved = snap(move(cut, 3, 0), pool, grid);
    expect(moved.items.map((i) => (i.type === "shot" ? i.shot : ""))).toEqual(["sh4", "sh1", "sh2", "sh3"]);
    expect(onBeats(moved)).toBe(true);
    expect(onBeats(snap(remove(cut, 1), pool, grid))).toBe(true);
    const swapped = snap(swap(cut, 1, pool[0]), pool, grid);
    expect(onBeats(swapped)).toBe(true);
  });

  it("never runs a shot outside its own shot", () => {
    // sh2 is only 1.54 s long: swapping it into the 2.1 s opening shortens it to two beats.
    const swapped = snap(swap(cut, 0, pool[1]), pool, grid);
    const first = swapped.items[0];
    expect(first.type === "shot" && first.in >= 6.375 && first.out <= 7.917).toBe(true);
    expect(first.type === "shot" && Math.abs(first.out - first.in - 1.4) < 0.002).toBe(true);
    expect(unsafeItems(swapped, pool)).toEqual([]);
  });

  it("sets a shot's sound", () => {
    const c = setSound(cut, 2, "both");
    expect(c.items[2].type === "shot" && c.items[2].sound).toBe("both");
  });

  it("offers only safe shots not already in the cut, strongest first", () => {
    expect(swapChoices(remove(cut, 3), 0, pool).map((p) => p.shot)).toEqual(["sh4"]);
    expect(swapChoices(cut, 0, pool)).toEqual([]);
  });

  it("refuses held-back shots and ranges outside a shot", () => {
    const bad: CutFile = {
      ...cut,
      items: [
        { type: "shot", file: "v1", shot: "sh5", in: 13, out: 14, sound: "song" },
        { type: "shot", file: "v1", shot: "sh4", in: 10, out: 12.5, sound: "song" },
        { type: "shot", file: "v2", shot: "sh1", in: 0, out: 1, sound: "song" },
      ],
    };
    expect(unsafeItems(bad, pool)).toEqual([
      "Item 1 is held back: Held back as the ending (no shot notes yet).",
      "Item 2 runs outside its shot.",
      "Item 3 isn't one of this cut's shots.",
    ]);
  });

  it("works without a song", () => {
    const c = snap(swap(cut, 0, pool[1]), pool, []);
    expect(cutSeconds(c)).toBeLessThan(cutSeconds(cut));
    expect(videoLengths(pool)).toEqual({ v1: { duration: 15.166 } });
  });
});

describe("adjusting the song", () => {
  const downbeats = [0.3, 3.12, 5.9, 8.68, 11.46, 14.2];
  it("steps the start a bar at a time, inside the song", () => {
    expect(shiftStart(cut, downbeats, 1).songStart).toBe(3.12);
    expect(shiftStart(cut, downbeats, -1).songStart).toBe(0.3);
    expect(shiftStart(cut, downbeats, 99).songStart).toBe(14.2);
    expect(nearestDownbeat(downbeats, 6.2)).toBe(5.9);
  });

  it("keeps every cut on a beat after the start moves", () => {
    const moved = setSongStart(cut, 3.12);
    const newGrid = beatGrid([...beats, 10.78, 11.48, 12.18, 12.88, 13.56, 14.26, 14.96, 15.66, 16.36], 3.12);
    const snapped = snap(moved, pool, newGrid);
    let t = 0;
    for (const it of snapped.items) {
      t = Math.round((t + (it.type === "card" ? it.length : it.out - it.in)) * 1000) / 1000;
      expect(newGrid.some((g) => Math.abs(g - t) < 0.002)).toBe(true);
    }
  });

  it("stores the mix only when it isn't full volume without fades", () => {
    expect(setSongMix(cut, { volume: 1, fadeIn: 0, fadeOut: 0 }).song).toBeUndefined();
    expect(setSongMix(cut, { volume: 0.6, fadeIn: 1, fadeOut: 2 }).song).toEqual({
      volume: 0.6,
      fadeIn: 1,
      fadeOut: 2,
    });
  });

  it("fades the song in and out", () => {
    const m = { volume: 0.8, fadeIn: 1, fadeOut: 2 };
    expect(songLevel(m, 0, 6)).toBe(0);
    expect(songLevel(m, 0.5, 6)).toBeCloseTo(0.4);
    expect(songLevel(m, 3, 6)).toBeCloseTo(0.8);
    expect(songLevel(m, 5, 6)).toBeCloseTo(0.4);
    expect(songLevel(FULL_SONG, 3, 6)).toBe(1);
  });

  it("checks the mix before saving", () => {
    expect(checkCut({ ...cut, song: { volume: 2, fadeIn: 0, fadeOut: 0 } }, videoLengths(pool))).toEqual([
      "The song's volume isn't valid.",
    ]);
    expect(checkCut({ ...cut, song: { volume: 0.5, fadeIn: 1, fadeOut: 1 } }, videoLengths(pool))).toEqual([]);
  });
});

describe("text", () => {
  it("puts words on a shot and takes them off", () => {
    const c = setText(cut, 0, { text: "Episode 1", place: "top", caption: false, from: 0, to: null });
    expect(c.items[0].type === "shot" && c.items[0].text?.text).toBe("Episode 1");
    const off = setText(c, 0, { text: "   ", place: "top", caption: false, from: 0, to: null });
    expect(off.items[0].type === "shot" && "text" in off.items[0]).toBe(false);
  });

  it("sets a caption from the script's line, tidied", () => {
    expect(captionText("  Who keeps\n a key like this? ")).toEqual({
      text: "Who keeps a key like this?",
      place: "bottom",
      caption: true,
      from: 0,
      to: null,
    });
  });

  it("keeps words inside the shot when it gets shorter", () => {
    const c = setText(cut, 0, { text: "Now", place: "middle", caption: false, from: 1.2, to: 2.1 });
    // Swapping in sh2 (1.54 s long) trims the opening shot to two beats (1.4 s).
    const swapped = snap(swap(c, 0, pool[1]), pool, grid);
    const first = swapped.items[0];
    expect(first.type === "shot" && first.text).toEqual({
      text: "Now",
      place: "middle",
      caption: false,
      from: 1.2,
      to: 1.4,
    });
    expect(first.type === "shot" && textWindow(first)).toEqual({ from: 1.2, to: 1.4 });
    expect(checkCut(swapped, videoLengths(pool))).toEqual([]);
  });

  it("drops in a black card with words, stays on the beat, and checks it", () => {
    const c = snap(addCard(cut, 1, 1.4, "THIS FRIDAY"), pool, grid);
    expect(c.items[2]).toEqual({ type: "card", length: 1.4, text: "THIS FRIDAY" });
    expect(onBeats(c)).toBe(true);
    expect(setCardText(c, 2, "").items[2]).toEqual({ type: "card", length: 1.4 });
    expect(checkCut({ ...c, items: [{ type: "card", length: 1, text: "x".repeat(121) }] }, {})).toEqual([
      "Item 1: a card's words are up to 120 characters.",
    ]);
    expect(
      checkCut(
        { ...cut, items: [{ ...cut.items[0], text: { text: "Hi", place: "top", caption: false, from: 0, to: 9 } }] },
        videoLengths(pool),
      ),
    ).toEqual(["Item 1: its words show outside the shot."]);
  });
});

describe("editing on the timeline", () => {
  it("trims a shot's start and keeps its end when it snaps back to the beats", () => {
    // sh1 runs 2.138–4.238; drag its start later to 3.0 and snap holding the end.
    const trimmed = snap(trim(cut, 0, "in", 3.0, pool), pool, grid, { 0: "out" });
    const first = trimmed.items[0] as { in: number; out: number };
    expect(first.out).toBe(4.238);
    expect(first.in).toBeGreaterThan(2.138);
    expect(onBeats(trimmed)).toBe(true);
  });

  it("never trims past the part of the shot a promo may show", () => {
    const pushed = trim(cut, 3, "out", 99, pool).items[3] as { out: number };
    expect(pushed.out).toBe(11.375);
    const squeezed = trim(cut, 3, "in", 11.3, pool).items[3] as { in: number; out: number };
    expect(squeezed.out - squeezed.in).toBeCloseTo(0.2, 3);
  });

  it("splits a shot in two that play back to back, words staying where they start", () => {
    const worded = setText(cut, 0, { text: "EPISODE 1", place: "top", caption: false, from: 1.2, to: null });
    const parts = split(worded, 0, 1)!;
    expect(parts.items).toHaveLength(5);
    const [a, b] = parts.items as { in: number; out: number; text?: { from: number } }[];
    expect([a.in, a.out, b.in, b.out]).toEqual([2.138, 3.138, 3.138, 4.238]);
    expect(a.text).toBeUndefined();
    expect(b.text?.from).toBeCloseTo(0.2, 3);
    expect(unsafeItems(parts, pool)).toEqual([]);
    expect(split(cut, 0, 0.1)).toBeNull();
  });

  it("duplicates an item right after itself", () => {
    const twice = duplicate(cut, 1)!;
    expect(twice.items.map((it) => (it.type === "shot" ? it.shot : "card"))).toEqual([
      "sh1",
      "sh2",
      "sh2",
      "sh3",
      "sh4",
    ]);
  });

  it("works out where a dragged item lands from the pointer", () => {
    // Items are 2.1, 1.4, 1.4, 1.38 s long; dragging the first past the middle of the third puts it third.
    expect(dropIndex(cut, 0, 4.5)).toBe(2);
    expect(dropIndex(cut, 3, 0.2)).toBe(0);
    expect(dropIndex(cut, 1, 2.5)).toBe(1);
  });

  it("puts a cut made without a song onto the song once one is added", () => {
    const silent: CutFile = { ...cut, items: cut.items.map((it) => ({ ...it, sound: "clip" as const })) };
    const lined = pool.map((p) => (p.shot === "sh2" ? { ...p, line: "Who keeps a key like this?" } : p));
    const heard = soundsForSong(silent, lined)!;
    expect(heard.items.map((it) => (it.type === "shot" ? it.sound : ""))).toEqual(["song", "both", "song", "song"]);
    expect(soundsForSong(cut, pool)).toBeNull();
  });
});
