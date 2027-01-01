import type { DialogueSegment, SceneBeat } from "./edl-schema";
import { beatSeconds } from "./plan-checks";

/** CSS stand-ins for the five grades, for the rough preview only. */
export const LUT_FILTERS: Record<string, string> = {
  moody_cinema: "contrast(1.1) saturate(0.85) brightness(0.92)",
  golden_hour_35mm: "sepia(0.25) saturate(1.15) contrast(1.02)",
  high_contrast_noir: "grayscale(1) contrast(1.35)",
  luxury_champagne: "sepia(0.15) contrast(1.08) saturate(0.9) brightness(1.03)",
  daylight_pop: "saturate(1.3) brightness(1.05) contrast(1.05)",
};

/** When each beat starts in the cut, in seconds of screen time. */
export function beatStarts(edl: SceneBeat[]): number[] {
  const out: number[] = [];
  let t = 0;
  for (const b of edl) {
    out.push(t);
    t += beatSeconds(b);
  }
  return out;
}

/** The lines of a clip that fall inside a beat's trim. */
export function linesInBeat(beat: SceneBeat, dialogue: DialogueSegment[]): DialogueSegment[] {
  return dialogue.filter((d) => d.end > beat.trimStartSec && d.start < beat.trimEndSec);
}

/** A typewriter: how much of `text` shows `elapsed` seconds into `duration`. */
export function typed(text: string, elapsed: number, duration: number): string {
  if (duration <= 0) return text;
  const n = Math.ceil((Math.max(0, elapsed) / duration) * text.length * 1.4);
  return text.slice(0, Math.min(text.length, n));
}

/** dB to a volume between 0 and 1. */
export const dbToGain = (db: number) => Math.max(0, Math.min(1, 10 ** (db / 20)));
