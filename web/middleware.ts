import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isOwnerEmail } from "@/lib/owner";

const PUBLIC_PATHS = ["/login", "/auth/callback"];

/**
 * Locks every page and API route to the owner. Refreshes the Supabase session cookie, then checks
 * both a signed-in user and the owner's email. Pages redirect to /login; API routes get 403 JSON.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const isApi = pathname.startsWith("/api/");

  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    if (isPublic) return response;
    return isApi
      ? NextResponse.json({ error: "Not configured." }, { status: 503 })
      : NextResponse.redirect(new URL("/login?error=not_configured", request.url));
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  // getUser() checks the token with Supabase Auth; never trust the cookie alone.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const allowed = Boolean(user) && isOwnerEmail(user?.email);

  if (isPublic) {
    // The owner doesn't need the sign-in page.
    if (allowed && pathname === "/login") return NextResponse.redirect(new URL("/", request.url));
    return response;
  }
  if (allowed) return response;

  if (isApi) return NextResponse.json({ error: "Owner only." }, { status: 403 });
  const to = new URL("/login", request.url);
  if (user) to.searchParams.set("error", "unauthorized_owner");
  return NextResponse.redirect(to);
}

export const config = {
  // Everything except Next's build files and static files.
  // /ort holds the open-source ONNX runtime for the in-browser transcriber: public files, no data.
  matcher: ["/((?!_next/static|_next/image|ort/|favicon.ico|icon.svg|robots.txt).*)"],
};
