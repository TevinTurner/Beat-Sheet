import { describe, expect, it } from "vitest";
import { niceTitle, readFountain, readHeading } from "./fountain";

// The studio's own example (script-writing guide), as a two-episode season.
const SEASON = `Title: Production No. 001 - Season 1
Credit: Written by
Author: Small Hours Pictures

# EPISODE 1: LATE

INT. LAUNDROMAT - NIGHT

Fluorescent hum. MARCUS (24) folds a shirt he's already folded twice.

JAY (25) drops into the plastic chair beside him. Doesn't say anything.

MARCUS
You're late.

JAY
You waited.

Marcus stops folding. Doesn't look up.

MARCUS
(quiet)
Dryer was still going.

A beat. The dryer is not going.

# EPISODE 2: THE POOL

INT. LOCKER ROOM - NIGHT (FLASHBACK - TWO YEARS EARLIER)

A younger JAY tapes his wrist.

MARCUS (V.O.)
I never told him.

BACK TO PRESENT:

Marcus stares at the lanyard.

EXT. ROOF - DAWN (DREAM)

JAY (O.S.)
You coming up?

CUT TO:

INT. POOL - NIGHT

MARCUS
(to himself)
Not yet.
(beat)
Not tonight.
`;

describe("readFountain", () => {
  const r = readFountain(SEASON);

  it("reads the title page and the season", () => {
    expect(r.title).toBe("Production No. 001 - Season 1");
    expect(r.season).toBe(1);
  });

  it("splits episodes at # EPISODE N: TITLE, with readable titles", () => {
    expect(r.episodes.map((e) => [e.number, e.title])).toEqual([
      [1, "Late"],
      [2, "The Pool"],
    ]);
    expect(r.warnings).toEqual([]);
  });

  it("finds scenes with their setting, place and time", () => {
    const s = r.episodes[0].scenes[0];
    expect(s).toMatchObject({
      id: "e1s1",
      heading: "INT. LAUNDROMAT - NIGHT",
      setting: "INT",
      location: "LAUNDROMAT",
      time: "NIGHT",
      marker: null,
    });
  });

  it("keeps who speaks, each line and its direction, and action paragraphs", () => {
    const lines = r.episodes[0].scenes[0].lines;
    expect(lines.map((l) => l.type)).toEqual([
      "action",
      "action",
      "dialogue",
      "dialogue",
      "action",
      "dialogue",
      "action",
    ]);
    expect(lines[2]).toMatchObject({
      id: "e1s1l3",
      speaker: "MARCUS",
      text: "You're late.",
      direction: null,
      offscreen: null,
    });
    expect(lines[5]).toMatchObject({ speaker: "MARCUS", direction: "quiet", text: "Dryer was still going." });
  });

  it("marks flashbacks with their note, and BACK TO PRESENT returns to the present", () => {
    const [flash, back, dream] = r.episodes[1].scenes;
    expect(flash).toMatchObject({ marker: "flashback", markerNote: "TWO YEARS EARLIER", location: "LOCKER ROOM" });
    expect(back).toMatchObject({ heading: "BACK TO PRESENT", marker: "present" });
    expect(back.lines[0]).toMatchObject({ type: "action", text: "Marcus stares at the lanyard." });
    expect(dream).toMatchObject({ marker: "dream", setting: "EXT", location: "ROOF", time: "DAWN" });
  });

  it("marks voice-over and off-screen lines, and keeps transitions", () => {
    const vo = r.episodes[1].scenes[0].lines[1];
    expect(vo).toMatchObject({ type: "dialogue", speaker: "MARCUS", offscreen: "V.O." });
    const dream = r.episodes[1].scenes[2].lines;
    expect(dream[0]).toMatchObject({ speaker: "JAY", offscreen: "O.S." });
    expect(dream[1]).toMatchObject({ type: "transition", text: "CUT TO:" });
  });

  it("splits a speech at each new direction", () => {
    const pool = r.episodes[1].scenes[3].lines;
    expect(pool.map((l) => (l.type === "dialogue" ? [l.direction, l.text] : null))).toEqual([
      ["to himself", "Not yet."],
      ["beat", "Not tonight."],
    ]);
  });

  it("counts characters, lines, flashbacks, dreams and voice-over", () => {
    expect(r.counts).toEqual({ episodes: 2, scenes: 5, lines: 7, flashbacks: 1, dreams: 1, offscreen: 2 });
    expect(r.characters[0]).toEqual({ name: "MARCUS", lines: 5, offscreen: 1, firstEpisode: 1 });
  });

  it("records which source lines each episode covers", () => {
    const [one, two] = r.episodes;
    expect(one.span[1]).toBe(two.span[0]);
    expect(SEASON.split("\n")[two.span[0]]).toBe("# EPISODE 2: THE POOL");
  });
});

describe("readFountain edge cases", () => {
  it("reads a script with no episode breaks as Episode 1, and says so", () => {
    const r = readFountain("INT. CAR - DAY\n\nANA\nHi.\n");
    expect(r.episodes).toHaveLength(1);
    expect(r.episodes[0].number).toBe(1);
    expect(r.warnings.join(" ")).toMatch(/No episode breaks/);
    expect(r.warnings.join(" ")).toMatch(/no title page/);
  });

  it("notes missing and repeated episodes, empty episodes, and a missing season", () => {
    const r = readFountain(
      "Title: Untitled\n\n# EPISODE 1: A\n\nINT. A - DAY\n\nHi.\n\n# EPISODE 3: C\n\nINT. C - DAY\n\nHi.\n\n# EPISODE 3: C AGAIN\n\n# EPISODE 4\n",
    );
    const w = r.warnings.join(" | ");
    expect(w).toMatch(/no Episode 2 between 1 and 3/);
    expect(w).toMatch(/Episode 3 appears twice/);
    expect(w).toMatch(/Episode 4 has no scenes yet/);
    expect(w).toMatch(/doesn't say which season/);
    expect(r.episodes.at(-1)).toMatchObject({ number: 4, title: null });
  });

  it("reads an episode break written without the #, with a note", () => {
    const r = readFountain("Title: X - Season 2\n\nEPISODE 1: START\n\nINT. A - DAY\n\nHi.\n");
    expect(r.season).toBe(2);
    expect(r.episodes[0]).toMatchObject({ number: 1, title: "Start" });
    expect(r.warnings[0]).toMatch(/read as an episode break/);
  });

  it("ignores notes, boneyard, other sections, synopses and page breaks, and handles Windows line endings", () => {
    const src =
      "\uFEFFTitle: X - Season 1\r\n\r\n# EPISODE 1: A\r\n\r\n## ACT ONE\r\n\r\n= She arrives.\r\n\r\n/* cut scene\r\nINT. GONE - DAY\r\n*/\r\n\r\nINT. KEPT - DAY [[check light]]\r\n\r\nShe waits.\r\n\r\n===\r\n";
    const r = readFountain(src);
    expect(r.episodes[0].scenes.map((s) => s.heading)).toEqual(["INT. KEPT - DAY"]);
    expect(r.episodes[0].scenes[0].lines).toEqual([{ id: "e1s1l1", type: "action", text: "She waits." }]);
  });

  it("accepts forced headings, forced cues and markers written as a dash part", () => {
    const r = readFountain(
      "# EPISODE 1\n\n.THE MEMORY - FLASHBACK\n\n@McQueen\nHello.\n\nINT. POOL - NIGHT - IMAGINED\n\nWater.\n",
    );
    const [a, b] = r.episodes[0].scenes;
    expect(a).toMatchObject({ heading: "THE MEMORY - FLASHBACK", marker: "flashback", location: "THE MEMORY" });
    expect(a.lines[0]).toMatchObject({ speaker: "McQueen", text: "Hello." });
    expect(b).toMatchObject({ marker: "imagined", time: "NIGHT", location: "POOL" });
  });

  it("doesn't treat a capitalised action line on its own as someone speaking", () => {
    const r = readFountain("# EPISODE 1\n\nINT. A - DAY\n\nBANG!\n\nShe jumps.\n");
    expect(r.episodes[0].scenes[0].lines.map((l) => l.type)).toEqual(["action", "action"]);
  });

  it("returns nothing, with a note, for an empty file", () => {
    const r = readFountain("   \n\n");
    expect(r.episodes).toEqual([]);
    expect(r.counts.scenes).toBe(0);
  });
});

describe("readHeading and niceTitle", () => {
  it("reads INT./EXT. headings and scene numbers", () => {
    expect(readHeading("INT./EXT. CAR - MOVING - NIGHT #12#")).toMatchObject({
      setting: "INT/EXT",
      location: "CAR - MOVING",
      time: "NIGHT",
    });
  });
  it("title-cases shouted titles only", () => {
    expect(niceTitle("LATE NIGHT AT THE POOL")).toBe("Late Night at the Pool");
    expect(niceTitle("The Kiss")).toBe("The Kiss");
  });
});
