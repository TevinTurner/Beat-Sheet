/** Small helpers shared by the cut page's parts. */

export const SOUND_LABEL = { song: "Song", clip: "Clip sound", both: "Song and clip" } as const;

export function clock(t: number): string {
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, "0")}`;
}

export const post = (url: string, body: unknown): Promise<unknown> => send("POST", url, body);

/** Sends JSON to the app and reads the answer; throws the app's own plain reason if it says no. */
export async function send(method: "POST" | "PATCH" | "DELETE", url: string, body: unknown): Promise<unknown> {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    keepalive: method !== "DELETE" && JSON.stringify(body).length < 30_000, // finishes even if the page is left
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? "Something went wrong. Try again.");
  return json;
}
