/** Collections: hand-picked sets of files across series and episodes. A file can be in several. */
export const COLLECTION_NAME_MAX = 80;

/** A collection's name, tidied, or null if it's empty or too long. */
export function collectionName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= COLLECTION_NAME_MAX ? name : null;
}
