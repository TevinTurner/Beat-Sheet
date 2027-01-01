"use client";

import { useEffect, useState } from "react";

/** Peaks per second of song: enough to draw at the timeline's closest zoom. */
export const PEAKS_PER_SECOND = 50;

/**
 * The song's loudness, as peaks from 0 to 1 at PEAKS_PER_SECOND, worked out once in the browser from
 * the song's signed address. Null while it loads, or if the browser can't decode it (the timeline
 * then shows the beats alone).
 */
export function useWaveform(url: string | null): Float32Array | null {
  const [peaks, setPeaks] = useState<{ url: string; data: Float32Array } | null>(null);

  useEffect(() => {
    if (!url) return;
    let gone = false;
    const Ctx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => ctx.decodeAudioData(buf))
      .then((audio) => {
        if (gone) return;
        const data = peaksOf(audio);
        setPeaks({ url, data });
      })
      .catch(() => {})
      .finally(() => ctx.close().catch(() => {}));
    return () => {
      gone = true;
    };
  }, [url]);

  return peaks && peaks.url === url ? peaks.data : null;
}

function peaksOf(audio: AudioBuffer): Float32Array {
  const size = Math.max(1, Math.floor(audio.sampleRate / PEAKS_PER_SECOND));
  const count = Math.ceil(audio.length / size);
  const out = new Float32Array(count);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const ch = audio.getChannelData(c);
    for (let i = 0; i < count; i++) {
      let max = 0;
      const end = Math.min(ch.length, (i + 1) * size);
      for (let j = i * size; j < end; j += 4) {
        const v = Math.abs(ch[j]);
        if (v > max) max = v;
      }
      if (max > out[i]) out[i] = max;
    }
  }
  let top = 0;
  for (const v of out) if (v > top) top = v;
  if (top > 0) for (let i = 0; i < count; i++) out[i] /= top;
  return out;
}

/** The peaks under `seconds` of the cut from `start` in the song, as `bars` heights from 0 to 1. */
export function waveSlice(peaks: Float32Array, start: number, seconds: number, bars: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const a = Math.floor((start + (i / bars) * seconds) * PEAKS_PER_SECOND);
    const b = Math.max(a + 1, Math.floor((start + ((i + 1) / bars) * seconds) * PEAKS_PER_SECOND));
    let max = 0;
    for (let j = a; j < b && j < peaks.length; j++) if (peaks[j] > max) max = peaks[j];
    out.push(max);
  }
  return out;
}
