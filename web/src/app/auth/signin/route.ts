import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Starts Google sign-in. Supabase sends you to Google, then back to /auth/callback. */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${request.nextUrl.origin}/auth/callback` },
  });
  if (error || !data.url) return NextResponse.redirect(new URL("/?e=signin", request.url));
  return NextResponse.redirect(data.url);
}
