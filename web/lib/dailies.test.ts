import { describe, expect, it } from "vitest";
import { clock, sessionSnapshot, stampFor, type DailiesItem } from "./dailies";

const item = (id: string, kind: DailiesItem["kind"], duration: number | null = null): DailiesItem => ({
  id,
  name: `${id}.x`,
  kind,
  mime: "x",
  size: 1,
  url: `blob:${id}`,
  file: new File([], `${id}.x`),
  duration,
  thumbnail: null,
  width: null,
  height: null,
  status: "ready",
});

describe("dailies", () => {
  it("reads durations as mm:ss", () => {
    expect(clock(14.9)).toBe("00:14");
    expect(clock(65)).toBe("01:05");
    expect(clock(3725)).toBe("1:02:05");
    expect(clock(null)).toBe("--:--");
    expect(clock(Number.NaN)).toBe("--:--");
  });

  it("stamps each frame like a contact sheet", () => {
    const a = item("a", "video", 14);
    const b = item("b", "audio", 65);
    const c = item("c", "video", 3);
    const d = item("d", "image");
    const all = [a, b, c, d];
    expect(stampFor(a, all)).toBe("CLIP 01 • VIDEO [00:14]");
    expect(stampFor(c, all)).toBe("CLIP 02 • VIDEO [00:03]");
    expect(stampFor(b, all)).toBe("SCORE • AUDIO [01:05]");
    expect(stampFor(d, all)).toBe("STAMP • WATERMARK");
    const two = [...all, item("e", "audio", 10)];
    expect(stampFor(two[4]!, two)).toBe("SCORE 02 • AUDIO [00:10]");
  });

  it("hands the next step a description of the files, never the media", () => {
    const snap = sessionSnapshot([item("a", "video", 14)], {
      aspectRatio: "9:16",
      cutFormat: "Scene Cut",
      genre: "Revenge",
      directorNote: "",
    });
    expect(JSON.stringify(snap)).not.toContain("blob:");
    expect(snap.items[0]).toMatchObject({ name: "a.x", kind: "video", duration: 14 });
  });
});
