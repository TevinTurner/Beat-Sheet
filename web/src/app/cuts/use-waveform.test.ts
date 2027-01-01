import { describe, expect, it } from "vitest";
import { PEAKS_PER_SECOND, waveSlice } from "./use-waveform";

describe("waveSlice", () => {
  it("takes the loudest peak in each bar of the window", () => {
    const peaks = new Float32Array(PEAKS_PER_SECOND * 4);
    peaks[PEAKS_PER_SECOND * 2 + 3] = 0.8; // 2.06 s into the song
    const bars = waveSlice(peaks, 2, 2, 4); // the cut starts 2 s in, runs 2 s, drawn as 4 bars
    expect(bars).toEqual([0.800000011920929, 0, 0, 0]);
  });

  it("reads past the song's end as silence", () => {
    expect(waveSlice(new Float32Array(10).fill(1), 0, 10, 2)).toEqual([1, 0]);
  });
});
