import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return new NextResponse(null, { status: 403 });
  const supabase = await createClient();
  await supabase.auth.signOut();
  // The idle timer posts reason=idle, so the sign-in page can say why.
  const form = await request.formData().catch(() => null);
  const e = form?.get("reason") === "idle" ? "timed-out" : "signed-out";
  return NextResponse.redirect(new URL(`/?e=${e}`, request.url), { status: 303 });
}
