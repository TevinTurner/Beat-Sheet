import { describe, expect, it } from "vitest";
import {
  cleanName,
  liveBox,
  logoPath,
  logoProblem,
  nameFromFile,
  previewBox,
  readLayout,
  readPng,
  readSettings,
} from "./watermarks";

function png({ colour = 6, width = 2000, height = 880, trns = false } = {}): Uint8Array {
  const bytes: number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const chunk = (type: string, data: number[]) => [
    ...u32(data.length),
    ...[...type].map((c) => c.charCodeAt(0)),
    ...data,
    0,
    0,
    0,
    0,
  ];
  bytes.push(...chunk("IHDR", [...u32(width), ...u32(height), 8, colour, 0, 0, 0]));
  if (trns) bytes.push(...chunk("tRNS", [0, 0, 0, 0, 0, 0]));
  bytes.push(...chunk("IDAT", [1, 2, 3]));
  return new Uint8Array(bytes);
}

describe("readPng", () => {
  it("reads size and transparency", () => {
    expect(readPng(png())).toEqual({ width: 2000, height: 880, transparent: true });
    expect(readPng(png({ colour: 2 }))).toEqual({ width: 2000, height: 880, transparent: false });
    expect(readPng(png({ colour: 3, trns: true }))?.transparent).toBe(true);
  });
  it("refuses anything that isn't a PNG", () => {
    expect(readPng(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(0)]))).toBeNull();
    expect(readPng(new Uint8Array(4))).toBeNull();
  });
});

describe("logoProblem", () => {
  it("wants a see-through PNG of a usable size", () => {
    expect(logoProblem(readPng(png()))).toBeNull();
    expect(logoProblem(null)).toMatch(/PNG/);
    expect(logoProblem(readPng(png({ colour: 2 })))).toMatch(/see-through/);
    expect(logoProblem(readPng(png({ width: 120 })))).toMatch(/120 pixels/);
  });
});

describe("readSettings", () => {
  it("takes values in range and refuses others", () => {
    expect(readSettings({ size: 34, opacity: "38", placement: "centre" })).toEqual({
      ok: { size_pct: 34, opacity_pct: 38, placement: "centre" },
    });
    expect(readSettings({})).toEqual({ ok: {} });
    expect(readSettings({ size: 2 })).toHaveProperty("error");
    expect(readSettings({ opacity: 38.5 })).toHaveProperty("error");
    expect(readSettings({ placement: "everywhere" })).toHaveProperty("error");
  });
});

describe("names, paths and layouts", () => {
  it("cleans names", () => {
    expect(cleanName("  Full   logo ")).toBe("Full logo");
    expect(cleanName("")).toBeNull();
    expect(cleanName("x".repeat(61))).toBeNull();
  });
  it("keeps logos in the owner's folder under a fresh name", () => {
    const owner = "11111111-1111-4111-8111-111111111111";
    const id = "22222222-2222-4222-8222-222222222222";
    const path = logoPath(owner, id);
    expect(path).toMatch(new RegExp(`^${owner}/watermarks/${id}-[0-9a-z]{8}\\.png$`));
    expect(logoPath(owner, id)).not.toBe(path);
  });
  it("reads the worker's layout and ignores junk", () => {
    const layout = {
      box: { x: 0.2, y: 0.4, w: 0.34, h: 0.08 },
      faces: [{ x: 0.4, y: 0.2, w: 0.2, h: 0.1 }, "x"],
      width: 1080,
      height: 1920,
    };
    expect(readLayout(layout)?.faces).toHaveLength(1);
    expect(readLayout(layout)?.weights).toEqual([1]);
    expect(readLayout({ faces: [], width: 10, height: 10 })?.box).toBeNull();
    expect(readLayout({ box: "x" })).toBeNull();
    expect(readLayout(null)).toBeNull();
  });
});

describe("previewBox", () => {
  it("keeps the logo inside the safe area at the chosen size", () => {
    for (const p of ["action", "centre", "corner"] as const) {
      const b = previewBox(p, 34, 2000, 880);
      expect(b.w).toBeCloseTo(0.34);
      expect(b.x).toBeGreaterThanOrEqual(0.04 - 1e-9);
      expect(b.x + b.w).toBeLessThanOrEqual(0.82 + 1e-9);
      expect(b.y + b.h).toBeLessThanOrEqual(0.8 + 1e-9);
    }
    const corner = previewBox("corner", 34, 2000, 880);
    expect(corner.x).toBeCloseTo(0.04);
  });
});

describe("liveBox", () => {
  it("keeps a square still's corner logo inside the picture", () => {
    const layout = { box: null, faces: [], weights: [], width: 2048, height: 2048 };
    const b = liveBox(layout, "corner", 34, 2000, 883);
    expect(b.x).toBeCloseTo(0.05);
    expect(b.y + b.h).toBeCloseTo(0.95);
  });
  it("steers clear of a face", () => {
    const layout = {
      box: null,
      faces: [{ x: 0.446, y: 0.149, w: 0.107, h: 0.142 }],
      weights: [1],
      width: 2048,
      height: 2048,
    };
    const b = liveBox(layout, "action", 32, 2000, 883);
    const f = layout.faces[0];
    const apart = b.x + b.w < f.x || f.x + f.w < b.x || b.y + b.h < f.y || f.y + f.h < b.y;
    expect(apart).toBe(true);
  });
});

describe("nameFromFile", () => {
  it("turns a file name into a starting name", () => {
    expect(nameFromFile("small-hours_light.png")).toBe("Small hours light");
    expect(nameFromFile("logo.PNG")).toBe("Logo");
    expect(nameFromFile(".png")).toBe("Logo");
    expect(nameFromFile(`${"a".repeat(80)}.png`)).toHaveLength(60);
  });
});
