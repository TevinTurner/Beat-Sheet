/** What can go in the vault, how it's recognised, and how it's filed. No server or browser APIs here. */

export const KINDS = ["episode", "still", "song", "logo", "inspo"] as const;
/** What can be uploaded to the library. Watermark logos go in Settings → Watermarks instead. */
export const UPLOAD_KINDS = ["episode", "still", "song"] as const;
/**
 * Kinds that always belong to the whole series, never a season or episode: its songs, which any
 * episode's promo can use, and inspiration (a trailer, poster or collage to take ideas from, added
 * from a cut's A, B and C page).
 */
export const SERIES_WIDE_KINDS: readonly string[] = ["song", "inspo"];
export const isSeriesWide = (kind: string) => SERIES_WIDE_KINDS.includes(kind);
export type Kind = (typeof KINDS)[number];

export const KIND_LABEL: Record<Kind, string> = {
  episode: "Episode",
  still: "Still",
  song: "Song",
  logo: "Logo",
  inspo: "Inspiration",
};

/** The Free plan's cap; raised with Supabase Pro in milestone 4. Matches the bucket's limit. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_BATCH = 50;
export const MAX_UPLOADS_PER_HOUR = 200;

export type Detected = "mp4" | "mov" | "m4a" | "jpeg" | "png" | "webp" | "mp3" | "wav" | "aac" | "text" | "unknown";

const MIME: Record<Exclude<Detected, "unknown">, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4a: "audio/mp4",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  text: "text/plain",
};

const ALLOWED: Record<Kind, Detected[]> = {
  episode: ["mp4", "mov"],
  still: ["jpeg", "png", "webp"],
  song: ["mp3", "wav", "m4a", "aac"],
  logo: ["png", "webp"],
  inspo: ["mp4", "mov", "jpeg", "png", "webp"],
};

const EXTENSIONS: Record<string, { kind: Kind; detected: Detected }> = {
  mp4: { kind: "episode", detected: "mp4" },
  m4v: { kind: "episode", detected: "mp4" },
  mov: { kind: "episode", detected: "mov" },
  jpg: { kind: "still", detected: "jpeg" },
  jpeg: { kind: "still", detected: "jpeg" },
  png: { kind: "still", detected: "png" },
  webp: { kind: "still", detected: "webp" },
  mp3: { kind: "song", detected: "mp3" },
  wav: { kind: "song", detected: "wav" },
  m4a: { kind: "song", detected: "m4a" },
  aac: { kind: "song", detected: "aac" },
};

export function extensionOf(name: string): string {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : "";
}

/** A first guess from the file name; the user can change it before uploading. */
export function guessKind(name: string): Kind | null {
  const ext = extensionOf(name);
  const hit = EXTENSIONS[ext];
  if (!hit) return null;
  return hit.kind;
}

/** The content type to send with the upload, from the extension. The real bytes are checked afterwards. */
export function mimeFromName(name: string): string | null {
  const hit = EXTENSIONS[extensionOf(name)];
  return hit ? MIME[hit.detected as Exclude<Detected, "unknown">] : null;
}

export function mimeOf(detected: Detected): string | null {
  return detected === "unknown" ? null : MIME[detected];
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.subarray(start, end));
}

/** Recognises a file by its first bytes (at least 16), not by its name. */
export function sniff(bytes: Uint8Array): Detected {
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
    const brand = ascii(bytes, 8, 12);
    if (brand === "qt  ") return "mov";
    if (brand.startsWith("M4A") || brand.startsWith("M4B")) return "m4a";
    return "mp4";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 4) === "PNG" && bytes[4] === 0x0d && bytes[5] === 0x0a)
    return "png";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF") {
    const form = ascii(bytes, 8, 12);
    if (form === "WEBP") return "webp";
    if (form === "WAVE") return "wav";
  }
  if (bytes.length >= 3 && ascii(bytes, 0, 3) === "ID3") return "mp3";
  if (bytes.length >= 2 && bytes[0] === 0xff) {
    // ADTS AAC: 1111 1111 1111 x00x
    if ((bytes[1] & 0xf6) === 0xf0) return "aac";
    // MPEG audio frame sync: 1111 1111 111x xxxx
    if ((bytes[1] & 0xe0) === 0xe0) return "mp3";
  }
  if (looksLikeText(bytes)) return "text";
  return "unknown";
}

function looksLikeText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  for (const b of bytes) {
    if (b === 0) return false;
    if (b < 0x09 || (b > 0x0d && b < 0x20 && b !== 0x1b)) return false;
  }
  try {
    // A cut at the end may split a character, so allow a short tail.
    new TextDecoder("utf-8", { fatal: true }).decode(trimPartialUtf8(bytes));
    return true;
  } catch {
    return false;
  }
}

function trimPartialUtf8(bytes: Uint8Array): Uint8Array {
  const end = bytes.length;
  for (let i = 1; i <= 3 && end - i >= 0; i++) {
    const b = bytes[end - i];
    if ((b & 0xc0) === 0xc0) return bytes.subarray(0, end - i); // a lead byte near the end: drop it and what follows
    if ((b & 0x80) === 0) break;
  }
  return bytes;
}

export function isAllowed(kind: Kind, detected: Detected): boolean {
  return ALLOWED[kind].includes(detected);
}

export function allowedDescription(kind: Kind): string {
  const names: Record<Kind, string> = {
    episode: "an MP4 or MOV video",
    still: "a JPEG, PNG or WebP image",
    song: "an MP3, WAV, M4A or AAC file",
    logo: "a PNG or WebP image (for transparency)",
    inspo: "an MP4 or MOV video, or a JPEG, PNG or WebP image",
  };
  return names[kind];
}

/** Reads an episode number from names like "S01E03", "E3", "Ep 03", "Episode 3", "ep03". */
export function guessEpisode(name: string): number | null {
  const base = name.replace(/\.[^.]+$/, "");
  const patterns = [/s\d{1,2}\s*[._-]?\s*e(\d{1,3})/i, /\bep(?:isode)?\s*[._-]?\s*(\d{1,3})\b/i, /\be(\d{1,3})\b/i];
  for (const p of patterns) {
    const m = p.exec(base);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 999) return n;
    }
  }
  return null;
}

/** Reads a season number from names like "S02E01" or "Season 2". */
export function guessSeason(name: string): number | null {
  const m = /\bs(\d{1,2})\s*[._-]?\s*e\d/i.exec(name) ?? /\bseason\s*[._-]?\s*(\d{1,2})\b/i.exec(name);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 99 ? n : null;
}

/** A storage-safe version of a file name: letters, digits, dots, dashes and underscores only. */
export function safeName(name: string): string {
  const ext = extensionOf(name);
  const stem = (ext ? name.trim().slice(0, -(ext.length + 1)) : name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return `${stem || "file"}${ext ? `.${ext}` : ""}`;
}

/** Every vault path is chosen by the server: <owner id>/<file id>/<safe name>. */
export function storagePath(ownerId: string, fileId: string, name: string): string {
  return `${ownerId}/${fileId}/${safeName(name)}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  // "1 GB", "1.5 GB", "1.25 GB": no trailing zeros, so the limit reads the same everywhere.
  return `${Number((n / 1024 / 1024 / 1024).toFixed(2))} GB`;
}

/**
 * Where the browser sends a signed, resumable (TUS) upload. Uploads that carry a signed token in
 * `x-signature` must go to the `/sign` route; the plain `/upload/resumable` route expects a signed-in
 * session and refuses them. Uses the direct storage hostname, which Supabase recommends for large files.
 */
export function signedUploadEndpoint(projectUrl: string): string {
  return `${projectUrl.replace(/\/+$/, "").replace(".supabase.co", ".storage.supabase.co")}/storage/v1/upload/resumable/sign`;
}

/** How long a view or download link works, in seconds. Long enough to watch an episode; short enough to be useless if shared. */
export const LINK_SECONDS = 10 * 60;

/** Thumbnails get longer links than views (an hour), since the Library may stay open a while. */
export const THUMB_SECONDS = 60 * 60;

/** Kinds the worker makes a thumbnail for. Songs keep their marked tiles. */
export const THUMB_KINDS: readonly string[] = ["still", "episode", "logo", "inspo"];

/** What the viewer shows for a file, from its kind and stored name. */
export type ViewAs = "image" | "video" | "audio";
export function viewAs(kind: string, name: string): ViewAs | null {
  if (kind === "still" || kind === "logo") return "image";
  if (kind === "episode") return "video";
  if (kind === "song") return "audio";
  const mime = mimeFromName(name);
  if (mime?.startsWith("image/")) return "image";
  if (mime?.startsWith("video/")) return "video";
  if (mime?.startsWith("audio/")) return "audio";
  return null;
}

/** Limits for what you can write on series, episodes and files. Match the database checks. */
export const LIMITS = {
  seriesTitle: 120,
  description: 2000,
  episodeTitle: 160,
  synopsis: 4000,
  fileName: 255,
  note: 2000,
} as const;

/** Trimmed text, or null for empty; undefined when the value isn't text or is too long. */
export function cleanText(value: unknown, max: number): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const text = value.replace(/\r\n?/g, "\n").trim();
  if (text.length > max) return undefined;
  return text || null;
}

/**
 * A new display name for a file. It must keep the file's own extension, so Beat Sheet still knows
 * what it is, and can't contain slashes or control characters. Returns null when it isn't usable.
 */
export function renamedFile(current: string, next: unknown): string | null {
  if (typeof next !== "string") return null;
  const name = next.trim();
  if (!name || name.length > LIMITS.fileName || /[\\/\u0000-\u001f]/.test(name)) return null;
  const ext = (n: string) => (n.includes(".") ? n.slice(n.lastIndexOf(".")).toLowerCase() : "");
  if (ext(name) !== ext(current) || name.toLowerCase() === ext(current)) return null;
  return name;
}

/** A title typed in capitals ("THE SPARE KEY") in title case ("The Spare Key"); any other title as typed. */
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
