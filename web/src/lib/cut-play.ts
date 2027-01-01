/** Playing a cut on the beat sheet: which item is on at a moment, and how loud the song and clip are. */

import { itemSeconds, type CutFile, type Sound } from "./cuts";

/** The item playing `t` seconds into the cut, and how far into it; null once the cut is over. */
export function itemAt(cut: CutFile, t: number): { index: number; offset: number } | null {
  let start = 0;
  for (let i = 0; i < cut.items.length; i++) {
    const length = itemSeconds(cut.items[i]);
    if (t < start + length - 1e-6) return { index: i, offset: Math.max(0, t - start) };
    start += length;
  }
  return null;
}

/** The song's volume and whether the clip is heard, for one shot's sound. Without a song, the clip plays. */
export function mix(sound: Sound, hasSong: boolean): { song: number; clip: boolean } {
  if (!hasSong) return { song: 0, clip: true };
  if (sound === "clip") return { song: 0, clip: true };
  if (sound === "both") return { song: 0.45, clip: true };
  return { song: 1, clip: false };
}
