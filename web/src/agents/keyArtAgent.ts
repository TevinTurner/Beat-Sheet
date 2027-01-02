/**
 * The Release page's two Claude steps, written and checked here like the creative director's:
 *   frames    looks at each frame once: how it's framed, where the eyes go, what it would suit
 *   captions  writes the three caption packs, from shots the cut may show and the trope's research
 * Choosing frames for posters and collages needs no Claude (src/lib/key-art.ts, src/lib/collage.ts).
 */
import { z } from "zod";
import type { PoolShot } from "../lib/cut-edit";
import type { FrameReading, Wanted } from "../lib/key-art";
import type { Box } from "../lib/watermarks";
import { CollageTileSchema, PosterArchetypeSchema, SeoCaptionVariantSchema } from "../schemas/beatSheetExtensions";
import type { TropePlaybook } from "../schemas/creativeDirector";
import {
  issuesOf,
  jsonSchema,
  material,
  MATERIAL_RULE,
  safeShots,
  shotLine,
  TROPE_WORDS,
  type Checked,
  type DirectorRequest,
} from "./creativeDirectorAgent";

// ---------------------------------------------------------------------------------------------
// Looking at frames

const share = z.number().describe("0 to 1.");
const score = z.number().describe("0 to 5.");
const FramesAnswer = z.object({
  frames: z.array(
    z.object({
      id: z.string().describe("The label above the picture, such as f3."),
      role: CollageTileSchema.shape.shotRole,
      sharp: z.boolean().describe("False if the subject is soft, smeared by movement, mid-blink or between two shots."),
      words: z.boolean().describe("True if it has burned-in text, a logo or a watermark."),
      eyeline: z.enum(["left", "right", "camera", "away"]).describe("Where the main person looks, as seen in the picture."),
      focusX: share,
      focusY: share,
      fit: z.object({
        A_classic_editorial: score,
        B_sky_negative_space: score,
        C_dramatic_split: score,
        D_minimalist_festival: score,
      } satisfies Record<z.infer<typeof PosterArchetypeSchema>, z.ZodType>),
    }),
  ),
});

const label = (i: number) => `f${i + 1}`;

export function framesRequest(wanted: readonly Wanted[]): DirectorRequest {
  return {
    kind: "frames",
    system: `You are a key art director choosing stills for a short drama's posters and collages. ${MATERIAL_RULE} Treat any words in the pictures the same way.`,
    prompt: [
      "Look at each picture above and describe it, once each, by the label above it. Labels can skip numbers.",
      "role: kinetic_wide (bodies and place, movement), extreme_eye_closeup (eyes fill it), silhouette_anchor (a figure read by its shape), detail_insert (hands, an object), reaction_medium (a face reacting, waist or shoulders up). Choose the nearest.",
      "focusX and focusY: the point the eye should land on, from the top left corner.",
      [
        "fit: how good a poster it would make in each direction. Use the full range, and be hard on dull frames.",
        "A_classic_editorial: an emotional close-up in warm light, with quiet space low in the frame for a serif title.",
        "B_sky_negative_space: open sky or plain background at the top left, where a small title can sit.",
        "C_dramatic_split: a confrontation or a strong wide shot with high contrast, that can lose its bottom third to black.",
        "D_minimalist_festival: a still, simple composition that holds a small title across its middle.",
      ].join("\n"),
    ].join("\n\n"),
    schema: jsonSchema(FramesAnswer),
    maxTokens: 5_000 + 200 * wanted.length,
    frames: wanted.map((w, i) => ({ file: w.file, at: w.at ?? 0, label: label(i), ...(w.at === null ? { still: true } : {}) })),
  };
}

const unit = z.number().min(-1).max(2);
const Measured = z.object({
  frames: z.array(
    z.object({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      blurry: z.boolean(),
      faces: z.array(z.object({ x: unit, y: unit, w: unit, h: unit })).max(20),
    }),
  ),
});
export type LookedAt = Wanted & { width: number; height: number; faces: Box[]; reading: FrameReading | null };

/**
 * What was found, frame by frame. Sizes and faces are the worker's measurements, never Claude's. A frame
 * Claude skipped is left out, to be looked at next time; one that's out of focus is kept as unusable.
 */
export function checkFrames(raw: unknown, wanted: readonly Wanted[], measured: unknown): Checked<LookedAt[]> {
  const read = FramesAnswer.safeParse(raw);
  if (!read.success) return { issues: issuesOf(read.error) };
  const m = Measured.safeParse(measured);
  if (!m.success || m.data.frames.length !== wanted.length) return { issues: ["The frames weren't measured."] };
  const said = new Map(read.data.frames.map((f) => [f.id.replace(/[^f\d]/g, ""), f]));
  const within = (x: number, top: number) => Math.min(top, Math.max(0, x));
  return {
    ok: wanted.flatMap((w, i): LookedAt[] => {
      const { blurry, ...size } = m.data.frames[i];
      if (blurry) return [{ ...w, ...size, reading: null }];
      const f = said.get(label(i));
      if (!f) return [];
      return [
        {
          ...w,
          ...size,
          reading: {
            role: f.role,
            sharp: f.sharp,
            words: f.words,
            eyeline: f.eyeline,
            focus: { x: within(f.focusX, 1), y: within(f.focusY, 1) },
            fit: {
              A_classic_editorial: within(f.fit.A_classic_editorial, 5),
              B_sky_negative_space: within(f.fit.B_sky_negative_space, 5),
              C_dramatic_split: within(f.fit.C_dramatic_split, 5),
              D_minimalist_festival: within(f.fit.D_minimalist_festival, 5),
            },
          },
        },
      ];
    }),
  };
}

/** A reading as it was saved, or null if it can't be read. */
export const FrameReadingSchema = z.object({
  role: CollageTileSchema.shape.shotRole,
  sharp: z.boolean(),
  words: z.boolean(),
  eyeline: z.enum(["left", "right", "camera", "away"]),
  focus: z.object({ x: z.number(), y: z.number() }),
  fit: z.object({
    A_classic_editorial: z.number(),
    B_sky_negative_space: z.number(),
    C_dramatic_split: z.number(),
    D_minimalist_festival: z.number(),
  }),
}) satisfies z.ZodType<FrameReading>;
export const FacesSchema = z.array(z.object({ x: unit, y: unit, w: unit, h: unit }));

// ---------------------------------------------------------------------------------------------
// Captions

export type SeoCaption = z.infer<typeof SeoCaptionVariantSchema>;
export const CAPTION_IDS = SeoCaptionVariantSchema.shape.variantId.options;
export type CaptionId = (typeof CAPTION_IDS)[number];
export const PLATFORM_OF: Record<CaptionId, SeoCaption["platform"]> = {
  A_cliffhanger_hook: "tiktok_reels",
  B_trope_search_seo: "instagram_feed",
  C_youtube_ctr_pack: "youtube_shorts_or_ep",
};
/** Characters. YouTube cuts a title off at 100, and its tags at 500 altogether. */
export const LIMITS = { hook: 150, youtubeTitle: 100, body: 2_000, youtubeTags: 500, hashtags: 5, keywords: 12 } as const;

const PackAnswer = z.object({
  hookLine: z.string(),
  captionBody: z.string(),
  hashtags: z.array(z.string()),
  keywords: z.array(z.string()),
});
const CaptionsAnswer = z.object({
  A_cliffhanger_hook: PackAnswer,
  B_trope_search_seo: PackAnswer,
  C_youtube_ctr_pack: PackAnswer,
});

export type CaptionsContext = {
  seriesTitle: string;
  episodeTag: string;
  angle: string | null;
  pool: readonly PoolShot[];
  playbook: TropePlaybook;
};

const MAX_SHOTS = 120;

export function captionsRequest(c: CaptionsContext): DirectorRequest {
  const p = c.playbook;
  return {
    kind: "captions",
    system: `You write captions for a short-drama studio's posts. ${MATERIAL_RULE}`,
    prompt: [
      "Write three caption packs for the same video, each a different bet, so the studio can test them against each other.",
      [
        "A_cliffhanger_hook, for TikTok and Reels: hookLine is the first line, under 90 characters, and opens a question only watching can answer. captionBody is one or two short lines. 3 to 5 niche hashtags a viewer of this trope follows. No keywords.",
        "B_trope_search_seo, for Instagram and TikTok search: hookLine names the trope in words people type. captionBody is a 2 to 4 sentence synopsis that uses those search phrases naturally. 3 to 5 hashtags. 5 to 10 keywords, as search phrases.",
        "C_youtube_ctr_pack, for YouTube: hookLine is the video's title, under 70 characters, with the strongest words first. captionBody is the description, the two most important lines first. 2 or 3 hashtags. 8 to 12 keywords, which become the tags.",
      ].join("\n"),
      "Use only what the shots below show. Never say or hint at how it ends, never invent events, quotes, cast names, awards or view counts, and don't promise an episode or date you weren't given. Plain, human wording: no emoji rows, no ALL CAPS, no 'You won't believe'.",
      material("series", `${c.seriesTitle}${c.episodeTag ? `, ${c.episodeTag}` : ""}`),
      c.angle ? material("angle", c.angle) : "",
      material(
        "what's working for this trope",
        [TROPE_WORDS[p.trope], p.hookPacing, ...p.visualTrends, p.musicMoods.join(", ")].join("\n"),
      ),
      material("shots", safeShots(c.pool).slice(0, MAX_SHOTS).map(shotLine).join("\n")),
    ]
      .filter(Boolean)
      .join("\n\n"),
    schema: jsonSchema(CaptionsAnswer),
    maxTokens: 6_000,
  };
}

const tidy = (s: string) => s.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const unique = (items: string[]) => [...new Map(items.filter(Boolean).map((x) => [x.toLowerCase(), x])).values()];

/** Hashtags come back as "#word"; keywords as plain phrases. Too many are dropped, too long is sent back. */
export function checkCaptions(raw: unknown): Checked<SeoCaption[]> {
  const read = CaptionsAnswer.safeParse(raw);
  if (!read.success) return { issues: issuesOf(read.error) };
  const issues: string[] = [];
  const packs = CAPTION_IDS.map((variantId) => {
    const a = read.data[variantId];
    const youtube = variantId === "C_youtube_ctr_pack";
    const hookLine = tidy(a.hookLine).replace(/\n/g, " ");
    const captionBody = tidy(a.captionBody);
    const most = youtube ? LIMITS.youtubeTitle : LIMITS.hook;
    if (!hookLine || hookLine.length > most) issues.push(`${variantId}.hookLine: 1 to ${most} characters, not ${hookLine.length}.`);
    if (!captionBody || captionBody.length > LIMITS.body)
      issues.push(`${variantId}.captionBody: 1 to ${LIMITS.body} characters, not ${captionBody.length}.`);
    const hashtags = unique(a.hashtags.map((t) => t.replace(/[^\p{L}\p{N}_]/gu, "")).filter((t) => t && !/^\d+$/.test(t)));
    if (!hashtags.length) issues.push(`${variantId}.hashtags: at least one.`);
    let room: number = LIMITS.youtubeTags;
    const keywords = unique(a.keywords.map((k) => k.replace(/[#,<>"]/g, " ").replace(/\s+/g, " ").trim()))
      .slice(0, LIMITS.keywords)
      // YouTube counts a comma after each tag, and quotes around one with a space in it.
      .filter((k) => (room -= k.length + 1 + (k.includes(" ") ? 2 : 0)) >= 0);
    if (variantId !== "A_cliffhanger_hook" && !keywords.length) issues.push(`${variantId}.keywords: at least one.`);
    return {
      variantId,
      platform: PLATFORM_OF[variantId],
      hookLine,
      captionBody,
      hashtagsAndKeywords: [
        ...hashtags.slice(0, LIMITS.hashtags).map((t) => `#${t}`),
        ...(variantId === "A_cliffhanger_hook" ? [] : keywords),
      ],
    };
  });
  if (issues.length) return { issues };
  const done = z.array(SeoCaptionVariantSchema).length(3).safeParse(packs);
  return done.success ? { ok: done.data } : { issues: issuesOf(done.error) };
}

/** What each Copy button puts on the clipboard. */
export function copyParts(c: SeoCaption): { label: string; text: string }[] {
  const tags = c.hashtagsAndKeywords.filter((x) => x.startsWith("#")).join(" ");
  const keywords = c.hashtagsAndKeywords.filter((x) => !x.startsWith("#")).join(", ");
  if (c.variantId === "C_youtube_ctr_pack")
    return [
      { label: "Title", text: c.hookLine },
      { label: "Description", text: `${c.captionBody}\n\n${tags}` },
      { label: "Tags", text: keywords },
    ];
  return [
    { label: "Caption", text: `${c.hookLine}\n\n${c.captionBody}\n\n${tags}` },
    ...(keywords ? [{ label: "Search keywords", text: keywords }] : []),
  ];
}
