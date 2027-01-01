/**
 * The single-owner rule, shared by the middleware, the auth callback and the API routes.
 * Fails closed: with OWNER_EMAIL unset, nobody is the owner.
 */
export function isOwnerEmail(email: string | null | undefined): boolean {
  const owner = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!owner || !email) return false;
  return email.trim().toLowerCase() === owner;
}
