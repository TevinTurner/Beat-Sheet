import "server-only";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { isOwnerEmail } from "./owner";
import { checkRateLimit } from "./security";
import { createClient } from "./supabase/server";

export const fail = (status: number, error: string, headers?: HeadersInit) =>
  NextResponse.json({ error }, { status, headers });

/**
 * Every API route starts here: the owner's session (checked again after the middleware), then the
 * rate limit. Returns the user and a Supabase client, or the response to send.
 */
export async function guard(
  route: string,
  perMinute = 20,
): Promise<{ user: User; supabase: Awaited<ReturnType<typeof createClient>> } | NextResponse> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isOwnerEmail(user.email)) return fail(403, "Owner only.");
  const limit = checkRateLimit(`${user.id}:${route}`, perMinute);
  if (!limit.ok)
    return fail(429, "Too many requests. Wait a moment and try again.", {
      "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)),
    });
  return { user, supabase };
}
