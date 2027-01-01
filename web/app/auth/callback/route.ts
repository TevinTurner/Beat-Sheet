import { NextResponse, type NextRequest } from "next/server";
import { isOwnerEmail } from "@/lib/owner";
import { createClient } from "@/lib/supabase/server";

/**
 * Google sends the owner back here with a one-time code. Exchange it for a session, then keep the
 * session only if it's the owner's account: anyone else is signed out straight away.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  if (!code) {
    // Supabase or Google sent an error instead of a code: pass its reason on to the sign-in page.
    const to = new URL("/login", origin);
    const reason = searchParams.get("error_description") ?? searchParams.get("error");
    to.searchParams.set("error", reason ? "provider" : "missing_code");
    if (reason) to.searchParams.set("reason", reason.slice(0, 200));
    return NextResponse.redirect(to);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL("/login?error=exchange_failed", origin));

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isOwnerEmail(user?.email)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/login?error=unauthorized_owner", origin));
  }
  return NextResponse.redirect(new URL("/", origin));
}
