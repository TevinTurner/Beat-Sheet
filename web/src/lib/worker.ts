import "server-only";

/**
 * Asks the worker (Modal) to make a file's thumbnail. Fire and forget: the worker answers at once
 * and the picture appears on the next refresh. Until WORKER_URL and WORKER_SHARED_SECRET are set,
 * this does nothing and files keep their plain tiles.
 */
export async function requestThumbnail(fileId: string): Promise<void> {
  const url = process.env.WORKER_URL?.trim();
  const secret = process.env.WORKER_SHARED_SECRET?.trim();
  if (!url || !secret) return;
  try {
    await fetch(`${url.replace(/\/$/, "")}/thumbnail`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-worker-secret": secret },
      body: JSON.stringify({ fileId }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    // The worker being down never blocks an upload; the backfill picks up anything missed.
  }
}
