/**
 * Where the watermark goes: the same arithmetic as the worker's placement.py, so the station's live
 * preview matches the copy that gets made. placement.test.ts checks the two agree.
 */
import type { Box } from "./watermarks";

export type Placement = "action" | "centre" | "corner";
export type Weighted = [Box, number];

const FACE_PAD = 0.2;

const grown = (b: Box, by: number): Box => ({
  x: b.x - b.w * by,
  y: b.y - b.h * by,
  w: b.w * (1 + 2 * by),
  h: b.h * (1 + 2 * by),
});
function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
// Python's round(x, 3) for the comparisons that break ties (values here are never exact halves).
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function safeArea(width: number, height: number): Box {
  const [left, right, top, bottom] = height / width >= 1.5 ? [0.04, 0.18, 0.09, 0.2] : [0.05, 0.05, 0.05, 0.05];
  return { x: width * left, y: height * top, w: width * (1 - left - right), h: height * (1 - top - bottom) };
}

function logoSize(width: number, sizePct: number, logoW: number, logoH: number, area: Box): [number, number] {
  let w = Math.min((width * sizePct) / 100, area.w);
  let h = (w * logoH) / logoW;
  if (h > area.h) {
    h = area.h;
    w = (h * logoW) / logoH;
  }
  return [w, h];
}

function covered(box: Box, faces: Weighted[]): number {
  const area = box.w * box.h;
  return area ? faces.reduce((sum, [f, weight]) => sum + overlap(box, f) * weight, 0) / area : 0;
}

/** Picks the first candidate with the smallest score (like Python's min), comparing scores in order. */
function best<T>(items: T[], score: (t: T) => number[]): T {
  let pick = items[0];
  let top = score(pick);
  for (const item of items.slice(1)) {
    const s = score(item);
    for (let i = 0; i < s.length; i++) {
      if (s[i] < top[i]) {
        pick = item;
        top = s;
        break;
      }
      if (s[i] > top[i]) break;
    }
  }
  return pick;
}

/** The watermark's box in pixels. `faces` pairs each face box (pixels) with a weight from 0 to 1. */
export function place(
  width: number,
  height: number,
  logoW: number,
  logoH: number,
  faces: Weighted[],
  placement: Placement = "action",
  sizePct = 34,
): Box {
  const area = safeArea(width, height);
  const [w, h] = logoSize(width, sizePct, logoW, logoH, area);
  const padded: Weighted[] = faces.map(([f, weight]) => [grown(f, FACE_PAD), weight]);
  const diag = Math.hypot(width, height);

  if (placement === "corner") {
    const corners: [number, number][] = [
      [area.x, area.y + area.h - h],
      [area.x + area.w - w, area.y + area.h - h],
      [area.x, area.y],
      [area.x + area.w - w, area.y],
    ];
    const [x, y] = best(corners, ([x, y]) => [covered({ x, y, w, h }, padded)]);
    return { x, y, w, h };
  }

  if (placement === "centre") {
    const x = (width - w) / 2;
    const low = height / 3 - h / 2;
    const high = (2 * height) / 3 - h / 2;
    const ys = Array.from({ length: 25 }, (_, i) => low + ((high - low) * i) / 24);
    const y = best(ys, (y) => [round3(covered({ x, y, w, h }, padded)), Math.abs(y + h / 2 - height / 2)]);
    return { x, y, w, h };
  }

  let tx = width / 2;
  let ty = height * 0.6;
  if (faces.length) {
    const total = faces.reduce((sum, [, weight]) => sum + weight, 0) || 1;
    tx = faces.reduce((sum, [f, weight]) => sum + (f.x + f.w / 2) * weight, 0) / total;
    ty = faces.reduce((sum, [f, weight]) => sum + (f.y + f.h / 2) * weight, 0) / total;
  }
  const steps = 24;
  const grid: [number, number][] = [];
  for (let j = 0; j <= steps; j++)
    for (let i = 0; i <= steps; i++)
      grid.push([area.x + ((area.w - w) * i) / steps, area.y + ((area.h - h) * j) / steps]);
  const [x, y] = best(grid, ([x, y]) => {
    const box = { x, y, w, h };
    const near = Math.hypot(x + w / 2 - tx, y + h / 2 - ty) / diag;
    const edge = Math.max(0, Math.abs((y + h / 2) / height - 0.55) - 0.2);
    return [round3(covered(box, padded)), near + edge];
  });
  return { x, y, w, h };
}
