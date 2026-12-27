import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const body = await request.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (title.length < 1 || title.length > 120) return fail(400, "Give the series a name (up to 120 characters).");

  const supabase = await createClient();
  const { data, error } = await supabase.from("series").insert({ title }).select("id, title").single();
  if (error) return fail(500, "Couldn't create the series.");
  return NextResponse.json(data);
}
