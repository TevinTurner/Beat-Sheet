import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (name.length < 1 || name.length > 80) return fail(400, "Give the folder a name (up to 80 characters).");

  const supabase = await createClient();
  const { data, error } = await supabase.from("folders").insert({ name }).select("id, name").single();
  if (error) return fail(500, "Couldn't create the folder.");
  return NextResponse.json(data);
}
