import { describe, expect, it } from "vitest";
import { itemAt, mix } from "./cut-play";
import type { CutFile } from "./cuts";

const cut: CutFile = {
  v: 1,
  songStart: 0.3,
  items: [
    { type: "shot", file: "v1", shot: "sh1", in: 2.138, out: 4.238, sound: "both" },
    { type: "card", length: 0.7 },
    { type: "shot", file: "v1", shot: "sh4", in: 9.935, out: 11.315, sound: "song" },
  ],
};

describe("playing a cut", () => {
  it("finds the item on at each moment", () => {
    expect(itemAt(cut, 0)).toEqual({ index: 0, offset: 0 });
    expect(itemAt(cut, 2.099)?.index).toBe(0);
    expect(itemAt(cut, 2.1)).toEqual({ index: 1, offset: 0 });
    expect(itemAt(cut, 3.0)?.index).toBe(2);
    expect(itemAt(cut, 3.0)?.offset).toBeCloseTo(0.2);
    expect(itemAt(cut, 4.18)).toBeNull();
  });

  it("mixes the song and the clip by each shot's sound", () => {
    expect(mix("song", true)).toEqual({ song: 1, clip: false });
    expect(mix("both", true)).toEqual({ song: 0.45, clip: true });
    expect(mix("clip", true)).toEqual({ song: 0, clip: true });
    expect(mix("song", false)).toEqual({ song: 0, clip: true });
  });
});
