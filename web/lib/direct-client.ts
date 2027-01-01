"use client";

import type { DirectEvent } from "@/app/api/direct/route";
import { analyzeScore, extractClipAudio } from "./audio-extractor";
import { clipLabel, type ClipHearing, type CutSettings, type DailiesItem, type ScoreHearing } from "./dailies";
import { MAX_FRAMES, type DirectRequest, type FrameInput } from "./edl-schema";
import { sampleFrames } from "./frames";
import { transcribe } from "./transcriber";

export type Progress =
  | { step: "hearing"; clip: number; of: number; detail: string | null }
  | { step: "playbook" | "posters" | "checking" | "retry" };

export type DirectResult = Extract<DirectEvent, { type: "done" }>;

/**
 * Listen to every clip that hasn't been heard yet: decode its sound, find its loud moments and
 * transcribe its dialogue, all in the browser. Results are saved on the items through `save`.
 */
export async function hearDailies(
  items: DailiesItem[],
  save: (id: string, patch: Partial<DailiesItem>) => void,
  progress: (p: Progress) => void,
): Promise<DailiesItem[]> {
  const clips = items.filter((i) => i.kind === "video");
  const out = new Map(items.map((i) => [i.id, i]));
  for (const [n, clip] of clips.entries()) {
    if (clip.hearing) continue;
    progress({ step: "hearing", clip: n + 1, of: clips.length, detail: null });
    const audio = await extractClipAudio(clip.file);
    let hearing: ClipHearing = {
      hasAudio: audio.hasAudio,
      energyPeaksSec: audio.energyPeaksSec,
      dialogue: [],
      note: audio.note,
    };
    if (audio.samples) {
      try {
        const dialogue = await transcribe(clip.id, audio.samples, (loaded, total) =>
          progress({
            step: "hearing",
            clip: n + 1,
            of: clips.length,
            detail: `Downloading the transcriber, one time only · ${Math.round(loaded / 1e6)} of ${Math.round(total / 1e6)} MB`,
          }),
        );
        hearing = { ...hearing, dialogue, note: dialogue.length ? null : "No dialogue heard." };
      } catch {
        hearing = { ...hearing, note: "Dialogue couldn't be read." };
      }
    }
    save(clip.id, { hearing });
    out.set(clip.id, { ...clip, hearing });
  }
  const score = items.find((i) => i.kind === "audio");
  if (score && score.score === undefined) {
    const heard: ScoreHearing | null = await analyzeScore(score.file);
    save(score.id, { score: heard });
    out.set(score.id, { ...score, score: heard });
  }
  return items.map((i) => out.get(i.id) ?? i);
}

/**
 * Stills already grabbed, by clip. A second grab of the same moment can decode to different bytes,
 * which would break the prompt cache, so a re-roll sends exactly the stills the first run sent.
 */
const stillsCache = new Map<string, FrameInput[]>();

function stillsFor(clipId: string, url: string, duration: number, perClip: number): Promise<FrameInput[]> {
  const key = `${clipId}|${url}|${perClip}`;
  const hit = stillsCache.get(key);
  if (hit) return Promise.resolve(hit);
  return sampleFrames(clipId, url, duration, perClip).then((f) => {
    stillsCache.set(key, f);
    return f;
  });
}

/** Everything the director needs, built from the heard dailies. Stills are grabbed once per clip and reused. */
export async function buildRequest(
  items: DailiesItem[],
  settings: CutSettings,
  seriesTitle: string,
  rerollSeed?: number,
): Promise<DirectRequest> {
  const clips = items.filter((i) => i.kind === "video" && (i.duration ?? 0) > 0);
  const perClip = Math.max(1, Math.min(6, Math.floor(MAX_FRAMES / Math.max(1, clips.length))));
  const frames = (
    await Promise.all(clips.slice(0, MAX_FRAMES).map((c) => stillsFor(c.id, c.url, c.duration ?? 0, perClip)))
  ).flat();
  const score = items.find((i) => i.kind === "audio")?.score ?? null;
  return {
    clips: clips.map((c) => ({
      id: c.id,
      label: clipLabel(c, items),
      durationSec: Math.round((c.duration ?? 0) * 100) / 100,
      width: c.width,
      height: c.height,
      hasAudio: c.hearing?.hasAudio ?? false,
      energyPeaksSec: c.hearing?.energyPeaksSec ?? [],
      dialogue: c.hearing?.dialogue ?? [],
    })),
    frames,
    score: score && score.durationSec > 0 ? score : null,
    aspectRatio: settings.aspectRatio,
    cutFormat: settings.cutFormat as DirectRequest["cutFormat"],
    genreTrope: settings.genre as DirectRequest["genreTrope"],
    directorNote: settings.directorNote,
    rerollSeed,
    seriesTitle: seriesTitle.slice(0, 60),
    sources: {
      clips: clips.map((c) => ({ id: c.id, name: c.name.slice(0, 200), size: c.size, footageId: c.footageId ?? null })),
      score: fileOf(items.find((i) => i.kind === "audio")),
      stamp: fileOf(items.find((i) => i.kind === "image")),
    },
  };
}

function fileOf(item: DailiesItem | undefined) {
  return item ? { name: item.name.slice(0, 200), size: item.size, footageId: item.footageId ?? null } : null;
}

/** Send the request and follow the director's progress until the plan arrives. */
export async function requestPlan(
  body: DirectRequest,
  progress: (p: Progress) => void,
  signal?: AbortSignal,
): Promise<DirectResult> {
  const res = await fetch("/api/direct", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error ?? `The director didn't answer (${res.status}).`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += value;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      const event = JSON.parse(line) as DirectEvent;
      if (event.type === "stage") progress({ step: event.stage });
      else if (event.type === "done") return event;
      else throw new Error(event.error);
    }
    if (done) break;
  }
  throw new Error("The director stopped before the plan was finished. Try again.");
}
