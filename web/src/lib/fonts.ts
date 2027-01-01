/** Series fonts: what a font file is, where it's kept, and how a Google font is fetched. No server or browser APIs here. */

export const FONT_ROLES = ["title", "companion"] as const;
export type FontRole = (typeof FONT_ROLES)[number];
export const FONT_ROLE_LABEL: Record<FontRole, string> = { title: "Title font", companion: "Companion font" };
export const FONT_ROLE_HINT: Record<FontRole, string> = {
  title: "Titles and black cards.",
  companion: "Captions and plain lines.",
};
/** What each role shows in its sample line. */
export const FONT_SAMPLE: Record<FontRole, string> = {
  title: "THIS FRIDAY",
  companion: "Who keeps a key like this?",
};

export const FONT_MAX_BYTES = 10 * 1024 * 1024;
export type FontFormat = "ttf" | "otf" | "woff2";
export const FONT_MIME: Record<FontFormat, string> = { ttf: "font/ttf", otf: "font/otf", woff2: "font/woff2" };

/** Recognises a font file by its first bytes, not its name. */
export function sniffFont(bytes: Uint8Array): FontFormat | null {
  if (bytes.length < 4) return null;
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (tag === "OTTO") return "otf";
  if (tag === "wOF2") return "woff2";
  if ((bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) || tag === "true") return "ttf";
  return null;
}

/** The format a file name says it is, or null for anything else (.woff, .zip and so on). */
export function fontFormatFromName(name: string): FontFormat | null {
  const m = /\.(ttf|otf|woff2)$/i.exec(name.trim());
  return m ? (m[1].toLowerCase() as FontFormat) : null;
}

/** A readable family name from a file name: "PlayfairDisplay-Bold.woff2" becomes "Playfair Display Bold". */
export function familyFromFileName(name: string): string {
  const stem = name
    .trim()
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  return (stem || "Uploaded font").slice(0, 80);
}

/**
 * A Google Fonts family name as typed, tidied, or null if it can't be one. Only letters, digits and
 * spaces, which is every Google Fonts family; this also keeps the request the server makes plain.
 */
export function cleanGoogleFamily(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").trim();
  return /^[A-Za-z0-9][A-Za-z0-9 ]{0,59}$/.test(name) ? name : null;
}

/** The Google Fonts stylesheet for one weight of a family. Asked for without a browser name, it lists one whole TTF. */
export function googleCssUrl(family: string, weight: 400 | 700): string {
  const name = family.replace(/ /g, "+");
  return `https://fonts.googleapis.com/css2?family=${name}${weight === 700 ? ":wght@700" : ""}`;
}

/** The font file a Google Fonts stylesheet points to, only if it's on Google's font host. */
export function fontUrlFromCss(css: string): string | null {
  const m = /url\((https:\/\/fonts\.gstatic\.com\/[A-Za-z0-9/._-]+\.ttf)\)/.exec(css);
  return m ? m[1] : null;
}

/** Every font file is kept at <owner id>/fonts/<font id>.<format>, chosen by the server. */
export function fontPath(ownerId: string, fontId: string, format: FontFormat): string {
  return `${ownerId}/fonts/${fontId}.${format}`;
}

/** The name a font is loaded under in the browser, unique per font so a new one never shows a cached old one. */
export function fontFace(fontId: string): string {
  return `bs-font-${fontId.replace(/-/g, "").slice(0, 12)}`;
}

/** A series font ready to use in the browser: its name, its face and a short-lived link. */
export type FontView = {
  id: string;
  role: FontRole;
  family: string;
  source: "google" | "file";
  face: string;
  url: string;
};
export type SeriesFonts = { title: FontView | null; companion: FontView | null };
export const NO_FONTS: SeriesFonts = { title: null, companion: null };

/** Well-known Google Fonts families to pick from; any other family name can be typed. */
export const SUGGESTED_FONTS = [
  "Anton",
  "Bebas Neue",
  "Archivo Black",
  "Oswald",
  "Playfair Display",
  "DM Serif Display",
  "Abril Fatface",
  "Bodoni Moda",
  "Cormorant Garamond",
  "Libre Baskerville",
  "Special Elite",
  "Courier Prime",
  "Space Mono",
  "VT323",
  "Permanent Marker",
  "Rubik Mono One",
  "Syne",
  "Unbounded",
  "Inter",
  "Instrument Sans",
  "DM Sans",
  "Work Sans",
  "IBM Plex Sans",
  "Manrope",
  "Outfit",
  "Lato",
  "Source Serif 4",
  "Newsreader",
] as const;
