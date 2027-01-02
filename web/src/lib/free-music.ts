/**
 * Free music when a cut has no song. Pixabay's official API covers pictures and video only, so the
 * app can't fetch its music: it opens the right Pixabay search, and the owner drops the download in.
 */
import type { Trope } from "../schemas/creativeDirector";

export const TROPE_LABEL: Record<Trope, string> = {
  first_spark: "First spark",
  queer_joy: "Queer joy",
  enemies_to_lovers: "Enemies to lovers",
  slow_burn_longing: "Slow-burn longing",
  secret_confrontation: "Secret confrontation",
  anxious_overwhelm: "Anxious overwhelm",
  grounded_drama: "Grounded drama",
};

const MUSIC: Record<Trope, string[]> = {
  first_spark: ["dreamy indie pop", "warm acoustic"],
  queer_joy: ["uplifting indie pop", "happy synth pop"],
  enemies_to_lovers: ["dark pop", "tense electronic"],
  slow_burn_longing: ["emotional piano", "ambient longing"],
  secret_confrontation: ["suspense drama", "dark cinematic"],
  anxious_overwhelm: ["anxious tension", "pulsing electronic"],
  grounded_drama: ["minimal piano", "quiet cinematic"],
};

export type MusicLink = { label: string; kind: "music" | "effect"; url: string };

/** Pixabay searches for this trope: what the research says is working first, then the app's own. */
export function pixabayLinks(trope: Trope, moods: readonly string[] = []): MusicLink[] {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
  const terms = [...new Set([...moods.map(clean), ...MUSIC[trope]].filter(Boolean))].slice(0, 4);
  return [
    ...terms.map((t) => ({
      label: t,
      kind: "music" as const,
      url: `https://pixabay.com/music/search/${encodeURIComponent(t)}/`,
    })),
    { label: "riser", kind: "effect", url: "https://pixabay.com/sound-effects/search/riser/" },
  ];
}
