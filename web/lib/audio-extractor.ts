"use client";

import {
  SILENCE_RMS,
  beatGrid,
  encodeWav,
  estimateTempo,
  onsetEnvelope,
  overallRms,
  pickPeaks,
  rmsEnvelope,
} from "./audio-dsp";

/** Whisper listens at 16 kHz mono. */
export const SPEECH_RATE = 16_000;
const HOP_SEC = 0.05;

export type ClipAudio = {
  hasAudio: boolean;
  /** 16 kHz mono samples for the transcriber; null when the clip has no usable audio. */
  samples: Float32Array | null;
  energyPeaksSec: number[];
  /** Why there is no audio, in plain words, when there isn't. */
  note: string | null;
};

export type ScoreAudio = {
  durationSec: number;
  bpm: number | null;
  beatsSec: number[];
  energyPeaksSec: number[];
};

/**
 * Decode a clip's audio in the browser and mix it to 16 kHz mono. The file never leaves the
 * browser. A clip without an audio track (or one the browser can't decode) comes back as
 * `hasAudio: false`, never as an error.
 */
export async function extractClipAudio(file: Blob): Promise<ClipAudio> {
  const decoded = await decode(file);
  if (!decoded) return { hasAudio: false, samples: null, energyPeaksSec: [], note: "No audio track." };
  const samples = await toMono(decoded, SPEECH_RATE);
  if (overallRms(samples) < SILENCE_RMS)
    return { hasAudio: false, samples: null, energyPeaksSec: [], note: "The audio track is silent." };
  const env = rmsEnvelope(samples, SPEECH_RATE, HOP_SEC);
  return { hasAudio: true, samples, energyPeaksSec: pickPeaks(env, HOP_SEC), note: null };
}

/** Tempo, beats and the loudest moments of the score. Null when it can't be decoded. */
export async function analyzeScore(file: Blob): Promise<ScoreAudio | null> {
  const decoded = await decode(file);
  if (!decoded) return null;
  // 11.025 kHz is plenty for loudness and onsets, and keeps a long song small in memory.
  const samples = await toMono(decoded, 11_025);
  const env = rmsEnvelope(samples, 11_025, HOP_SEC);
  const onsets = onsetEnvelope(env);
  const bpm = estimateTempo(onsets, HOP_SEC);
  return {
    durationSec: decoded.duration,
    bpm,
    beatsSec: bpm ? beatGrid(onsets, HOP_SEC, bpm) : [],
    energyPeaksSec: pickPeaks(env, HOP_SEC, { minGapSec: 2, max: 32 }),
  };
}

/** The extracted dialogue track as a mono WAV, for listening or for the final render. */
export function dialogueWav(samples: Float32Array): Blob {
  return new Blob([encodeWav(samples, SPEECH_RATE)], { type: "audio/wav" });
}

let shared: AudioContext | null = null;

async function decode(file: Blob): Promise<AudioBuffer | null> {
  try {
    shared ??= new AudioContext();
    const bytes = await file.arrayBuffer();
    const buffer = await shared.decodeAudioData(bytes);
    return buffer.length > 0 ? buffer : null;
  } catch {
    // No audio stream, or a codec this browser can't read: treated as no audio.
    return null;
  }
}

async function toMono(buffer: AudioBuffer, rate: number): Promise<Float32Array> {
  const length = Math.max(1, Math.ceil(buffer.duration * rate));
  const offline = new OfflineAudioContext(1, length, rate);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}
