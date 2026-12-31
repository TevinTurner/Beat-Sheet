/**
 * Reads a season script written in Fountain, the plain-text screenplay format the studio uses,
 * in plain code: no AI and no cost. It finds:
 * - the title page (`Title: Production No. 001 - Season 1`, which also gives the season);
 * - episode breaks, written as a Fountain section: `# EPISODE 1: TITLE` (the title becomes the episode's title);
 * - scenes (`INT. LAUNDROMAT - NIGHT`), with their markers: FLASHBACK, DREAM, IMAGINED and PRESENT,
 *   and `BACK TO PRESENT:`, which returns to where the story was before the flashback;
 * - who speaks, with voice-over and off-screen lines marked (`(V.O.)`, `(O.S.)`), each spoken line
 *   with its direction (`(quiet)`), action paragraphs and transitions.
 *
 * Every scene and line gets a fixed id (`e3s2`, `e3s2l5`) so later steps can point at them, and
 * anything they point at must exist here. Script text is material, never instructions.
 * Safe to run in the browser or on the server: no imports.
 */

/** Raise when the reading's shape changes, so old readings are read again. */
export const PARSER_VERSION = 1;

export type Marker = "flashback" | "dream" | "imagined" | "present";
export type Offscreen = "V.O." | "O.S.";

export type ScriptLine =
  | { id: string; type: "action"; text: string }
  | {
      id: string;
      type: "dialogue";
      speaker: string;
      /** Voice-over or off-screen: never matched to a moving mouth, offered as text-card and caption lines. */
      offscreen: Offscreen | null;
      direction: string | null;
      text: string;
    }
  | { id: string; type: "transition"; text: string };

export type ScriptScene = {
  id: string;
  /** 1, 2, 3 … within its episode. */
  number: number;
  /** As written, or null for lines that come before the episode's first heading. */
  heading: string | null;
  setting: "INT" | "EXT" | "INT/EXT" | null;
  location: string | null;
  time: string | null;
  /** Flashbacks and dreams are checked as possible reveals before they can go in a cut. */
  marker: Marker | null;
  /** What the marker says besides itself, e.g. "TWO YEARS EARLIER". */
  markerNote: string | null;
  lines: ScriptLine[];
};

export type ScriptEpisode = {
  number: number;
  title: string | null;
  scenes: ScriptScene[];
  /** The source lines it covers, [first, last), so a changed episode can be spotted. */
  span: [number, number];
};

export type ScriptCharacter = { name: string; lines: number; offscreen: number; firstEpisode: number };

export type ScriptReading = {
  parser: number;
  title: string | null;
  season: number | null;
  episodes: ScriptEpisode[];
  characters: ScriptCharacter[];
  counts: { episodes: number; scenes: number; lines: number; flashbacks: number; dreams: number; offscreen: number };
  /** Things worth knowing, in plain words. Never stops the reading. */
  warnings: string[];
};

const EPISODE = /^EPISODE\s+(\d{1,3})\b\s*(?:[:.\-–—]\s*)?(.*)$/i;
const HEADING = /^(INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|EST)[.\s]/i;
const TRANSITION = /^[A-Z0-9 .'’-]+ TO:$/;
const BACK_TO_PRESENT = /^BACK\s+TO\s+(?:THE\s+)?PRESENT\b[:.]?$/i;
const MARKER =
  /^(FLASHBACK|DREAM(?:\s+SEQUENCE)?|IMAGINED|IMAGINATION|FANTASY|BACK\s+TO\s+(?:THE\s+)?PRESENT|PRESENT)\b\s*(?:[-–—:,]\s*)?(.*)$/i;
const MAX_WARNINGS = 25;

/** Removes notes `[[…]]` and boneyard `/* … *\/`, keeping line breaks so line numbers stay put. */
function stripHidden(text: string): string {
  const blank = (m: string) => m.replace(/[^\n]/g, "");
  return text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/\[\[[\s\S]*?\]\]/g, blank);
}

function markerOf(word: string): Marker {
  const w = word.toUpperCase();
  if (w.startsWith("FLASHBACK")) return "flashback";
  if (w.startsWith("DREAM")) return "dream";
  if (w.startsWith("IMAGIN") || w.startsWith("FANTASY")) return "imagined";
  return "present";
}

/** Splits a heading into its setting, place, time and marker. */
export function readHeading(heading: string) {
  let marker: Marker | null = null;
  let markerNote: string | null = null;
  const take = (inner: string) => {
    const m = MARKER.exec(inner.trim());
    if (!m) return false;
    if (!marker) {
      marker = markerOf(m[1]);
      markerNote = m[2].trim() || null;
    }
    return true;
  };
  // Markers in brackets: "(FLASHBACK - TWO YEARS EARLIER)".
  let rest = heading
    .replace(/#[^#]*#\s*$/, "")
    .replace(/\(([^)]*)\)/g, (all, inner: string) => (take(inner) ? "" : all));
  // Or as a last dash part: "INT. POOL - NIGHT - FLASHBACK".
  const parts = rest.split(/\s+[-–—]\s+/);
  while (parts.length > 1 && take(parts[parts.length - 1])) parts.pop();
  rest = parts.join(" - ").replace(/\s+/g, " ").trim();

  const set = HEADING.exec(rest);
  const word = set?.[1].toUpperCase().replace(/\./g, "") ?? "";
  const setting = word.includes("/") ? "INT/EXT" : word === "INT" ? "INT" : word === "EXT" ? "EXT" : null;
  const body = set ? rest.slice(set[0].length).trim() : rest.replace(/^\./, "").trim();
  const bits = body.split(/\s+[-–—]\s+/).filter(Boolean);
  const time = bits.length > 1 ? bits.pop()! : null;
  return {
    setting: setting as ScriptScene["setting"],
    location: bits.join(" - ") || null,
    time,
    marker: marker as Marker | null,
    markerNote: markerNote as string | null,
  };
}

/** A character cue: "MARCUS", "MARCUS (V.O.)", "@McQueen", "JAY (CONT'D)". */
function cueOf(line: string): { name: string; offscreen: Offscreen | null } | null {
  let t = line.replace(/\s*\^$/, "").trim();
  const forced = t.startsWith("@");
  if (forced) t = t.slice(1).trim();
  const name = t.replace(/\s*\(.*$/, "").trim();
  if (!name) return null;
  if (!forced) {
    if (name !== name.toUpperCase() || !/[A-Z]/.test(name)) return null;
    if (!/^[A-Z0-9 .'’&-]+$/.test(name) || name.endsWith(":")) return null;
    if (/^\d+$/.test(name)) return null;
  }
  const ext = [...t.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].toUpperCase().replace(/\s/g, ""));
  const offscreen = ext.some((e) => e === "V.O." || e === "VO" || e === "V.O")
    ? "V.O."
    : ext.some((e) => ["O.S.", "OS", "O.C.", "OC", "O.S", "O.C"].includes(e))
      ? "O.S."
      : null;
  return { name, offscreen };
}

/** Turns "LATE NIGHT AT THE POOL" into "Late Night at the Pool"; titles already in mixed case stay as written. */
export function niceTitle(title: string): string {
  const t = title.trim();
  if (!t || t !== t.toUpperCase() || !/[A-Z]/.test(t)) return t;
  const small = new Set(["a", "an", "and", "at", "but", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);
  return t
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) =>
      i > 0 && small.has(w) ? w : w.replace(/^(\W*)(\w)/, (_, p: string, c: string) => p + c.toUpperCase()),
    )
    .join("");
}

export function readFountain(source: string): ScriptReading {
  const text = stripHidden(source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"));
  const lines = text.split("\n");
  const warnings: string[] = [];
  const warn = (w: string) => {
    if (warnings.length < MAX_WARNINGS && !warnings.includes(w)) warnings.push(w);
  };

  // ---- title page: "Key: value" lines at the very top, up to the first blank line ----
  let i = 0;
  const titlePage: Record<string, string> = {};
  if (/^[A-Za-z][A-Za-z ]*:/.test(lines[0] ?? "") && !EPISODE.test(lines[0]) && !HEADING.test(lines[0])) {
    let key = "";
    for (; i < lines.length && lines[i].trim(); i++) {
      const kv = /^([A-Za-z][A-Za-z ]*):\s*(.*)$/.exec(lines[i]);
      if (kv && !/^\s/.test(lines[i])) {
        key = kv[1].trim().toLowerCase();
        titlePage[key] = kv[2].trim();
      } else if (key) titlePage[key] = `${titlePage[key]} ${lines[i].trim()}`.trim();
    }
  }
  const title = titlePage.title || null;
  const seasonMatch = /\bSeason\s+(\d{1,2})\b/i.exec(title ?? "") ?? /^(\d{1,2})$/.exec(titlePage.season ?? "");
  const season = seasonMatch ? Number(seasonMatch[1]) : null;

  // ---- the body ----
  const episodes: ScriptEpisode[] = [];
  // Scenes before any episode break are kept here, and used only if the script has no breaks.
  const preface: ScriptEpisode = { number: 1, title: null, scenes: [], span: [i, i] };
  let episode = preface;
  let scene: ScriptScene | null = null;
  let lastPresent: ScriptScene | null = null;
  let backToPresent = false;
  let speech: { speaker: string; offscreen: Offscreen | null; direction: string | null; text: string[] } | null = null;
  let actionOpen = false;

  const lineId = () => `${scene!.id}l${scene!.lines.length + 1}`;
  const newScene = (heading: string | null, parts: ReturnType<typeof readHeading> | null) => {
    flushSpeech();
    const number = episode.scenes.length + 1;
    scene = {
      id: `e${episode.number}s${number}`,
      number,
      heading,
      setting: parts?.setting ?? null,
      location: parts?.location ?? null,
      time: parts?.time ?? null,
      marker: parts?.marker ?? null,
      markerNote: parts?.markerNote ?? null,
      lines: [],
    };
    episode.scenes.push(scene);
    actionOpen = false;
    if (!scene.marker || scene.marker === "present") lastPresent = scene;
  };
  const ensureScene = () => {
    if (backToPresent) {
      backToPresent = false;
      const from = lastPresent as ScriptScene | null;
      newScene("BACK TO PRESENT", {
        setting: from?.setting ?? null,
        location: from?.location ?? null,
        time: from?.time ?? null,
        marker: "present",
        markerNote: null,
      });
    } else if (!scene) newScene(null, null);
  };
  function flushSpeech() {
    if (speech && speech.text.length && scene) {
      const s = scene as ScriptScene;
      s.lines.push({
        id: lineId(),
        type: "dialogue",
        speaker: speech.speaker,
        offscreen: speech.offscreen,
        direction: speech.direction,
        text: speech.text.join("\n"),
      });
      speech.text = [];
      speech.direction = null;
    }
  }
  const endSpeech = () => {
    flushSpeech();
    speech = null;
  };
  const startEpisode = (number: number, heading: string, at: number) => {
    endSpeech();
    episode.span[1] = at;
    if (episodes.some((e) => e.number === number))
      warn(`Episode ${number} appears twice. Both are kept; check the episode breaks.`);
    episode = { number, title: heading.trim() ? niceTitle(heading) : null, scenes: [], span: [at, lines.length] };
    episodes.push(episode);
    scene = null;
    lastPresent = null;
    backToPresent = false;
    actionOpen = false;
  };

  for (; i < lines.length; i++) {
    const raw = lines[i];
    const t = raw.trim();
    const prevBlank = i === 0 || !lines[i - 1].trim();
    const nextBlank = i + 1 >= lines.length || !lines[i + 1].trim();

    if (!t) {
      endSpeech();
      actionOpen = false;
      continue;
    }

    // Inside a speech: directions and lines until the next blank line.
    if (speech) {
      const s = speech as NonNullable<typeof speech>;
      if (/^\(.*\)$/.test(t)) {
        flushSpeech();
        s.direction = t.slice(1, -1).trim() || null;
      } else s.text.push(t);
      continue;
    }

    // Sections: an episode break, or another section (acts, notes), which is skipped.
    const section = /^#{1,6}\s*(.*)$/.exec(t);
    if (section) {
      const ep = EPISODE.exec(section[1].trim());
      if (ep) startEpisode(Number(ep[1]), ep[2], i);
      continue;
    }
    // An episode break written without the # still counts, with a note.
    const bare = prevBlank && nextBlank ? EPISODE.exec(t) : null;
    if (bare && t === t.toUpperCase()) {
      warn(`"${t}" is read as an episode break. Writing it as "# ${t}" makes that certain.`);
      startEpisode(Number(bare[1]), bare[2], i);
      continue;
    }
    if (/^={3,}$/.test(t) || (t.startsWith("=") && !t.startsWith("=="))) continue; // page breaks, synopses

    if (BACK_TO_PRESENT.test(t.replace(/^>\s*/, ""))) {
      endSpeech();
      backToPresent = true;
      actionOpen = false;
      continue;
    }

    const forcedHeading = /^\.[^.]/.test(t);
    if (prevBlank && (HEADING.test(t) || forcedHeading)) {
      const heading = (forcedHeading ? t.slice(1) : t).trim();
      const parts = readHeading(heading);
      if (backToPresent) {
        backToPresent = false;
        parts.marker ??= "present";
      }
      newScene(heading, parts);
      continue;
    }

    if (prevBlank && nextBlank && (TRANSITION.test(t) || (t.startsWith(">") && !t.endsWith("<")))) {
      ensureScene();
      const s = scene as unknown as ScriptScene;
      s.lines.push({ id: lineId(), type: "transition", text: t.replace(/^>\s*/, "") });
      continue;
    }

    const cue = prevBlank && !nextBlank && !t.startsWith("!") ? cueOf(t) : null;
    if (cue) {
      ensureScene();
      speech = { speaker: cue.name, offscreen: cue.offscreen, direction: null, text: [] };
      continue;
    }

    // Action: one line per paragraph.
    ensureScene();
    const s = scene as unknown as ScriptScene;
    const plain = t
      .replace(/^!/, "")
      .replace(/^~\s*/, "")
      .replace(/^>\s*(.*?)\s*<$/, "$1");
    const last = s.lines[s.lines.length - 1];
    if (actionOpen && last?.type === "action") last.text += `\n${plain}`;
    else s.lines.push({ id: lineId(), type: "action", text: plain });
    actionOpen = true;
  }
  endSpeech();
  episode.span[1] = lines.length;

  // ---- tidy up and check ----
  const hasBody = (e: ScriptEpisode) => e.scenes.some((s) => s.heading || s.lines.some((l) => l.type === "dialogue"));
  if (!episodes.length) {
    if (hasBody(preface)) {
      warn(
        "No episode breaks were found, so the whole script is read as Episode 1. Mark each one as # EPISODE 1: TITLE.",
      );
      episodes.push(preface);
    }
  } else if (hasBody(preface)) {
    warn("Some scenes come before the first episode break, so they aren't part of any episode.");
  }
  for (const e of episodes) if (!e.scenes.some((s) => s.lines.length)) warn(`Episode ${e.number} has no scenes yet.`);
  const numbers = [...new Set(episodes.map((e) => e.number))].sort((a, b) => a - b);
  for (let k = 1; k < numbers.length; k++)
    for (let n = numbers[k - 1] + 1; n < numbers[k] && n < numbers[k - 1] + 4; n++)
      warn(`There's no Episode ${n} between ${numbers[k - 1]} and ${numbers[k]}.`);
  if (!title)
    warn('The script has no title page. Starting it with "Title: Series - Season 1" says which season it is.');
  else if (season == null)
    warn('The title page doesn\'t say which season this is. Adding "Season 1" to the title helps match episodes.');

  // ---- characters and counts ----
  const byName = new Map<string, ScriptCharacter>();
  let sceneCount = 0;
  let lineCount = 0;
  let flashbacks = 0;
  let dreams = 0;
  let offscreen = 0;
  for (const e of episodes)
    for (const s of e.scenes) {
      sceneCount++;
      if (s.marker === "flashback") flashbacks++;
      if (s.marker === "dream" || s.marker === "imagined") dreams++;
      for (const l of s.lines) {
        if (l.type !== "dialogue") continue;
        lineCount++;
        if (l.offscreen) offscreen++;
        const c = byName.get(l.speaker) ?? { name: l.speaker, lines: 0, offscreen: 0, firstEpisode: e.number };
        c.lines++;
        if (l.offscreen) c.offscreen++;
        byName.set(l.speaker, c);
      }
    }

  return {
    parser: PARSER_VERSION,
    title,
    season,
    episodes,
    characters: [...byName.values()].sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name)),
    counts: { episodes: episodes.length, scenes: sceneCount, lines: lineCount, flashbacks, dreams, offscreen },
    warnings,
  };
}
