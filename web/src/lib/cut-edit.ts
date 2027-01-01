/**
 * Editing a cut on the beat sheet: swap, reorder, remove, set the sound, all pure functions on the
 * cut file. After every change the cut is snapped back onto the song's beats, so every cut point
 * still lands on a beat. Only shots the worker marked safe (the cut's pool) can go in, and every
 * saved version is checked against the pool on the server too.
 */

import {
  MAX_CARD_SECONDS,
  MAX_ITEMS,
  MAX_TEXT,
  MIN_ITEM_SECONDS,
  type CutFile,
  type CutItem,
  type ShotItem,
  type ShotText,
  type SongMix,
  type Sound,
} from "./cuts";

/** One shot the cut can use, as the worker saved it (worker/beat_sheet_worker/first_cut.py). */
export type PoolShot = {
  id: string;
  file: string;
  shot: string;
  episode: number;
  start: number;
  end: number;
  safe: boolean;
  why: string | null;
  action: string;
  characters: string[];
  charge: number | null;
  line: string | null;
};

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const key = (file: string, shot: string | null) => `${file}:${shot}`;

/** The song's beats from where the cut starts in it, measured from the cut's start. */
export function beatGrid(beats: number[] | null | undefined, songStart: number): number[] {
  return (beats ?? [])
    .filter((b) => b >= songStart - 0.001)
    .sort((a, b) => a - b)
    .map((b) => r3(b - songStart));
}

export function poolIndex(pool: PoolShot[]): Map<string, PoolShot> {
  return new Map(pool.map((p) => [key(p.file, p.shot), p]));
}

/** The pool shot an item comes from, if any. */
export function sourceOf(item: CutItem, index: Map<string, PoolShot>): PoolShot | undefined {
  return item.type === "shot" ? index.get(key(item.file, item.shot)) : undefined;
}

function nearest(grid: number[], t: number): number {
  let best = 0;
  for (let i = 1; i < grid.length; i++) if (Math.abs(grid[i] - t) < Math.abs(grid[best] - t)) best = i;
  return best;
}

/**
 * Puts every cut point back on a beat: each item keeps about the same number of beats it had,
 * no more than its shot holds, centred where it was. Without a song, items just stay inside their shots.
 */
/** Which end of an item stays put when snapping changes its length (a trimmed edge moves, the other holds). */
export type Anchor = "in" | "out";

export function snap(cut: CutFile, pool: PoolShot[], grid: number[], anchors: Record<number, Anchor> = {}): CutFile {
  const index = poolIndex(pool);
  const items: CutItem[] = [];
  let t = 0;
  for (const [i, item] of cut.items.entries()) {
    const want = item.type === "card" ? item.length : item.out - item.in;
    const src = sourceOf(item, index);
    const span = item.type === "card" ? Infinity : src ? src.end - src.start : item.out - item.in;
    let length = Math.min(want, span);
    if (grid.length > 1) {
      const k = nearest(grid, t);
      let n = 1;
      let bestGap = Infinity;
      for (let m = 1; k + m < grid.length; m++) {
        const len = grid[k + m] - grid[k];
        if (len > span + 1e-6) break;
        if (Math.abs(len - want) < bestGap) {
          bestGap = Math.abs(len - want);
          n = m;
        }
      }
      if (k + n < grid.length && grid[k + n] - grid[k] <= span + 1e-6) length = grid[k + n] - grid[k];
    }
    length = r3(length);
    if (item.type === "card") {
      items.push({ ...item, length });
    } else {
      const lo = src ? src.start : item.in;
      const hi = src ? src.end : item.out;
      const mid = (item.in + item.out) / 2;
      const from = anchors[i] === "in" ? item.in : anchors[i] === "out" ? item.out - length : mid - length / 2;
      const cutIn = r3(Math.min(Math.max(lo, from), hi - length));
      const out = r3(Math.min(hi, cutIn + length));
      items.push(fitText({ ...item, in: cutIn, out }));
    }
    t = r3(t + length);
  }
  return { ...cut, items };
}

export function move(cut: CutFile, from: number, to: number): CutFile {
  if (from === to || from < 0 || to < 0 || from >= cut.items.length || to >= cut.items.length) return cut;
  const items = [...cut.items];
  const [it] = items.splice(from, 1);
  items.splice(to, 0, it);
  return { ...cut, items };
}

/**
 * Drags one edge of an item: a shot's start ("in") or end ("out") to `to` seconds of its episode,
 * kept inside the part of its shot a promo may show and at least MIN_ITEM_SECONDS long; a card's end
 * sets its length. Snap with the other edge as the anchor afterwards.
 */
export function trim(cut: CutFile, at: number, edge: Anchor, to: number, pool: PoolShot[]): CutFile {
  const item = cut.items[at];
  if (!item) return cut;
  const items = [...cut.items];
  if (item.type === "card") {
    if (edge === "in") return cut;
    items[at] = { ...item, length: r3(Math.min(MAX_CARD_SECONDS, Math.max(MIN_ITEM_SECONDS, to))) };
    return { ...cut, items };
  }
  const src = sourceOf(item, poolIndex(pool));
  const lo = src ? src.start : item.in;
  const hi = src ? src.end : item.out;
  const next =
    edge === "in"
      ? { ...item, in: r3(Math.min(Math.max(lo, to), item.out - MIN_ITEM_SECONDS)) }
      : { ...item, out: r3(Math.max(Math.min(hi, to), item.in + MIN_ITEM_SECONDS)) };
  items[at] = fitText(next);
  return { ...cut, items };
}

/**
 * Splits an item `offset` seconds in, into two that play one after the other. Words stay with the
 * part they start in. Null when either part would be too short to see.
 */
export function split(cut: CutFile, at: number, offset: number): CutFile | null {
  const item = cut.items[at];
  if (!item) return null;
  const length = item.type === "card" ? item.length : item.out - item.in;
  if (offset < MIN_ITEM_SECONDS - 1e-6 || length - offset < MIN_ITEM_SECONDS - 1e-6) return null;
  let a: CutItem, b: CutItem;
  if (item.type === "card") {
    a = { ...item, length: r3(offset) };
    b = { ...item, length: r3(length - offset), text: "" };
  } else {
    const cutAt = r3(item.in + offset);
    const textFirst = !item.text || item.text.from < offset;
    const first: ShotItem = { ...item, out: cutAt, text: textFirst ? item.text : undefined };
    const second: ShotItem = {
      ...item,
      in: cutAt,
      text:
        !textFirst && item.text
          ? {
              ...item.text,
              from: r3(item.text.from - offset),
              to: item.text.to === null ? null : r3(item.text.to - offset),
            }
          : undefined,
    };
    if (!first.text) delete first.text;
    if (!second.text) delete second.text;
    a = fitText(first);
    b = fitText(second);
  }
  const items = [...cut.items];
  items.splice(at, 1, a, b);
  return items.length > MAX_ITEMS ? null : { ...cut, items };
}

/** A copy of an item, right after it. */
export function duplicate(cut: CutFile, at: number): CutFile | null {
  const item = cut.items[at];
  if (!item || cut.items.length >= MAX_ITEMS) return null;
  const items = [...cut.items];
  items.splice(at + 1, 0, structuredClone(item));
  return { ...cut, items };
}

/**
 * Where an item dragged along the timeline lands: the index it takes, from where the pointer is in
 * the cut (`t` seconds) against the middle of every other item.
 */
export function dropIndex(cut: CutFile, from: number, t: number): number {
  let start = 0;
  let to = 0;
  cut.items.forEach((it, i) => {
    const length = it.type === "card" ? it.length : it.out - it.in;
    if (i !== from && t > start + length / 2) to = i > from ? i : i + 1;
    start += length;
  });
  return Math.min(Math.max(0, to), cut.items.length - 1);
}

/**
 * A cut made before it had a song has every shot on its own sound, so the song would never be heard.
 * When a song is added, shots on "clip" go to the song (or song and clip where a line is spoken).
 * Null when nothing needs to change.
 */
export function soundsForSong(cut: CutFile, pool: PoolShot[]): CutFile | null {
  const shots = cut.items.filter((it): it is ShotItem => it.type === "shot");
  if (!shots.length || shots.some((it) => it.sound !== "clip")) return null;
  const index = poolIndex(pool);
  return {
    ...cut,
    items: cut.items.map((it) =>
      it.type === "shot" ? { ...it, sound: sourceOf(it, index)?.line ? ("both" as const) : ("song" as const) } : it,
    ),
  };
}

export function remove(cut: CutFile, at: number): CutFile {
  return { ...cut, items: cut.items.filter((_, i) => i !== at) };
}

export function setSound(cut: CutFile, at: number, sound: Sound): CutFile {
  return {
    ...cut,
    items: cut.items.map((it, i) => (i === at && it.type === "shot" ? { ...it, sound } : it)),
  };
}

/** Puts another shot in an item's place, about the same length, centred in the new shot. */
export function swap(cut: CutFile, at: number, shot: PoolShot): CutFile {
  return {
    ...cut,
    items: cut.items.map((it, i) => {
      if (i !== at || it.type !== "shot") return it;
      const length = Math.min(it.out - it.in, shot.end - shot.start);
      const cutIn = r3(shot.start + (shot.end - shot.start - length) / 2);
      const next: ShotItem = { ...it, file: shot.file, shot: shot.shot, in: cutIn, out: r3(cutIn + length) };
      return next;
    }),
  };
}

/** Shots the item could swap to: safe, long enough, not already in the cut, the strongest first. */
export function swapChoices(cut: CutFile, at: number, pool: PoolShot[]): PoolShot[] {
  const used = new Set(cut.items.flatMap((it) => (it.type === "shot" ? [key(it.file, it.shot)] : [])));
  const here = cut.items[at];
  return pool
    .filter((p) => p.safe && p.end - p.start >= MIN_ITEM_SECONDS && !used.has(key(p.file, p.shot)))
    .filter((p) => !(here?.type === "shot" && key(here.file, here.shot) === key(p.file, p.shot)))
    .sort((a, b) => (b.charge ?? 0) - (a.charge ?? 0) || a.episode - b.episode || a.start - b.start);
}

/** Every shot item must sit inside a shot the pool marks safe. Returns the problems in plain words. */
export function unsafeItems(cut: CutFile, pool: PoolShot[]): string[] {
  const index = poolIndex(pool);
  const out: string[] = [];
  cut.items.forEach((it, i) => {
    if (it.type !== "shot") return;
    const p = index.get(key(it.file, it.shot));
    if (!p) out.push(`Item ${i + 1} isn't one of this cut's shots.`);
    else if (!p.safe) out.push(`Item ${i + 1} is held back: ${p.why ?? "it gives something away"}`);
    else if (it.in < p.start - 0.05 || it.out > p.end + 0.05) out.push(`Item ${i + 1} runs outside its shot.`);
  });
  return out;
}

/** Each file's length, from the pool (which covers every shot of each video). */
export function videoLengths(pool: PoolShot[]): Record<string, { duration: number }> {
  const out: Record<string, { duration: number }> = {};
  for (const p of pool) out[p.file] = { duration: Math.max(out[p.file]?.duration ?? 0, p.end) };
  return out;
}

/** The downbeat nearest `t` in the song, or `t` itself when there are none. */
export function nearestDownbeat(downbeats: number[], t: number): number {
  if (!downbeats.length) return t;
  return downbeats.reduce((best, d) => (Math.abs(d - t) < Math.abs(best - t) ? d : best), downbeats[0]);
}

/** Starts the cut `bars` downbeats later (or earlier, when negative) in the song, kept inside it. */
export function shiftStart(cut: CutFile, downbeats: number[], bars: number): CutFile {
  if (!downbeats.length) return cut;
  const sorted = [...downbeats].sort((a, b) => a - b);
  const here = sorted.indexOf(nearestDownbeat(sorted, cut.songStart));
  const next = Math.max(0, Math.min(sorted.length - 1, here + bars));
  return { ...cut, songStart: sorted[next] };
}

export function setSongStart(cut: CutFile, songStart: number): CutFile {
  return { ...cut, songStart: r3(Math.max(0, songStart)) };
}

export function setSongMix(cut: CutFile, mix: SongMix): CutFile {
  const full = mix.volume === 1 && mix.fadeIn === 0 && mix.fadeOut === 0;
  if (full) {
    const { song: _drop, ...rest } = cut;
    void _drop;
    return rest;
  }
  return { ...cut, song: mix };
}

/** Keeps a shot's words inside it after it's trimmed: a window past its new end moves back in. */
function fitText(item: ShotItem): ShotItem {
  if (!item.text) return item;
  const length = r3(item.out - item.in);
  const from = Math.min(item.text.from, Math.max(0, length - MIN_ITEM_SECONDS));
  const to = item.text.to === null ? null : Math.min(Math.max(item.text.to, from), length);
  return { ...item, text: { ...item.text, from: r3(from), to: to === null ? null : r3(to) } };
}

/** Sets a shot's words, or takes them off (null or only spaces). */
export function setText(cut: CutFile, at: number, text: ShotText | null): CutFile {
  return {
    ...cut,
    items: cut.items.map((it, i) => {
      if (i !== at || it.type !== "shot") return it;
      if (!text || !text.text.trim()) {
        const { text: _drop, ...rest } = it;
        void _drop;
        return rest;
      }
      return fitText({ ...it, text: { ...text, text: text.text.slice(0, MAX_TEXT) } });
    }),
  };
}

/** A caption from the dialogue: the shot's own line, set at the bottom for the whole shot. */
export function captionText(line: string): ShotText {
  return {
    text: line.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT),
    place: "bottom",
    caption: true,
    from: 0,
    to: null,
  };
}

/** Drops a black card in after item `after` (-1: at the start). */
export function addCard(cut: CutFile, after: number, length = 1.4, text = ""): CutFile {
  const card: CutItem = {
    type: "card",
    length: Math.min(MAX_CARD_SECONDS, Math.max(MIN_ITEM_SECONDS, length)),
    ...(text.trim() ? { text: text.slice(0, MAX_TEXT) } : {}),
  };
  const items = [...cut.items];
  items.splice(after + 1, 0, card);
  return { ...cut, items };
}

export function setCardText(cut: CutFile, at: number, text: string): CutFile {
  return {
    ...cut,
    items: cut.items.map((it, i) => {
      if (i !== at || it.type !== "card") return it;
      if (!text.trim()) return { type: "card", length: it.length };
      return { ...it, text: text.slice(0, MAX_TEXT) };
    }),
  };
}

/** Makes a card about `beats` beats long, where there's a song; otherwise a set length. */
export function setCardLength(cut: CutFile, at: number, length: number): CutFile {
  return {
    ...cut,
    items: cut.items.map((it, i) =>
      i === at && it.type === "card"
        ? { ...it, length: Math.min(MAX_CARD_SECONDS, Math.max(MIN_ITEM_SECONDS, r3(length))) }
        : it,
    ),
  };
}
