/**
 * Plain signal maths for BeatSheet's audio reading: loudness envelopes, energy peaks, tempo and a
 * beat grid, and a mono WAV encoder. No browser APIs, so it runs (and is tested) anywhere.
 */

/** Loudness (RMS) of each hop of `hopSec` seconds. */
export function rmsEnvelope(samples: Float32Array, sampleRate: number, hopSec = 0.05): Float32Array {
  const hop = Math.max(1, Math.round(sampleRate * hopSec));
  const n = Math.floor(samples.length / hop);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const start = i * hop;
    for (let j = start; j < start + hop; j++) {
      const v = samples[j] ?? 0;
      sum += v * v;
    }
    out[i] = Math.sqrt(sum / hop);
  }
  return out;
}

/** The whole signal's RMS. Below about 0.0005 (-66 dBFS) a track is treated as silent. */
export function overallRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

export const SILENCE_RMS = 0.0005;

function movingAverage(x: Float32Array, radius: number): Float32Array {
  const out = new Float32Array(x.length);
  let acc = 0;
  let count = 0;
  for (let i = 0; i < x.length + radius; i++) {
    if (i < x.length) {
      acc += x[i] ?? 0;
      count++;
    }
    if (i - 2 * radius - 1 >= 0) {
      acc -= x[i - 2 * radius - 1] ?? 0;
      count--;
    }
    const c = i - radius;
    if (c >= 0 && c < x.length) out[c] = acc / count;
  }
  return out;
}

/**
 * The loudest moments, in seconds: local maxima of the smoothed envelope that stand above the
 * mean by `sigma` standard deviations, at least `minGapSec` apart, the `max` strongest kept and
 * returned in time order.
 */
export function pickPeaks(
  envelope: Float32Array,
  hopSec: number,
  { minGapSec = 0.75, max = 24, sigma = 1 }: { minGapSec?: number; max?: number; sigma?: number } = {},
): number[] {
  if (envelope.length < 3) return [];
  const smooth = movingAverage(envelope, 2);
  let mean = 0;
  for (const v of smooth) mean += v;
  mean /= smooth.length;
  let variance = 0;
  for (const v of smooth) variance += (v - mean) ** 2;
  const sd = Math.sqrt(variance / smooth.length);
  const floor = mean + sigma * sd;
  const candidates: { i: number; v: number }[] = [];
  for (let i = 1; i < smooth.length - 1; i++) {
    const v = smooth[i] ?? 0;
    if (v > floor && v >= (smooth[i - 1] ?? 0) && v > (smooth[i + 1] ?? 0)) candidates.push({ i, v });
  }
  candidates.sort((a, b) => b.v - a.v);
  const gap = Math.max(1, Math.round(minGapSec / hopSec));
  const kept: number[] = [];
  for (const c of candidates) {
    if (kept.length >= max) break;
    if (kept.every((k) => Math.abs(k - c.i) >= gap)) kept.push(c.i);
  }
  return kept.sort((a, b) => a - b).map((i) => round2(i * hopSec));
}

/** Onset strength: how much louder each hop is than the last (log energy, rises only). */
export function onsetEnvelope(envelope: Float32Array): Float32Array {
  const out = new Float32Array(envelope.length);
  for (let i = 1; i < envelope.length; i++) {
    const d = Math.log1p(1000 * (envelope[i] ?? 0)) - Math.log1p(1000 * (envelope[i - 1] ?? 0));
    out[i] = d > 0 ? d : 0;
  }
  return out;
}

/**
 * Tempo in BPM from the onset envelope, by autocorrelation over 60 to 180 BPM with a gentle
 * preference for 90 to 130. Null when nothing repeats clearly (speech, ambience).
 */
export function estimateTempo(onsets: Float32Array, hopSec: number): number | null {
  const minLag = Math.round(60 / 180 / hopSec);
  const maxLag = Math.round(60 / 60 / hopSec);
  if (onsets.length < maxLag * 4) return null;
  let mean = 0;
  for (const v of onsets) mean += v;
  mean /= onsets.length;
  const centred = onsets.map((v) => v - mean);
  let zero = 0;
  for (const v of centred) zero += v * v;
  if (zero === 0) return null;
  let best = { lag: 0, score: -Infinity, raw: 0 };
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = lag; i < centred.length; i++) sum += (centred[i] ?? 0) * (centred[i - lag] ?? 0);
    const raw = sum / zero;
    const bpm = 60 / (lag * hopSec);
    const weight = Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.5) ** 2);
    const score = raw * (0.6 + 0.4 * weight);
    if (score > best.score) best = { lag, score, raw };
  }
  if (best.raw < 0.08) return null;
  return Math.round((60 / (best.lag * hopSec)) * 10) / 10;
}

/** Beat times for a tempo: the grid offset that lands on the most onset strength. */
export function beatGrid(onsets: Float32Array, hopSec: number, bpm: number, max = 256): number[] {
  const period = 60 / bpm / hopSec;
  let bestPhase = 0;
  let bestSum = -1;
  for (let phase = 0; phase < period; phase++) {
    let sum = 0;
    for (let t = phase; t < onsets.length; t += period) sum += onsets[Math.round(t)] ?? 0;
    if (sum > bestSum) {
      bestSum = sum;
      bestPhase = phase;
    }
  }
  const beats: number[] = [];
  for (let t = bestPhase; t < onsets.length && beats.length < max; t += period) beats.push(round2(t * hopSec));
  return beats;
}

/** A 16-bit PCM mono WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
