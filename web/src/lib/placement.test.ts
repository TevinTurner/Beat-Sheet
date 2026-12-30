import { describe, expect, it } from "vitest";
import fixture from "./placement.fixture.json";
import { place, type Placement } from "./placement";

// placement.fixture.json holds answers from the worker's placement.py for the same inputs,
// so the live preview in the station is the copy the worker will make.
describe("place matches the worker", () => {
  const [lw, lh] = fixture.logo;
  it.each(fixture.cases.map((c, i) => [i, c] as const))("case %i", (_, c) => {
    const faces = c.faces.map(
      ([x, y, w, h, weight]) => [{ x, y, w, h }, weight] as [{ x: number; y: number; w: number; h: number }, number],
    );
    const b = place(c.w, c.h, lw, lh, faces, c.placement as Placement, c.size);
    expect([b.x, b.y, b.w, b.h].map((n) => Math.round(n * 1000) / 1000)).toEqual(c.box);
  });
});
