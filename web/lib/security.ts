import { z } from "zod";

// ---------------------------------------------------------------------------------------------
// Text

/** Control characters (C0 and DEL) and angle brackets: stripped from anything a person types. */
const UNSAFE = /[\u0000-\u001F\u007F<>]/g;
const clean = (s: string) => s.replace(UNSAFE, "").trim();

/** The custom trope or director's note: up to 300 characters, cleaned. */
export const DirectorNoteSchema = z.string().max(300, "A director note is at most 300 characters.").transform(clean);

/**
 * Wraps the note in one XML element, so the prompt can treat it as data and never as instructions.
 * The note is cleaned first, so it can't contain "<" or ">" to close the element early.
 */
export function wrapDirectorNoteXML(note: string): string {
  const sanitized = DirectorNoteSchema.parse(note);
  return `<user_director_note>${sanitized}</user_director_note>`;
}

// ---------------------------------------------------------------------------------------------
// Media

export const MB = 1024 * 1024;

export type MediaKind = "video" | "audio" | "image";

/** What the lightbox accepts: each MIME type with its extensions, kind and size limit. */
export const MEDIA_RULES = {
  "video/mp4": { kind: "video", extensions: ["mp4"], maxBytes: 250 * MB },
  "video/quicktime": { kind: "video", extensions: ["mov"], maxBytes: 250 * MB },
  "audio/mpeg": { kind: "audio", extensions: ["mp3"], maxBytes: 50 * MB },
  "audio/wav": { kind: "audio", extensions: ["wav"], maxBytes: 50 * MB },
  "image/png": { kind: "image", extensions: ["png"], maxBytes: 5 * MB },
} as const satisfies Record<string, { kind: MediaKind; extensions: readonly string[]; maxBytes: number }>;

export type MediaMime = keyof typeof MEDIA_RULES;

/** Other names browsers give the same formats (Firefox and Safari report WAV and MP3 differently). */
const MIME_ALIASES: Record<string, MediaMime> = {
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/mp3": "audio/mpeg",
};

const EXTENSION_MIME: Record<string, MediaMime> = Object.fromEntries(
  Object.entries(MEDIA_RULES).flatMap(([mime, rule]) => rule.extensions.map((ext) => [ext, mime as MediaMime])),
);

export const ACCEPT_ATTRIBUTE = [
  ...Object.keys(MEDIA_RULES),
  ...Object.keys(EXTENSION_MIME).map((e) => `.${e}`),
].join(",");

const extensionOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
};

/**
 * A dropped file, described by its name, MIME type and size (a browser File fits this shape).
 * The extension must be one we accept, and the MIME type must agree with it. An empty MIME type
 * (some systems leave .mov blank) falls back to the extension's.
 */
export const MediaFileSchema = z
  .object({
    name: z.string().min(1).max(255),
    type: z.string().max(100),
    size: z.number().int().nonnegative(),
  })
  .transform((file, ctx) => {
    const ext = extensionOf(file.name);
    const byExtension = EXTENSION_MIME[ext];
    if (!byExtension) {
      ctx.addIssue({
        code: "custom",
        message: `${file.name}: .${ext || "?"} files aren't accepted. Drop MP4 or MOV video, MP3 or WAV audio, or a PNG watermark.`,
      });
      return z.NEVER;
    }
    const reported = file.type.toLowerCase();
    const mime: MediaMime | undefined = reported
      ? (MIME_ALIASES[reported] ?? (reported in MEDIA_RULES ? (reported as MediaMime) : undefined))
      : byExtension;
    if (!mime) {
      ctx.addIssue({ code: "custom", message: `${file.name}: the file type ${file.type} isn't accepted.` });
      return z.NEVER;
    }
    if (mime !== byExtension) {
      ctx.addIssue({
        code: "custom",
        message: `${file.name}: the name says .${ext} but the file says ${file.type}. Re-export it and try again.`,
      });
      return z.NEVER;
    }
    const rule = MEDIA_RULES[mime];
    if (file.size === 0) {
      ctx.addIssue({ code: "custom", message: `${file.name} is empty.` });
      return z.NEVER;
    }
    if (file.size > rule.maxBytes) {
      ctx.addIssue({
        code: "custom",
        message: `${file.name} is ${(file.size / MB).toFixed(1)} MB. ${rule.kind === "video" ? "Video" : rule.kind === "audio" ? "Audio" : "A PNG"} can be up to ${rule.maxBytes / MB} MB.`,
      });
      return z.NEVER;
    }
    return { ...file, mime, kind: rule.kind as MediaKind };
  });

export type MediaFile = z.output<typeof MediaFileSchema>;

// ---------------------------------------------------------------------------------------------
// Series profile

export const ASPECT_RATIOS = ["9:16", "16:9"] as const;
export const GENRES = [
  "BL / Slow-Burn",
  "Billionaire / CEO",
  "Professor / Campus",
  "Revenge",
  "K-Drama",
  "Coming-of-Age",
  "Rom-Com",
] as const;
export const LUTS = [
  { value: "moody_cinema", label: "Moody Cinema" },
  { value: "golden_hour_35mm", label: "Golden Hour 35mm" },
  { value: "high_contrast_noir", label: "High-Contrast Noir" },
  { value: "luxury_champagne", label: "Luxury Champagne" },
  { value: "daylight_pop", label: "Daylight Pop" },
] as const;
export const CUT_FORMATS = ["15s Suspense Trailer", "30s Velocity Fan Edit", "Scene Cut"] as const;

const LUT_VALUES = LUTS.map((l) => l.value) as [string, ...string[]];

export const SeriesProfileSchema = z.object({
  series_title: z
    .string()
    .transform(clean)
    .pipe(z.string().min(1, "Give the series a title.").max(60, "A series title is at most 60 characters.")),
  default_aspect_ratio: z.enum(ASPECT_RATIOS),
  default_genre: z.enum(GENRES),
  default_lut: z.enum(LUT_VALUES),
  /** Only ever the owner's own watermark file, or none. The route checks the folder is theirs. */
  watermark_storage_path: z
    .string()
    .regex(/^[0-9a-f-]{36}\/watermark\.png$/, "That isn't a watermark path.")
    .nullable(),
});

export type SeriesProfile = z.output<typeof SeriesProfileSchema>;

export const DEFAULT_PROFILE: SeriesProfile = {
  series_title: "UNTITLED SERIES",
  default_aspect_ratio: "9:16",
  default_genre: "BL / Slow-Burn",
  default_lut: "moody_cinema",
  watermark_storage_path: null,
};

// ---------------------------------------------------------------------------------------------
// Rate limiting

const hits = new Map<string, number[]>();

/**
 * A sliding-window limit: at most `limit` calls per `windowMs` for one identifier.
 * In memory, so each server instance counts on its own: a guard against runaway loops and casual
 * abuse, not a global quota.
 */
export function checkRateLimit(
  identifier: string,
  limit = 20,
  windowMs = 60_000,
  now = Date.now(),
): { ok: boolean; remaining: number; retryAfterMs: number } {
  const since = now - windowMs;
  const recent = (hits.get(identifier) ?? []).filter((t) => t > since);
  if (recent.length >= limit) {
    hits.set(identifier, recent);
    return { ok: false, remaining: 0, retryAfterMs: Math.max(0, (recent[0] ?? now) + windowMs - now) };
  }
  recent.push(now);
  hits.set(identifier, recent);
  if (hits.size > 10_000) {
    for (const [key, times] of hits) if (!times.some((t) => t > since)) hits.delete(key);
  }
  return { ok: true, remaining: limit - recent.length, retryAfterMs: 0 };
}
