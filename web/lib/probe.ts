"use client";

/** Thumbnail width for the contact sheet, in pixels. */
const THUMB_WIDTH = 360;
const TIMEOUT_MS = 15_000;

export type VideoProbe = {
  duration: number | null;
  thumbnail: string | null;
  width: number | null;
  height: number | null;
};

/**
 * Reads a video's duration and draws the frame at 0.5 s (or the middle of a shorter clip) onto an
 * offscreen canvas. Everything happens in the browser. A codec the browser can't decode (HEVC .mov
 * in some browsers) still gives its duration when it can, with no thumbnail.
 */
export function probeVideo(url: string): Promise<VideoProbe> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    let duration: number | null = null;
    let settled = false;

    const finish = (out: VideoProbe) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      resolve(out);
    };
    const timer = setTimeout(() => finish({ duration, thumbnail: null, width: null, height: null }), TIMEOUT_MS);

    video.addEventListener("loadedmetadata", () => {
      duration = Number.isFinite(video.duration) ? video.duration : null;
      const at = duration !== null ? Math.min(0.5, duration / 2) : 0.5;
      video.currentTime = at;
    });
    video.addEventListener("seeked", () => {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return finish({ duration, thumbnail: null, width: null, height: null });
      const canvas = document.createElement("canvas");
      canvas.width = THUMB_WIDTH;
      canvas.height = Math.round((THUMB_WIDTH * h) / w);
      const ctx = canvas.getContext("2d");
      if (!ctx) return finish({ duration, thumbnail: null, width: w, height: h });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      let thumbnail: string | null = null;
      try {
        thumbnail = canvas.toDataURL("image/jpeg", 0.82);
      } catch {
        thumbnail = null;
      }
      finish({ duration, thumbnail, width: w, height: h });
    });
    video.addEventListener("error", () => finish({ duration, thumbnail: null, width: null, height: null }));
    video.src = url;
  });
}

/** Reads an audio file's duration in the browser. */
export function probeAudio(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = "metadata";
    const timer = setTimeout(() => done(null), TIMEOUT_MS);
    const done = (d: number | null) => {
      clearTimeout(timer);
      audio.removeAttribute("src");
      audio.load();
      resolve(d);
    };
    audio.addEventListener("loadedmetadata", () => done(Number.isFinite(audio.duration) ? audio.duration : null));
    audio.addEventListener("error", () => done(null));
    audio.src = url;
  });
}

/** A PNG's pixel size. */
export function probeImage(url: string): Promise<{ width: number | null; height: number | null }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: null, height: null });
    img.src = url;
  });
}
