import type { CameraMotion, Doodle, TextStyle, Transition } from "./edl-schema";
import type { DirectRequest } from "./edl-schema";

export type CutFormat = DirectRequest["cutFormat"];
export type GenreTrope = DirectRequest["genreTrope"];

/** How long and how busy each cut format is. */
export type FormatRules = {
  targetSec: number;
  /** The total may land anywhere in this range. */
  rangeSec: [number, number];
  beats: [number, number];
  structure: string;
};

export const FORMATS: Record<CutFormat, FormatRules> = {
  "15s Suspense Trailer": {
    targetSec: 15,
    rangeSec: [12.5, 17.5],
    beats: [5, 9],
    structure:
      "Cold-open hook in the first 1.5 s, escalate, one held breath, then cut out on the strongest unanswered question. No resolution.",
  },
  "30s Velocity Fan Edit": {
    targetSec: 30,
    rangeSec: [26, 34],
    beats: [10, 16],
    structure:
      "Hook, build on the music's beats, a drop or turn near the middle, a faster run, then a held final image. Cuts land on beats or energy peaks.",
  },
  "Scene Cut": {
    targetSec: 45,
    rangeSec: [20, 75],
    beats: [3, 10],
    structure:
      "One scene told cleanly in story order: establish, the exchange, the reaction that matters most. Let dialogue play; cut on reactions.",
  },
};

/** The editing rules for one genre or trope. */
export type GenrePlaybook = {
  holdSec: [number, number];
  /** The speed for slow-motion holds, or null when slow motion isn't part of the style. */
  sloMoSpeed: number | null;
  sloMoOn: string | null;
  transitions: Transition[];
  motions: CameraMotion[];
  /** Overlays this genre may use ("none" is always allowed). */
  doodles: Doodle[];
  /** Overlays unlock only when the director's note asks for them. */
  doodlesOnRequest: boolean;
  textStyles: TextStyle[];
  blackout: "required" | "encouraged" | "optional";
  rules: string[];
};

const tender: GenrePlaybook = {
  holdSec: [2.5, 3.5],
  sloMoSpeed: 0.35,
  sloMoOn: "eye contact, near-touches and almost-kisses",
  transitions: ["cut", "cross_dissolve", "dip_to_black"],
  motions: ["slow_push_in", "static", "subtle_drift"],
  doodles: ["heartstopper_leaves", "electric_sparks", "floating_hearts"],
  doodlesOnRequest: false,
  textStyles: ["none", "hook_title", "whisper_caption", "timestamp_typewriter"],
  blackout: "optional",
  rules: [
    "Hold emotional reactions for 2.5 to 3.5 seconds of screen time.",
    "Use 0.35x smooth slow motion on eye contact and near-touches (set smoothSloMo true).",
    "Prefer cross_dissolve and dip_to_black between emotional beats; plain cuts elsewhere.",
    "Use slow_push_in on charged looks.",
    "Sketch overlays go only on tender or charged moments, at most a third of the beats.",
  ],
};

const polished: GenrePlaybook = {
  holdSec: [1.5, 2.4],
  sloMoSpeed: 0.35,
  sloMoOn: "entrances and power moves",
  transitions: ["cut", "cross_dissolve", "dip_to_black"],
  motions: ["slow_push_in", "static", "subtle_drift"],
  doodles: ["heartstopper_leaves", "electric_sparks", "floating_hearts", "comic_split_panel", "tension_scribbles"],
  doodlesOnRequest: true,
  textStyles: ["none", "hook_title", "whisper_caption", "timestamp_typewriter"],
  blackout: "encouraged",
  rules: [
    "Polished pacing: 1.5 to 2.4 seconds per beat.",
    "Use 0.35x slow motion on entrances (set smoothSloMo true).",
    "Include one blackoutVoiceover beat for an inner monologue when a clip has dialogue.",
    "No sketch overlays (doodleOverlay none) unless the director's note asks for them.",
  ],
};

export const PLAYBOOKS: Record<GenreTrope, GenrePlaybook> = {
  "BL / Slow-Burn": tender,
  "K-Drama": tender,
  "Coming-of-Age": {
    holdSec: [1.5, 2.2],
    sloMoSpeed: null,
    sloMoOn: null,
    transitions: ["cut", "cross_dissolve", "dip_to_black"],
    motions: ["subtle_drift", "static", "slow_push_in"],
    doodles: ["heartstopper_leaves", "comic_split_panel"],
    doodlesOnRequest: false,
    textStyles: ["none", "timestamp_typewriter", "hook_title", "whisper_caption"],
    blackout: "optional",
    rules: [
      "Nostalgic montage pacing: 1.5 to 2.2 seconds per beat.",
      'Use at least one timestamp_typewriter card, e.g. "SUMMER \'26".',
      "Prefer subtle_drift camera motion.",
    ],
  },
  "Rom-Com": {
    holdSec: [1.0, 1.5],
    sloMoSpeed: null,
    sloMoOn: null,
    transitions: ["cut", "flash_white", "cross_dissolve"],
    motions: ["quick_punch", "static", "subtle_drift"],
    doodles: ["tension_scribbles", "floating_hearts"],
    doodlesOnRequest: false,
    textStyles: ["none", "impact_caption", "hook_title", "whisper_caption"],
    blackout: "optional",
    rules: [
      "Snappy comedic reaction cuts: 1.0 to 1.5 seconds per beat.",
      "Use quick_punch on reactions and punchlines.",
    ],
  },
  Revenge: {
    holdSec: [0.8, 1.2],
    sloMoSpeed: null,
    sloMoOn: null,
    transitions: ["cut", "flash_white", "glitch", "dip_to_black"],
    motions: ["quick_punch", "static", "slow_push_in"],
    doodles: [],
    doodlesOnRequest: false,
    textStyles: ["none", "impact_caption", "hook_title", "whisper_caption"],
    blackout: "required",
    rules: [
      "Fast confrontation cuts: 0.8 to 1.2 seconds per beat.",
      "Use flash_white and glitch transitions on hits.",
      "Exactly one blackoutVoiceover beat for a whispered threat or vow (when any clip has dialogue).",
      "No sketch overlays: doodleOverlay is always none.",
    ],
  },
  "Billionaire / CEO": polished,
  "Professor / Campus": polished,
};

/** Words in a director's note that ask for sketch overlays. */
const DOODLE_WORDS =
  /\b(doodle|sketch|overlay|leaf|leaves|spark|sparks|heart|hearts|scribble|scribbles|comic|panel)\b/i;

export type Rules = {
  format: FormatRules;
  playbook: GenrePlaybook;
  /** The overlays actually allowed for this cut, always including "none". */
  doodles: Doodle[];
};

export function rulesFor(cutFormat: CutFormat, genre: GenreTrope, directorNote = ""): Rules {
  const playbook = PLAYBOOKS[genre];
  const unlocked = !playbook.doodlesOnRequest || DOODLE_WORDS.test(directorNote);
  return {
    format: FORMATS[cutFormat],
    playbook,
    doodles: ["none", ...(unlocked ? playbook.doodles : [])],
  };
}

/** The playbook as plain rules for the prompt. Deterministic: the same inputs give the same text. */
export function playbookText(cutFormat: CutFormat, genre: GenreTrope, directorNote = ""): string {
  const { format, playbook, doodles } = rulesFor(cutFormat, genre, directorNote);
  const lines = [
    `CUT FORMAT: ${cutFormat}`,
    `- Total screen time ${format.rangeSec[0]} to ${format.rangeSec[1]} s (aim for ${format.targetSec} s). Screen time of a beat = (trimEndSec - trimStartSec) / speedMultiplier.`,
    `- ${format.beats[0]} to ${format.beats[1]} beats.`,
    `- Shape: ${format.structure}`,
    `GENRE / TROPE: ${genre}`,
    ...playbook.rules.map((r) => `- ${r}`),
    `- Allowed transitionIn: ${playbook.transitions.join(", ")}.`,
    `- Allowed cameraMotion: ${playbook.motions.join(", ")}.`,
    `- Allowed doodleOverlay: ${doodles.join(", ")}.`,
    `- Allowed textStyle: ${playbook.textStyles.join(", ")}.`,
  ];
  return lines.join("\n");
}
