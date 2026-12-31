import type { ScriptReading } from "./fountain";

/**
 * The short summary of a script reading that the Library shows, and how each script episode
 * lines up with the series' episodes. Plain code, no AI. Safe in the browser.
 */

export type OutlineEpisode = {
  number: number;
  title: string | null;
  scenes: number;
  lines: number;
  flashbacks: number;
  dreams: number;
  offscreen: number;
  /** Fingerprint of this episode's text: a new version that leaves it alone keeps it confirmed. */
  hash: string;
};

export type Outline = {
  title: string | null;
  season: number | null;
  counts: ScriptReading["counts"];
  episodes: OutlineEpisode[];
  /** The most-heard voices, most lines first. */
  characters: { name: string; lines: number }[];
};

export const OUTLINE_CHARACTERS = 12;

/** `source` is the script as read; `hash` fingerprints text (SHA-256 hex on the server). */
export function outlineOf(reading: ScriptReading, source: string, hash: (text: string) => string): Outline {
  const lines = source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  return {
    title: reading.title,
    season: reading.season,
    counts: reading.counts,
    episodes: reading.episodes.map((e) => {
      const said = e.scenes.flatMap((s) => s.lines.filter((l) => l.type === "dialogue"));
      return {
        number: e.number,
        title: e.title,
        scenes: e.scenes.length,
        lines: said.length,
        flashbacks: e.scenes.filter((s) => s.marker === "flashback").length,
        dreams: e.scenes.filter((s) => s.marker === "dream" || s.marker === "imagined").length,
        offscreen: said.filter((l) => l.type === "dialogue" && l.offscreen).length,
        // The episode's own lines, with spacing evened out so a stray blank line isn't a change.
        hash: hash(
          lines
            .slice(e.span[0], e.span[1])
            .map((l) => l.trimEnd())
            .join("\n")
            .replace(/\n{2,}/g, "\n\n")
            .trim(),
        ),
      };
    }),
    characters: reading.characters.slice(0, OUTLINE_CHARACTERS).map((c) => ({ name: c.name, lines: c.lines })),
  };
}

type Season = { id: string; number: number };
type Episode = {
  id: string;
  season_id: string;
  number: number;
  title: string | null;
  script_confirmed_hash?: string | null;
};

export type EpisodeMatch = {
  script: OutlineEpisode;
  /** The Library episode with the same number in the matched season, if there is one. */
  episodeId: string | null;
  /** confirmed: the owner said yes to this text; ask: "This is Episode 3?"; changed: confirmed once,
   *  but this version changes it; missing: no such episode in the Library yet. */
  state: "confirmed" | "ask" | "changed" | "missing";
  /** The script's title, offered when the Library episode has none. */
  fillTitle: string | null;
};

/**
 * Which season the script is for: the one its title page names; if it names none and the series
 * has exactly one season, that one; otherwise Season 1.
 */
export function scriptSeason(outline: Pick<Outline, "season">, seasons: Season[]): number {
  if (outline.season) return outline.season;
  return seasons.length === 1 ? seasons[0].number : 1;
}

export function matchEpisodes(outline: Outline, seasons: Season[], episodes: Episode[]): EpisodeMatch[] {
  const season = seasons.find((s) => s.number === scriptSeason(outline, seasons));
  const inSeason = season ? episodes.filter((e) => e.season_id === season.id) : [];
  const seen = new Set<number>();
  return outline.episodes.flatMap((script): EpisodeMatch[] => {
    // A repeated episode number is matched once, by its first appearance (the reading warns about it).
    if (seen.has(script.number)) return [];
    seen.add(script.number);
    const ep = inSeason.find((e) => e.number === script.number);
    if (!ep) return [{ script, episodeId: null, state: "missing", fillTitle: script.title }];
    const state: EpisodeMatch["state"] =
      ep.script_confirmed_hash === script.hash ? "confirmed" : ep.script_confirmed_hash ? "changed" : "ask";
    return [{ script, episodeId: ep.id, state, fillTitle: !ep.title?.trim() && script.title ? script.title : null }];
  });
}
