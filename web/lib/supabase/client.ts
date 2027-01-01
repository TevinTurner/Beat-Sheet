"use client";

import { createBrowserClient } from "@supabase/ssr";

/** The browser's Supabase client: the signed-in owner's session, guarded by row-level security. */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
