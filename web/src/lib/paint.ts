/**
 * Draws posters and collages on a canvas, in the browser. The small previews and the full-size files
 * come from the same code, so what's picked is what's saved. Browser only.
 */
import { bleed, coverCrop, COLLAGE_SIZES, focalPosition, readPolygon, boundsOf, type CollageSize, type Point } from "./collage";
import type { CollageVariation, Frame, Grade, PosterSize, PosterVariation, Recipe, Scrim } from "./key-art";
import { layoutPoster, placeMark, SIZE_INFO, type Mark, type Measure } from "./poster-layout";
import type { Box } from "./watermarks";

export type LoadedMark = Mark & { image: HTMLImageElement; opacity_pct: number };
/** CSS font-family for each role. */
export type Families = { title: string; tag: string };

// ---------------------------------------------------------------------------------------------
// Loading

const pictures = new Map<string, Promise<HTMLImageElement>>();

/** A private picture, readable by the canvas. Kept by `key`, since its signed address changes on every load. */
export function loadPicture(key: string, url: string): Promise<HTMLImageElement> {
  let found = pictures.get(key);
  if (!found) {
    found = new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => {
        pictures.delete(key);
        reject(new Error("A picture couldn't be loaded. Reload the page to try again."));
      };
      img.src = url;
    });
    pictures.set(key, found);
  }
  return found;
}

// ---------------------------------------------------------------------------------------------
// Film look

type Look = { lift: number; contrast: number; colour: number; shadows: [number, number, number]; lights: [number, number, number] };
/** Each grade: lifted blacks, contrast around the middle, colour strength, and a tint for shadows and highlights. */
const LOOKS: Record<Grade, Look> = {
  warm_amber_teal: { lift: 2, contrast: 1.06, colour: 1.06, shadows: [-7, 3, 9], lights: [10, 4, -8] },
  golden_halation: { lift: 6, contrast: 1.03, colour: 1.04, shadows: [5, 0, -4], lights: [16, 8, -12] },
  moody_noir: { lift: -3, contrast: 1.2, colour: 0.62, shadows: [-4, -1, 6], lights: [3, 2, 0] },
  muted_35mm_grain: { lift: 9, contrast: 0.95, colour: 0.74, shadows: [-1, 3, 3], lights: [5, 3, -3] },
};

/** Grades everything on the canvas in one pass, grain included, so separate pictures share one stock. */
function develop(ctx: CanvasRenderingContext2D, grade: Grade, grain: number, seed = 7): void {
  const { width: w, height: h } = ctx.canvas;
  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;
  const look = LOOKS[grade];
  // Grain keeps its size against the picture, so a preview and a full-size file look alike.
  const cell = Math.max(1, w / 900);
  const columns = Math.ceil(w / cell) + 1;
  const noise = new Float32Array(columns * (Math.ceil(h / cell) + 1));
  let n = seed;
  for (let i = 0; i < noise.length; i++) {
    n = (Math.imul(n ^ (n >>> 15), 2246822519) + 0x6d2b79f5) | 0;
    noise[i] = (((n ^ (n >>> 13)) >>> 0) / 4294967296 - 0.5) * 2;
  }
  for (let y = 0, i = 0; y < h; y++) {
    const row = Math.floor(y / cell) * columns;
    for (let x = 0; x < w; x++, i += 4) {
      const light = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
      const t = light / 255;
      // Strongest in the middle tones, as on film.
      const speck = noise[row + Math.floor(x / cell)] * grain * 255 * (0.35 + 2.6 * t * (1 - t));
      for (let c = 0; c < 3; c++) {
        const v = light + (px[i + c] - light) * look.colour;
        px[i + c] = (v - 128) * look.contrast + 128 + look.lift * (1 - t) + look.shadows[c] * (1 - t) + look.lights[c] * t + speck;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** The same gradients CSS would draw (scrimCss in key-art.ts). */
function shade(ctx: CanvasRenderingContext2D, s: Scrim): void {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  let fill: CanvasGradient;
  if (s.type === "linear") {
    const a = (s.angle * Math.PI) / 180;
    const half = (Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))) / 2;
    const [dx, dy] = [Math.sin(a) * half, -Math.cos(a) * half];
    fill = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
  } else {
    const [rx, ry] = [(s.w / 100) * w, (s.h / 100) * h];
    ctx.translate((s.x / 100) * w, (s.y / 100) * h);
    ctx.scale(1, ry / rx);
    fill = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  }
  for (const [at, rgb, alpha] of s.stops) fill.addColorStop(at / 100, `rgba(${rgb},${alpha})`);
  ctx.fillStyle = fill;
  const far = 4 * Math.max(w, h);
  if (s.type === "linear") ctx.fillRect(0, 0, w, h);
  else ctx.fillRect(-far, -far, far * 2, far * 2);
  ctx.restore();
}

function stamp(ctx: CanvasRenderingContext2D, mark: LoadedMark | null, w: number, h: number, keepOff: readonly Box[]): boolean {
  if (!mark) return true;
  const { box, clear } = placeMark(w, h, mark, keepOff);
  const k = ctx.canvas.width / w;
  ctx.save();
  ctx.globalAlpha = mark.opacity_pct / 100;
  ctx.drawImage(mark.image, box.x * k, box.y * k, box.w * k, box.h * k);
  ctx.restore();
  return clear;
}

function start(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

// ---------------------------------------------------------------------------------------------
// Posters

const TAG_TRACKING = 0.18;
const spaced = (ctx: CanvasRenderingContext2D, text: string, tracking: number, size: number) =>
  ctx.measureText(text).width + tracking * size * text.length;

/** Draws letter by letter when spaced out: not every browser's canvas has letter spacing. */
function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, tracking: number, align: "left" | "center") {
  const at = align === "center" ? x - (spaced(ctx, text, tracking, size) - tracking * size) / 2 : x;
  ctx.textAlign = "left";
  if (!tracking) {
    ctx.fillText(text, at, y);
    return;
  }
  let before = "";
  for (const letter of text) {
    ctx.fillText(letter, at + ctx.measureText(before).width + tracking * size * before.length, y);
    before += letter;
  }
}

/** Draws one poster at one size, `width` pixels wide. Says whether the words and watermark clear every face. */
export function paintPoster(
  canvas: HTMLCanvasElement,
  width: number,
  p: { poster: PosterVariation; recipe: Recipe; size: PosterSize; frame: Frame; image: HTMLImageElement; families: Families; mark: LoadedMark | null },
): { words: boolean; mark: boolean; stretch: number } {
  const { recipe, size } = p;
  const { w, h } = SIZE_INFO[size];
  const k = width / w;
  const ctx = start(canvas, width, h * k);
  const font = (role: "title" | "tag", px: number) => `${role === "tag" ? "600 " : ""}${px}px ${role === "title" ? p.families.title : p.families.tag}`;
  const measure: Measure = (text, px, role) => {
    ctx.font = font(role, px);
    return spaced(ctx, text, role === "title" ? recipe.tracking : TAG_TRACKING, px);
  };
  const box = layoutPoster(size, p.frame, recipe, { title: p.poster.titleText, tag: p.poster.subtitleOrEpisodeTag }, measure, p.mark ?? undefined);
  const pic = box.picture;
  ctx.fillStyle = recipe.ground;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(p.image, pic.sx, pic.sy, pic.sw, pic.sh, pic.dx * k, pic.dy * k, pic.dw * k, pic.dh * k);
  develop(ctx, recipe.grade, recipe.grain);
  if (box.beside) {
    // The picture melts into plain colour, which carries the words: no blur, and no face behind the title.
    const edge = pic.dx * k;
    ctx.fillStyle = recipe.ground;
    ctx.fillRect(0, 0, edge + 1, canvas.height);
    const melt = ctx.createLinearGradient(edge, 0, edge + pic.dw * k * 0.34, 0);
    melt.addColorStop(0, recipe.ground);
    melt.addColorStop(1, `${recipe.ground}00`);
    ctx.fillStyle = melt;
    ctx.fillRect(edge, 0, pic.dw * k, canvas.height);
  } else recipe.scrims.forEach((s) => shade(ctx, s));

  ctx.save();
  ctx.scale(k, k);
  ctx.fillStyle = recipe.ink;
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = box.title.size * 0.16 * k;
  ctx.font = font("title", box.title.size);
  box.title.lines.forEach((line, i) => write(ctx, line, box.x, box.title.baselines[i], box.title.size, recipe.tracking, box.align));
  if (box.tag) {
    ctx.font = font("tag", box.tag.size);
    ctx.globalAlpha = 0.88;
    write(ctx, box.tag.text, box.x, box.tag.baseline, box.tag.size, TAG_TRACKING, box.align);
  }
  if (box.rules) {
    ctx.globalAlpha = 0.7;
    for (const y of box.rules.ys) ctx.fillRect(box.rules.from, y, box.rules.to - box.rules.from, Math.max(1.5, 1 / k));
  }
  ctx.restore();
  return { words: box.clear, mark: stamp(ctx, p.mark, w, h, [...box.faces, box.words]), stretch: pic.dw / pic.sw };
}

// ---------------------------------------------------------------------------------------------
// Collages

export type Placed = { frame: Frame; image: HTMLImageElement };
const COLLAGE_GRAIN = 0.05;

/** One piece of a collage at one size: the box around its shape, and where its picture sits in that box. */
function piece(points: readonly Point[], frame: Frame, size: CollageSize) {
  const { w: W, h: H } = COLLAGE_SIZES[size];
  const grown = bleed(points);
  const b = boundsOf(grown);
  const box = { x: (b.x * W) / 100, y: (b.y * H) / 100, w: (b.w * W) / 100, h: (b.h * H) / 100 };
  return { grown, bounds: b, box, crop: coverCrop(frame, box.w, box.h, focalPosition(grown, frame, size)) };
}

/** A piece's box and its shape inside that box, for CSS clip-path. */
export function pieceStyle(clipPath: string, frame: Frame, size: CollageSize) {
  const { grown, bounds: b } = piece(readPolygon(clipPath)!, frame, size);
  const inside = grown.map(([x, y]) => `${(((x - b.x) / b.w) * 100).toFixed(3)}% ${(((y - b.y) / b.h) * 100).toFixed(3)}%`);
  return { left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, clipPath: `polygon(${inside.join(", ")})` };
}

/** How many times the collage's most enlarged picture is stretched at this size. */
export const collageStretch = (c: CollageVariation, frames: readonly Frame[], size: CollageSize) =>
  Math.max(...c.tiles.map((t, i) => piece(readPolygon(t.clipPathPolygonCss)!, frames[i], size).crop.scale));

/** Draws one piece's picture on its own canvas; the page clips it with CSS. */
export function paintPiece(canvas: HTMLCanvasElement, width: number, clipPath: string, { frame, image }: Placed, size: CollageSize, grade: Grade): void {
  const { box, crop } = piece(readPolygon(clipPath)!, frame, size);
  const k = width / COLLAGE_SIZES[size].w;
  const ctx = start(canvas, Math.max(1, box.w * k), Math.max(1, box.h * k));
  ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height);
  develop(ctx, grade, COLLAGE_GRAIN, 7 + Math.round(box.x + box.y));
}

/** Where the faces ended up, as boxes on the finished collage. */
export function collageFaces(c: CollageVariation, frames: readonly Frame[], size: CollageSize): Box[] {
  return c.tiles.flatMap((t, i) => {
    const { box, crop } = piece(readPolygon(t.clipPathPolygonCss)!, frames[i], size);
    return frames[i].faces.flatMap((f) => {
      const x0 = Math.max(box.x, box.x + (f.x * frames[i].width - crop.sx) * crop.scale);
      const y0 = Math.max(box.y, box.y + (f.y * frames[i].height - crop.sy) * crop.scale);
      const x1 = Math.min(box.x + box.w, box.x + ((f.x + f.w) * frames[i].width - crop.sx) * crop.scale);
      const y1 = Math.min(box.y + box.h, box.y + ((f.y + f.h) * frames[i].height - crop.sy) * crop.scale);
      return x1 > x0 && y1 > y0 ? [{ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }] : [];
    });
  });
}

/** The whole collage at full size, graded in one pass, with the watermark. */
export function paintCollage(canvas: HTMLCanvasElement, c: CollageVariation, placed: readonly Placed[], size: CollageSize, mark: LoadedMark | null): boolean {
  const { w, h } = COLLAGE_SIZES[size];
  const ctx = start(canvas, w, h);
  c.tiles.forEach((t, i) => {
    const { grown, box, crop } = piece(readPolygon(t.clipPathPolygonCss)!, placed[i].frame, size);
    ctx.save();
    ctx.beginPath();
    grown.forEach(([x, y], n) => (n ? ctx.lineTo((x * w) / 100, (y * h) / 100) : ctx.moveTo((x * w) / 100, (y * h) / 100)));
    ctx.clip();
    ctx.drawImage(placed[i].image, crop.sx, crop.sy, crop.sw, crop.sh, box.x, box.y, box.w, box.h);
    ctx.restore();
  });
  develop(ctx, c.unifiedLutGrade as Grade, COLLAGE_GRAIN);
  return stamp(ctx, mark, w, h, collageFaces(c, placed.map((p) => p.frame), size));
}

/** Saves a canvas as a JPEG on the computer. */
export async function saveCanvas(canvas: HTMLCanvasElement, name: string): Promise<void> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.93));
  if (!blob) throw new Error("The browser couldn't make the file. Try again.");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
