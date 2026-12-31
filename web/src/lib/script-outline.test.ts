import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { readFountain } from "./fountain";
import { matchEpisodes, outlineOf, scriptSeason } from "./script-outline";

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const SRC = `Title: Show - Season 2

# EPISODE 1: ONE

INT. A - DAY

ANA
Hi.

# EPISODE 2

INT. B - NIGHT (FLASHBACK)

BO (V.O.)
Then.
`;

describe("outlineOf", () => {
  const o = outlineOf(readFountain(SRC), SRC, sha);
  it("summarises each episode", () => {
    expect(o.season).toBe(2);
    expect(o.episodes.map(({ hash, ...e }) => (hash.length === 64 ? e : null))).toEqual([
      { number: 1, title: "One", scenes: 1, lines: 1, flashbacks: 0, dreams: 0, offscreen: 0 },
      { number: 2, title: null, scenes: 1, lines: 1, flashbacks: 1, dreams: 0, offscreen: 1 },
    ]);
  });
  it("keeps an episode's fingerprint when only another episode or spacing changes", () => {
    const edited = SRC.replace("Then.", "Back then.").replace("INT. A - DAY\n", "INT. A - DAY\n\n\n");
    const o2 = outlineOf(readFountain(edited), edited, sha);
    expect(o2.episodes[0].hash).toBe(o.episodes[0].hash);
    expect(o2.episodes[1].hash).not.toBe(o.episodes[1].hash);
  });
});

describe("matchEpisodes", () => {
  const o = outlineOf(readFountain(SRC), SRC, sha);
  const seasons = [
    { id: "s1", number: 1 },
    { id: "s2", number: 2 },
  ];
  it("matches by number in the season the title page names, and asks first", () => {
    const m = matchEpisodes(o, seasons, [
      { id: "x", season_id: "s1", number: 1, title: null },
      { id: "e1", season_id: "s2", number: 1, title: null },
    ]);
    expect(m.map((x) => [x.script.number, x.episodeId, x.state, x.fillTitle])).toEqual([
      [1, "e1", "ask", "One"],
      [2, null, "missing", null],
    ]);
  });
  it("stays confirmed for the same text, and asks again when it changed", () => {
    const m = matchEpisodes(o, seasons, [
      { id: "e1", season_id: "s2", number: 1, title: "Kept", script_confirmed_hash: o.episodes[0].hash },
      { id: "e2", season_id: "s2", number: 2, title: null, script_confirmed_hash: "0".repeat(64) },
    ]);
    expect(m.map((x) => [x.state, x.fillTitle])).toEqual([
      ["confirmed", null],
      ["changed", null],
    ]);
  });
  it("uses the only season when the title page names none, else Season 1", () => {
    expect(scriptSeason({ season: null }, [{ id: "a", number: 3 }])).toBe(3);
    expect(scriptSeason({ season: null }, seasons)).toBe(1);
    expect(scriptSeason({ season: null }, [])).toBe(1);
  });
});
