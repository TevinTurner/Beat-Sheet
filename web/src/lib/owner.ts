/**
 * The app-level allowlist: one Google address, from the OWNER_EMAIL setting.
 * Fails closed: if the setting is missing, nobody is let in.
 */
export function isOwnerEmail(email: string | null | undefined, ownerEmail: string | null | undefined): boolean {
  const want = ownerEmail?.trim().toLowerCase();
  const got = email?.trim().toLowerCase();
  if (!want || !got) return false;
  return want === got;
}
