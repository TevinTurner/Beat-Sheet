"use client";

export type ClipFrame = { clipId: string; atSec: number; dataUrl: string };

/** Stills for the director to look at: evenly spaced, at most `max` per clip, 384 px on the long edge. */
export async function sampleFrames(clipId: string, url: string, duration: number, max: number): Promise<ClipFrame[]> {
  if (max <= 0 || !(duration > 0)) return [];
  const count = Math.max(1, Math.min(max, Math.round(duration / 2.5)));
  const times = Array.from({ length: count }, (_, i) => Math.round(((i + 0.5) * duration * 100) / count) / 100);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.playsInline = true;
  video.src = url;
  try {
    await once(video, "loadeddata", 15_000);
    const long = 384;
    const scale = long / Math.max(video.videoWidth || 1, video.videoHeight || 1);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((video.videoWidth || 384) * scale));
    canvas.height = Math.max(1, Math.round((video.videoHeight || 216) * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return [];
    const frames: ClipFrame[] = [];
    for (const t of times) {
      video.currentTime = Math.min(t, Math.max(0, duration - 0.05));
      await once(video, "seeked", 8_000);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push({ clipId, atSec: t, dataUrl: canvas.toDataURL("image/jpeg", 0.7) });
    }
    return frames;
  } catch {
    return [];
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

/** One frame of a clip at full size, for the posters. */
export async function grabFrame(url: string, atSec: number): Promise<HTMLCanvasElement | null> {
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.playsInline = true;
  video.src = url;
  try {
    await once(video, "loadeddata", 15_000);
    video.currentTime = Math.min(atSec, Math.max(0, video.duration - 0.05));
    await once(video, "seeked", 8_000);
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    return canvas;
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

function once(el: HTMLMediaElement, event: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      el.removeEventListener(event, ok);
      reject(new Error(`${event} timed out`));
    }, timeoutMs);
    const ok = () => {
      clearTimeout(timer);
      resolve();
    };
    el.addEventListener(event, ok, { once: true });
  });
}
