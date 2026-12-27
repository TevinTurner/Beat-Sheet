import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { isOwnerEmail } from "./owner";

export type Owner = { id: string };

/**
 * The signed-in owner, or null. Checks the session with Supabase (getClaims verifies it,
 * unlike reading the cookie) and the one allowed address. The database checks again on every row.
 */
export async function getOwner(): Promise<Owner | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  if (!isOwnerEmail(claims.email as string | undefined, process.env.OWNER_EMAIL)) return null;
  return { id: claims.sub };
}

/** For pages: the owner, or back to the sign-in page. */
export async function requireOwnerPage(): Promise<Owner> {
  const owner = await getOwner();
  if (!owner) redirect("/");
  return owner;
}
