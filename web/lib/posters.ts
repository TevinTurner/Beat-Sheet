"use client";

import type { PosterPlan, PosterTheme } from "./edl-schema";

/** The five posters, drawn in the browser from one key frame. No image model, no credits. */
export const POSTER_VARIANTS = [
  { id: "episode-a", label: "EPISODE POSTER · 2:3", w: 1080, h: 1620, badge: true, layout: "full" },
  { id: "episode-b", label: "EPISODE POSTER · 9:16 STORY", w: 1080, h: 1920, badge: true, layout: "band" },
  { id: "key-a", label: "SERIES KEY ART · 2:3", w: 1080, h: 1620, badge: false, layout: "centre" },
  { id: "key-b", label: "SERIES KEY ART · 16:9", w: 1920, h: 1080, badge: false, layout: "side" },
  { id: "feed", label: "INSTAGRAM FEED · 4:5", w: 1080, h: 1350, badge: false, layout: "feed" },
] as const;
export type PosterVariant = (typeof POSTER_VARIANTS)[number];

type Grade = {
  sat: number;
  contrast: number;
  bright: number;
  warm: number;
  mono: number;
  accent: string;
  grain: number;
};

/** Each theme's grade and accent colour. */
export const THEMES: Record<PosterTheme, Grade & { name: string }> = {
  bl_golden_hour: {
    name: "BL Golden Hour",
    sat: 1.12,
    contrast: 1.05,
    bright: 1.03,
    warm: 18,
    mono: 0,
    accent: "#F2C27B",
    grain: 0.02,
  },
  coming_of_age_35mm: {
    name: "Coming-of-Age 35mm",
    sat: 0.88,
    contrast: 0.94,
    bright: 1.02,
    warm: 10,
    mono: 0,
    accent: "#E8D9B5",
    grain: 0.06,
  },
  revenge_noir: {
    name: "Revenge Noir",
    sat: 1,
    contrast: 1.35,
    bright: 0.86,
    warm: 0,
    mono: 1,
    accent: "#E04F44",
    grain: 0.04,
  },
  luxury_ceo: {
    name: "Luxury CEO",
    sat: 0.8,
    contrast: 1.15,
    bright: 0.93,
    warm: 6,
    mono: 0,
    accent: "#C9A45C",
    grain: 0.015,
  },
  campus_autumn: {
    name: "Campus Autumn",
    sat: 1.15,
    contrast: 1.04,
    bright: 1,
    warm: 22,
    mono: 0,
    accent: "#D9822B",
    grain: 0.03,
  },
  romcom_pop: {
    name: "Rom-Com Pop",
    sat: 1.35,
    contrast: 1.03,
    bright: 1.07,
    warm: 4,
    mono: 0,
    accent: "#FF7A90",
    grain: 0.01,
  },
};

/** Grade pixels in place: saturation, contrast, brightness, warmth (red up, blue down), mono mix, grain. */
export function gradePixels(data: Uint8ClampedArray, g: Grade, seed = 7): void {
  let s = seed;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i]! / 255;
    let gr = data[i + 1]! / 255;
    let b = data[i + 2]! / 255;
    const l = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    r = l + (r - l) * g.sat;
    gr = l + (gr - l) * g.sat;
    b = l + (b - l) * g.sat;
    if (g.mono) {
      r = r + (l - r) * g.mono;
      gr = gr + (l - gr) * g.mono;
      b = b + (l - b) * g.mono;
    }
    r = (r - 0.5) * g.contrast + 0.5;
    gr = (gr - 0.5) * g.contrast + 0.5;
    b = (b - 0.5) * g.contrast + 0.5;
    const n = g.grain ? rand() * g.grain : 0;
    data[i] = (r * g.bright + g.warm / 255 + n) * 255;
    data[i + 1] = (gr * g.bright + g.warm / 510 + n) * 255;
    data[i + 2] = (b * g.bright - g.warm / 255 + n) * 255;
  }
}

function fontFamily(varName: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.body).getPropertyValue(varName).trim();
  return v || fallback;
}

/** Draw text with letter spacing (canvas letterSpacing isn't everywhere yet). */
function tracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
  align: "left" | "center" | "right",
) {
  const widths = [...text].map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, text.length - 1);
  let cx = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  const prev = ctx.textAlign;
  ctx.textAlign = "left";
  [...text].forEach((c, i) => {
    ctx.fillText(c, cx, y);
    cx += (widths[i] ?? 0) + spacing;
  });
  ctx.textAlign = prev;
  return total;
}

/** The biggest font size (up to `max`) at which every line of `text` fits in `width`. */
function fit(ctx: CanvasRenderingContext2D, lines: string[], font: (px: number) => string, width: number, max: number) {
  let px = max;
  for (; px > 12; px -= 2) {
    ctx.font = font(px);
    if (lines.every((l) => ctx.measureText(l).width <= width)) break;
  }
  return px;
}

/** Break a title into at most two balanced lines. */
function titleLines(title: string): string[] {
  const words = title.trim().split(/\s+/);
  if (words.length < 3 && title.length < 14) return [title.trim()];
  let best = [title.trim()];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const diff = Math.abs(a.length - b.length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = [a, b];
    }
  }
  return best;
}

/** Draw `src` to cover the rectangle, centred on its middle. */
function cover(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource & { width: number; height: number },
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const scale = Math.max(w / src.width, h / src.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, x, y, w, h);
}

/** Render one poster variant at full size. */
export function renderPoster(
  canvas: HTMLCanvasElement,
  frame: HTMLCanvasElement,
  plan: PosterPlan,
  variant: PosterVariant,
  stamp: HTMLImageElement | null,
): void {
  const { w, h } = variant;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const theme = THEMES[plan.themePreset];
  const serif = fontFamily("--font-instrument-serif", "Georgia, serif");
  const mono = fontFamily("--font-jetbrains-mono", "monospace");
  const u = Math.min(w, h) / 1080;

  ctx.fillStyle = "#0D0D0F";
  ctx.fillRect(0, 0, w, h);

  // The key frame, placed for the layout, then graded.
  const area =
    variant.layout === "band"
      ? { x: 0, y: 0, w, h: Math.round(h * 0.7) }
      : variant.layout === "side"
        ? { x: Math.round(w * 0.36), y: 0, w: Math.round(w * 0.64), h }
        : { x: 0, y: 0, w, h };
  cover(ctx, frame, area.x, area.y, area.w, area.h);
  const img = ctx.getImageData(area.x, area.y, area.w, area.h);
  gradePixels(img.data, theme);
  ctx.putImageData(img, area.x, area.y);

  // Shade where the type sits.
  const shade = (x0: number, y0: number, x1: number, y1: number, stops: [number, number][]) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [at, a] of stops) g.addColorStop(at, `rgba(8,8,10,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  if (variant.layout === "full" || variant.layout === "feed")
    shade(0, 0, 0, h, [
      [0, 0.35],
      [0.45, 0],
      [0.62, 0.15],
      [1, 0.92],
    ]);
  if (variant.layout === "centre")
    shade(0, 0, 0, h, [
      [0, 0.55],
      [0.3, 0.1],
      [0.55, 0.25],
      [1, 0.9],
    ]);
  if (variant.layout === "band")
    shade(0, h * 0.45, 0, h * 0.7, [
      [0, 0],
      [1, 1],
    ]);
  if (variant.layout === "side")
    shade(w * 0.3, 0, w * 0.55, 0, [
      [0, 1],
      [1, 0],
    ]);

  const lines = titleLines(plan.seriesTitle.toUpperCase());
  const tagline = plan.tagline.toUpperCase();
  ctx.fillStyle = "#F4F4F5";
  ctx.textBaseline = "alphabetic";

  const drawTitle = (cx: number, baseline: number, width: number, max: number, align: "left" | "center") => {
    const px = fit(ctx, lines, (p) => `400 ${p}px ${serif}`, width, max);
    ctx.font = `400 ${px}px ${serif}`;
    ctx.textAlign = align;
    const lh = px * 0.92;
    lines.forEach((l, i) => ctx.fillText(l, cx, baseline - (lines.length - 1 - i) * lh));
    return { px, top: baseline - lines.length * lh };
  };
  const drawTagline = (x: number, y: number, align: "left" | "center" | "right", size = 30) => {
    ctx.font = `500 ${size * u}px ${mono}`;
    ctx.fillStyle = "rgba(244,244,245,0.88)";
    tracked(ctx, tagline, x, y, size * u * 0.32, align);
    ctx.fillStyle = "#F4F4F5";
  };
  const drawBadge = (x: number, y: number) => {
    const text = plan.episodeBadge.toUpperCase();
    if (!text) return;
    ctx.font = `600 ${30 * u}px ${mono}`;
    const tw = ctx.measureText(text).width + text.length * 4 * u;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2 * u;
    ctx.strokeRect(x, y, tw + 36 * u, 56 * u);
    ctx.fillStyle = theme.accent;
    tracked(ctx, text, x + 18 * u, y + 38 * u, 4 * u, "left");
    ctx.fillStyle = "#F4F4F5";
  };
  const rule = (x: number, y: number, len: number) => {
    ctx.fillStyle = theme.accent;
    ctx.fillRect(x, y, len, 3 * u);
    ctx.fillStyle = "#F4F4F5";
  };

  const pad = 80 * u;
  if (variant.layout === "full") {
    const t = drawTitle(w / 2, h - 150 * u, w - pad * 2, 190 * u, "center");
    rule(w / 2 - 40 * u, t.top - 30 * u, 80 * u);
    drawTagline(w / 2, t.top - 70 * u, "center");
    if (variant.badge) drawBadge(pad, pad);
  } else if (variant.layout === "band") {
    const t = drawTitle(w / 2, h - 300 * u, w - pad * 2, 200 * u, "center");
    drawTagline(w / 2, t.top - 40 * u, "center");
    if (variant.badge) {
      ctx.font = `600 ${30 * u}px ${mono}`;
      const bw = ctx.measureText(plan.episodeBadge).width + 60 * u;
      drawBadge(w / 2 - bw / 2, h - 230 * u);
    }
  } else if (variant.layout === "centre") {
    drawTagline(w / 2, pad + 30 * u, "center", 28);
    const t = drawTitle(w / 2, h * 0.86, w - pad * 2, 210 * u, "center");
    rule(w / 2 - 40 * u, h * 0.86 + 44 * u, 80 * u);
    void t;
  } else if (variant.layout === "side") {
    const colW = w * 0.34;
    const t = drawTitle(pad, h / 2 + 60 * u, colW - pad, 170 * u, "left");
    rule(pad, t.top - 24 * u, 80 * u);
    ctx.font = `500 ${26 * u}px ${mono}`;
    wrapTracked(ctx, tagline, pad, h / 2 + 130 * u, colW - pad, 26 * u);
  } else {
    drawTagline(w - pad, pad + 24 * u, "right", 26);
    const t = drawTitle(pad, h - 110 * u, w - pad * 2, 170 * u, "left");
    rule(pad, t.top - 26 * u, 80 * u);
  }

  if (stamp) {
    const sw = 150 * u;
    const sh = (stamp.height / stamp.width) * sw;
    ctx.globalAlpha = 0.6;
    ctx.drawImage(stamp, w - sw - 40 * u, h - sh - 40 * u, sw, sh);
    ctx.globalAlpha = 1;
  }
}

function wrapTracked(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, size: number) {
  const words = text.split(" ");
  let line = "";
  let yy = y;
  ctx.fillStyle = "rgba(244,244,245,0.88)";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    const est = ctx.measureText(next).width + next.length * size * 0.32;
    if (est > width && line) {
      tracked(ctx, line, x, yy, size * 0.32, "left");
      line = word;
      yy += size * 1.7;
    } else line = next;
  }
  if (line) tracked(ctx, line, x, yy, size * 0.32, "left");
  ctx.fillStyle = "#F4F4F5";
}
