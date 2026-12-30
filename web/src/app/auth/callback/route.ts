import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { FRESH_SIGN_IN_COOKIE } from "@/lib/idle";
import { isOwnerEmail } from "@/lib/owner";

/** Google sends you back here. Only the owner's address stays signed in. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.redirect(new URL("/?e=signin", request.url));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return NextResponse.redirect(new URL("/?e=signin", request.url));

  if (!isOwnerEmail(data.user.email, process.env.OWNER_EMAIL)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/?e=not-allowed", request.url));
  }
  // A one-minute marker that tells the idle timer this is a fresh sign-in, so an old
  // "last active" time left from before can't sign you straight back out.
  const res = NextResponse.redirect(new URL("/library", request.url));
  res.cookies.set(FRESH_SIGN_IN_COOKIE, "1", { maxAge: 60, path: "/library", sameSite: "lax", secure: true });
  return res;
}
