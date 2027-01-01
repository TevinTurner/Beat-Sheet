import { describe, expect, it } from "vitest";
import {
  beatGrid,
  encodeWav,
  estimateTempo,
  onsetEnvelope,
  overallRms,
  pickPeaks,
  rmsEnvelope,
  SILENCE_RMS,
} from "./audio-dsp";

const RATE = 8000;

/** Clicks: short noise bursts every `period` seconds. */
function clicks(seconds: number, period: number, offset = 0): Float32Array {
  const out = new Float32Array(seconds * RATE);
  for (let t = offset; t < seconds; t += period) {
    const start = Math.round(t * RATE);
    for (let i = 0; i < 200 && start + i < out.length; i++) out[start + i] = Math.sin(i) * 0.8 * (1 - i / 200);
  }
  return out;
}

describe("audio reading", () => {
  it("finds the loud moments", () => {
    const s = new Float32Array(10 * RATE).fill(0.001);
    for (const at of [2, 6.5])
      for (let i = 0; i < RATE * 0.3; i++) s[Math.round(at * RATE) + i] = 0.6 * Math.sin(i / 3);
    const peaks = pickPeaks(rmsEnvelope(s, RATE, 0.05), 0.05);
    expect(peaks).toHaveLength(2);
    expect(peaks[0]).toBeGreaterThan(1.9);
    expect(peaks[0]).toBeLessThan(2.4);
    expect(peaks[1]).toBeGreaterThan(6.4);
    expect(peaks[1]).toBeLessThan(6.9);
  });

  it("hears 120 BPM and lays a grid on the clicks", () => {
    const s = clicks(20, 0.5, 0.25);
    const onsets = onsetEnvelope(rmsEnvelope(s, RATE, 0.05));
    const bpm = estimateTempo(onsets, 0.05);
    expect(bpm).not.toBeNull();
    expect(Math.abs((bpm ?? 0) - 120)).toBeLessThan(3);
    const beats = beatGrid(onsets, 0.05, bpm ?? 120);
    expect(Math.abs((beats[0] ?? 0) - 0.25)).toBeLessThan(0.1);
  });

  it("treats silence as silence and finds no tempo in it", () => {
    const s = new Float32Array(RATE * 10);
    expect(overallRms(s)).toBeLessThan(SILENCE_RMS);
    expect(estimateTempo(onsetEnvelope(rmsEnvelope(s, RATE)), 0.05)).toBeNull();
  });

  it("writes a valid mono 16-bit WAV", () => {
    const wav = new DataView(encodeWav(new Float32Array([0, 1, -1, 0.5]), 16000));
    const tag = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => wav.getUint8(o + i)));
    expect(tag(0)).toBe("RIFF");
    expect(tag(8)).toBe("WAVE");
    expect(wav.getUint16(22, true)).toBe(1);
    expect(wav.getUint32(24, true)).toBe(16000);
    expect(wav.getUint32(40, true)).toBe(8);
    expect(wav.getInt16(46, true)).toBe(32767);
    expect(wav.getInt16(48, true)).toBe(-32768);
  });
});
