/**
 * Cuts: a teaser, trailer, episode promo or fan montage, its settings, and the cut file.
 *
 * The cut file is a small description of the cut (which shot, from where to where, the sound
 * switch; text in a later step). One file drives the browser preview and the worker's export, so
 * what you preview is what you export. Every change saves a new version.
 */

export const MODES = [
  "teaser",
  "trailer",
  "promo",
  "montage",
  "teaser_15s",
  "promo_30s",
  "trailer_90s",
  "scene_cut_120s",
] as const;
export type Mode = (typeof MODES)[number];
export const PLATFORMS = ["tiktok", "reels", "story"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const REVEALS = ["episode", "setup"] as const;
export type Reveal = (typeof REVEALS)[number];

/**
 * Seconds each mode may run: the first four from the brief, the rest from the extended formats.
 * The worker's MODES and the cuts table's mode check list the same ones (cuts.test.ts compares them).
 */
export const MODE_INFO: Record<Mode, { label: string; min: number; max: number; what: string }> = {
  teaser: { label: "Teaser", min: 10, max: 30, what: "Charged moments building to one held shot, then the title." },
  trailer: {
    label: "Trailer",
    min: 30,
    max: 60,
    what: "Set-up, tension, the turn, a fast run of moments, the title and the date. Can use several episodes.",
  },
  promo: { label: "Episode promo", min: 4, max: 10, what: "“Episode 3”, one moment, the title." },
  montage: {
    label: "Fan montage",
    min: 10,
    max: 25,
    what: "Cut hard to the song, slowing into beats and snapping back, quick push-ins on faces.",
  },
  teaser_15s: {
    label: "Cold-open teaser (15 s)",
    min: 12,
    max: 28,
    what: "Opens mid-moment on the strongest hook and stops on a question.",
  },
  promo_30s: {
    label: "Character spot (30 s)",
    min: 28,
    max: 50,
    what: "Who they are and how it feels: one character or pairing, a few longer shots.",
  },
  trailer_90s: {
    label: "Full trailer (90 s)",
    min: 55,
    max: 95,
    what: "Three acts: the world, the trouble, the rush, then the title. Can use several episodes.",
  },
  scene_cut_120s: {
    label: "Scene cut (120 s)",
    min: 60,
    max: 130,
    what: "One stretch of the episode, in story order, with room to breathe.",
  },
};

export const PLATFORM_LABEL: Record<Platform, string> = { tiktok: "TikTok", reels: "Reels", story: "Story" };
export const REVEAL_LABEL: Record<Reveal, string> = {
  episode: "This episode only",
  setup: "The series set-up",
};
export const REVEAL_HINT: Record<Reveal, string> = {
  episode: "Nothing past this episode's set-up: no turns, twists or ending.",
  setup: "The characters and the central tension, never later twists. For trailers.",
};

export const MAX_EPISODES = 20;

/** A cut as the episode pages list it. */
export type CutSummary = {
  id: string;
  series_id: string;
  title: string;
  mode: Mode;
  episode_ids: string[];
  updated_at: string;
};

/** Trailers can use several episodes; the rest take one. */
export const isTrailer = (mode: Mode): boolean => mode === "trailer" || mode === "trailer_90s";

/** A trailer reveals the series set-up; the rest stay inside their episode. */
export function defaultReveal(mode: Mode): Reveal {
  return isTrailer(mode) ? "setup" : "episode";
}

type EpisodeRef = { id: string; number: number; season: number };

/** "Teaser · Episode 1", "Trailer · Episodes 1–3", "Trailer · Season 1, Episodes 1 and 4". */
export function cutTitle(mode: Mode, episodes: EpisodeRef[]): string {
  const label = MODE_INFO[mode].label;
  const eps = [...episodes].sort((a, b) => a.season - b.season || a.number - b.number);
  if (eps.length === 0) return label;
  const seasons = new Set(eps.map((e) => e.season));
  const prefix = seasons.size > 1 ? "" : eps.length > 1 && eps[0].season > 1 ? `Season ${eps[0].season}, ` : "";
  if (eps.length === 1) return `${label} · ${prefix}Episode ${eps[0].number}`;
  if (seasons.size > 1) return `${label} · ${eps.length} episodes`;
  const nums = eps.map((e) => e.number);
  const run = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  const list = run
    ? `${nums[0]}–${nums[nums.length - 1]}`
    : nums.length === 2
      ? `${nums[0]} and ${nums[1]}`
      : `${nums.slice(0, -1).join(", ")} and ${nums[nums.length - 1]}`;
  return `${label} · ${prefix}Episodes ${list}`;
}

export type CutSettings = {
  mode: Mode;
  episodeIds: string[];
  songId: string | null;
  reveal: Reveal;
  platform: Platform;
};

/** Reads Set up a cut's form, or says what's wrong in plain words. */
export function readSettings(body: unknown): { ok: CutSettings } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const mode = b.mode as Mode;
  if (!MODES.includes(mode)) return { error: "Choose what you're making." };
  const ids = Array.isArray(b.episodeIds) ? [...new Set(b.episodeIds.filter((x) => typeof x === "string"))] : [];
  if (ids.length === 0) return { error: "Choose an episode." };
  if (!isTrailer(mode) && ids.length > 1) return { error: "Only a trailer can use more than one episode." };
  if (ids.length > MAX_EPISODES) return { error: `A trailer can use up to ${MAX_EPISODES} episodes.` };
  const songId = b.songId === null || b.songId === undefined || b.songId === "" ? null : b.songId;
  if (songId !== null && typeof songId !== "string") return { error: "Choose a song, or none." };
  const reveal = (b.reveal ?? defaultReveal(mode)) as Reveal;
  if (!REVEALS.includes(reveal)) return { error: "Choose how much it may reveal." };
  const platform = (b.platform ?? "tiktok") as Platform;
  if (!PLATFORMS.includes(platform)) return { error: "Choose where it's going." };
  return { ok: { mode, episodeIds: ids as string[], songId: songId as string | null, reveal, platform } };
}

// ---------------------------------------------------------------------------------------------
// The cut file

export const CUT_FILE_VERSION = 1;
export const SOUNDS = ["song", "clip", "both"] as const;
export type Sound = (typeof SOUNDS)[number];
export const MAX_ITEMS = 200;
export const MAX_CARD_SECONDS = 10;
export const MIN_ITEM_SECONDS = 0.2;

export type ShotItem = {
  type: "shot";
  /** The episode video it comes from. */
  file: string;
  /** Its shot in the shot notes (sh3), when it is one; a trimmed or free range has none. */
  shot: string | null;
  in: number;
  out: number;
  sound: Sound;
  /** Words over the shot, if any. */
  text?: ShotText;
};
/** A black card, with words on it if `text` is set. */
export type CardItem = { type: "card"; length: number; text?: string };

export const TEXT_PLACES = ["top", "middle", "bottom"] as const;
export type TextPlace = (typeof TEXT_PLACES)[number];
export const MAX_TEXT = 120;
/**
 * Words over a shot: where they sit inside the safe area, whether they're set as a caption (smaller,
 * at the bottom) or a title, and when they show, in seconds from the shot's start (`to` null: to its end).
 */
export type ShotText = { text: string; place: TextPlace; caption: boolean; from: number; to: number | null };

/**
 * The part of a tall frame that each platform's own buttons and captions leave clear, as shares of
 * the frame's width and height. The app's own margins, kept a little generous: the platforms change
 * their layouts, and the export's check (Milestone 4b) looks again.
 */
export const SAFE_AREA: Record<Platform, { top: number; bottom: number; left: number; right: number }> = {
  tiktok: { top: 0.12, bottom: 0.22, left: 0.06, right: 0.16 },
  reels: { top: 0.12, bottom: 0.24, left: 0.06, right: 0.14 },
  story: { top: 0.14, bottom: 0.18, left: 0.06, right: 0.06 },
};
/** A wide frame has no app buttons over it: a plain margin. */
export const WIDE_SAFE_AREA = { top: 0.08, bottom: 0.1, left: 0.06, right: 0.06 };

/** When a shot's words show, in seconds from the shot's start, or null if it has none. */
export function textWindow(item: ShotItem): { from: number; to: number } | null {
  if (!item.text?.text.trim()) return null;
  const length = item.out - item.in;
  const from = Math.min(Math.max(0, item.text.from), length);
  const to = item.text.to === null ? length : Math.min(Math.max(from, item.text.to), length);
  return { from, to };
}
export type CutItem = ShotItem | CardItem;
/** How the song sits under the cut: its level (0 to 1) and fades in seconds. Missing means full, no fades. */
export type SongMix = { volume: number; fadeIn: number; fadeOut: number };
export type CutFile = { v: typeof CUT_FILE_VERSION; songStart: number; items: CutItem[]; song?: SongMix };
export const FADES = [0, 0.5, 1, 2] as const;
export const FULL_SONG: SongMix = { volume: 1, fadeIn: 0, fadeOut: 0 };

export function songMix(cut: CutFile): SongMix {
  return cut.song ?? FULL_SONG;
}

/** The song's level `t` seconds into a cut of `length` seconds: its volume, faded in and out. */
export function songLevel(mix: SongMix, t: number, length: number): number {
  let level = mix.volume;
  if (mix.fadeIn > 0 && t < mix.fadeIn) level *= Math.max(0, t / mix.fadeIn);
  if (mix.fadeOut > 0 && t > length - mix.fadeOut) level *= Math.max(0, (length - t) / mix.fadeOut);
  return Math.min(1, Math.max(0, level));
}

/** A new cut, before its first cut is made. */
export function emptyCut(): CutFile {
  return { v: CUT_FILE_VERSION, songStart: 0, items: [] };
}

export function itemSeconds(item: CutItem): number {
  return item.type === "card" ? item.length : item.out - item.in;
}

export function cutSeconds(cut: CutFile): number {
  return Math.round(cut.items.reduce((sum, i) => sum + itemSeconds(i), 0) * 1000) / 1000;
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * Checks a cut file before it's saved: its shape, every shot from a video allowed in this cut, and
 * every range inside that video. Returns the problems in plain words (none means it's fine).
 */
export function checkCut(cut: unknown, videos: Record<string, { duration: number }>): string[] {
  const c = cut as Partial<CutFile> | null;
  if (!c || typeof c !== "object" || c.v !== CUT_FILE_VERSION)
    return ["This cut was saved in a form the app can't read."];
  if (!num(c.songStart) || c.songStart < 0) return ["The song's start time isn't valid."];
  if (!Array.isArray(c.items)) return ["The cut has no list of shots."];
  if (c.items.length > MAX_ITEMS) return [`A cut can hold up to ${MAX_ITEMS} shots and cards.`];
  const problems: string[] = [];
  if (c.song !== undefined) {
    const m = c.song as Partial<SongMix> | null;
    if (!m || !num(m.volume) || m.volume < 0 || m.volume > 1) problems.push("The song's volume isn't valid.");
    if (!m || !num(m.fadeIn) || !num(m.fadeOut) || m.fadeIn < 0 || m.fadeOut < 0 || m.fadeIn > 5 || m.fadeOut > 5)
      problems.push("The song's fades aren't valid.");
  }
  c.items.forEach((item, i) => {
    const at = `Item ${i + 1}`;
    if (!item || typeof item !== "object") return problems.push(`${at} isn't a shot or a card.`);
    if (item.type === "card") {
      if (!num(item.length) || item.length < MIN_ITEM_SECONDS || item.length > MAX_CARD_SECONDS)
        problems.push(`${at}: a card lasts between ${MIN_ITEM_SECONDS} and ${MAX_CARD_SECONDS} seconds.`);
      if (item.text !== undefined && (typeof item.text !== "string" || item.text.length > MAX_TEXT))
        problems.push(`${at}: a card's words are up to ${MAX_TEXT} characters.`);
      return;
    }
    if (item.type !== "shot") return problems.push(`${at} isn't a shot or a card.`);
    const video = videos[item.file];
    if (!video) return problems.push(`${at} comes from a video that isn't in this cut.`);
    if (item.shot !== null && (typeof item.shot !== "string" || !/^sh\d{1,4}$/.test(item.shot)))
      problems.push(`${at} names a shot that doesn't exist.`);
    if (!num(item.in) || !num(item.out) || item.in < 0 || item.out > video.duration + 0.05)
      problems.push(`${at} runs outside its video.`);
    else if (item.out - item.in < MIN_ITEM_SECONDS) problems.push(`${at} is too short to see.`);
    if (!SOUNDS.includes(item.sound)) problems.push(`${at} has no sound setting.`);
    if (item.text !== undefined) {
      const t = item.text as Partial<ShotText> | null;
      const length = num(item.in) && num(item.out) ? item.out - item.in : 0;
      if (!t || typeof t.text !== "string" || t.text.length > MAX_TEXT)
        problems.push(`${at}: its words are up to ${MAX_TEXT} characters.`);
      else if (!TEXT_PLACES.includes(t.place as TextPlace) || typeof t.caption !== "boolean")
        problems.push(`${at}: its words have no place.`);
      else if (
        !num(t.from) ||
        t.from < 0 ||
        t.from > length + 0.05 ||
        (t.to !== null && (!num(t.to) || t.to < t.from || t.to > length + 0.05))
      )
        problems.push(`${at}: its words show outside the shot.`);
    }
  });
  return problems;
}

// ---------------------------------------------------------------------------------------------
// Pick an angle and the first cut (the worker does both and reports on the cut's row)

/** The worker's output limits (worker/beat_sheet_worker/first_cut.py); the cap reserves against them. */
export const ANGLES_MAX_TOKENS = 6_000;
export const PICKS_MAX_TOKENS = 10_000;
export const JOB_STALE_MS = 15 * 60 * 1000;

/**
 * The most a creative-help call can cost: a generous guess at what it reads (the brief, the story
 * so far and a line per shot) plus its whole output limit, at Opus prices. Usually far less.
 */
export function creativeCeilingUsd(maxTokens: number, shots: number): number {
  const input = 2_500 + 90 * shots;
  return Math.round(((input * 4 + maxTokens * 20) / 1_000_000) * 10_000) / 10_000;
}

export type Angle = { title: string; line: string };
export type CutJob = {
  job: "angles" | "first_cut" | "take" | null;
  job_status: "working" | "done" | "failed" | null;
  job_error: string | null;
  job_updated_at: string | null;
  angles: Angle[] | null;
};

/** What the worker is doing on a cut. A job that has said nothing for 15 minutes counts as failed. */
export function jobState(row: CutJob, now = Date.now()): "idle" | "working" | "done" | "failed" {
  if (!row.job_status) return "idle";
  if (row.job_status === "working") {
    const at = row.job_updated_at ? Date.parse(row.job_updated_at) : 0;
    return now - at > JOB_STALE_MS ? "failed" : "working";
  }
  return row.job_status;
}

export type Readiness = {
  /** Episodes in the cut, by number, with what each has. */
  episodes: { number: number; video: boolean; shots: number; notes: boolean }[];
  /** null when the cut has no song. */
  songBeats: boolean | null;
};

/** Why a cut can't be made yet, in plain words (null if it can). Mirrors the worker's check. */
export function cutProblem(r: Readiness, ai: boolean): string | null {
  if (r.episodes.length === 0) return "None of this cut's episodes were found.";
  for (const e of r.episodes) {
    if (!e.video) return `Episode ${e.number} has no episode video yet.`;
    if (!e.shots) return `Episode ${e.number}'s shots haven't been found yet. Try again in a few minutes.`;
    if (ai && !e.notes)
      return `Episode ${e.number} hasn't been read by the AI yet. Try again soon, or cut without AI help.`;
  }
  if (r.songBeats === false)
    return "The song's beats haven't been found yet. Try again in a few minutes, or choose no song.";
  return null;
}

export function totalShots(r: Readiness): number {
  return r.episodes.reduce((n, e) => n + e.shots, 0);
}
