/**
 * How many pieces a set of files holds: a watermarked copy and its original are one piece. A copy
 * whose original isn't in the set (left out of a collection, or deleted) still counts as one.
 */
export function pieceCount(files: { id: string; source_file_id?: string | null }[]): number {
  const ids = new Set(files.map((f) => f.id));
  return files.filter((f) => !f.source_file_id || !ids.has(f.source_file_id)).length;
}
