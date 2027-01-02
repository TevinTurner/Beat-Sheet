import "server-only";
import type { DirectorRequest } from "../agents/creativeDirectorAgent";

/** True when the worker's address and shared secret are set (in Vercel → Environment Variables). */
export function workerReady(): boolean {
  return Boolean(process.env.WORKER_URL?.trim() && process.env.WORKER_SHARED_SECRET?.trim());
}

/** Sends one request to the worker (Modal). The worker answers at once and does the work in the background. */
async function callWorker(path: string, body: Record<string, unknown>): Promise<boolean> {
  const url = process.env.WORKER_URL?.trim();
  const secret = process.env.WORKER_SHARED_SECRET?.trim();
  if (!url || !secret) return false;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-worker-secret": secret },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Asks the worker to make a file's thumbnail. Fire and forget: the picture appears on the next
 * refresh. Until the worker is set up, files keep their plain tiles; the backfill picks up anything missed.
 */
export async function requestThumbnail(fileId: string): Promise<void> {
  await callWorker("/thumbnail", { fileId });
}

/** Asks the worker to run one watermark job. Returns false if the worker couldn't be reached. */
export function requestWatermark(jobId: string): Promise<boolean> {
  return callWorker("/watermark", { jobId });
}

/** Asks the worker to find the faces in a draft job's file, so the station can place the logo live. */
export function requestFaces(jobId: string): Promise<boolean> {
  return callWorker("/faces", { jobId });
}

/** Asks the worker to find an episode's shots, or a song's beats. Fire and forget, like thumbnails. */
export async function requestReading(fileId: string, kind: string): Promise<void> {
  // An episode's shots and its dialogue are found side by side.
  if (kind === "episode") await Promise.all([callWorker("/shots", { fileId }), callWorker("/transcript", { fileId })]);
  else if (kind === "song") await callWorker("/beats", { fileId });
}

/** Asks the worker to read an episode again with Claude (Batch API). Returns false if the worker couldn't be reached. */
export function requestShotNotes(fileId: string): Promise<boolean> {
  return callWorker("/shot-notes", { fileId });
}

/** Asks the worker to make an episode's small preview copy for the beat sheet. Returns false if it couldn't be reached. */
export function requestPreview(fileId: string): Promise<boolean> {
  return callWorker("/preview", { fileId });
}

/** Asks the worker to have Claude suggest angles for a cut. Returns false if the worker couldn't be reached. */
export function requestAngles(cutId: string): Promise<boolean> {
  return callWorker("/angles", { cutId });
}

/** Asks the worker to make a cut's first cut, with Claude's picks (`ai`) or without AI help. */
export function requestFirstCut(cutId: string, ai: boolean, take = false): Promise<boolean> {
  return callWorker("/first-cut", { cutId, ai, take });
}

/** Sends one of the creative director's requests to Claude through the worker. The answer lands on the job's row. */
export function requestDirector(jobId: string, request: DirectorRequest): Promise<boolean> {
  return callWorker("/director", { jobId, request });
}
