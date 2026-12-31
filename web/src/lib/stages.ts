/**
 * Where each episode is: Upload → Gather → Watermark → Ready to post → Posted.
 *
 * The first three are worked out from the episode's files every time, so they can never be out of
 * step with the library. Ready to post and Posted are ticked by hand. No browser or server APIs.
 */

export const STAGES = ["upload", "gather", "watermark", "ready", "posted"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  upload: "Upload",
  gather: "Gather",
  watermark: "Watermark",
  ready: "Ready to post",
  posted: "Posted",
};

/** What to do next, for the stage an episode is at. */
export const NEXT_STEP: Record<Stage, string> = {
  upload: "Add the episode video",
  gather: "Add a still for the poster frame",
  watermark: "Watermark the video",
  ready: "Tick Ready to post",
  posted: "Mark it posted",
};

type EpisodeLike = { id: string; ready_at?: string | null; posted_on?: string | null };
type FileLike = {
  id: string;
  kind: string;
  episode_id: string | null;
  status: string;
  source_file_id?: string | null;
  outdated?: boolean;
  deleted_at?: string | null;
};

export type Progress = {
  /** The stage the episode is at, or "done" once it's posted. */
  at: Stage | "done";
  /** Each stage, done or not, as the episode's files and ticks say. */
  done: Record<Stage, boolean>;
  /** The episode's video (the newest version), if there is one. */
  videoId: string | null;
};

/**
 * Pass the library's current files (earlier versions already left out).
 * Posted counts as done even if an earlier step was skipped; Ready to post moves it on to Posted.
 */
export function episodeProgress(episode: EpisodeLike, files: FileLike[]): Progress {
  const mine = files.filter((f) => f.episode_id === episode.id && f.status === "ready" && !f.deleted_at);
  const video = mine.find((f) => f.kind === "episode" && !f.source_file_id) ?? null;
  const done: Record<Stage, boolean> = {
    upload: Boolean(video),
    gather: mine.some((f) => f.kind === "still" && !f.source_file_id),
    // A copy made from an earlier version of the video is out of date, so it doesn't count.
    watermark: Boolean(video && mine.some((f) => f.source_file_id === video.id && !f.outdated)),
    ready: Boolean(episode.ready_at),
    posted: Boolean(episode.posted_on),
  };
  let at: Progress["at"];
  if (done.posted) at = "done";
  else if (done.ready) at = "posted";
  else at = STAGES.find((s) => !done[s]) ?? "posted";
  return { at, done, videoId: video?.id ?? null };
}

/** Whether a stage shows as passed on the track: done, or behind where the episode is. */
export function passed(progress: Progress, stage: Stage): boolean {
  if (progress.at === "done") return true;
  return STAGES.indexOf(stage) < STAGES.indexOf(progress.at);
}

/** A posted date as typed in a date box (YYYY-MM-DD), checked to be a real day, not in the future. */
export function postedDate(value: unknown, today = new Date()): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return null;
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (value > tomorrow || value < "2020-01-01") return null;
  return value;
}

export function postedWhere(tiktok: boolean, instagram: boolean): string {
  return [tiktok && "TikTok", instagram && "Instagram"].filter(Boolean).join(" and ");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 28, 2026" from "2026-12-28". The same on the server and in the browser, whatever the locale. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/**
 * Where "Up next" takes you: straight to the Watermark tab with the video chosen when that's the
 * step, otherwise the episode's page, where the rest of the steps are done.
 */
export function nextStepHref(episodeId: string, progress: Progress): string {
  if (progress.at === "watermark" && progress.videoId) return `/watermark?files=${progress.videoId}`;
  return `/library?episode=${episodeId}`;
}
