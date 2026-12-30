import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/api";
import { collectionName, COLLECTION_NAME_MAX } from "@/lib/collections";
import { createClient } from "@/lib/supabase/server";

/** Makes a collection: { name }. */
export async function POST(request: NextRequest) {
  const owner = await guard(request);
  if (owner instanceof NextResponse) return owner;
  const body = await request.json().catch(() => null);
  const name = collectionName(body?.name);
  if (!name) return fail(400, `Give the collection a name (up to ${COLLECTION_NAME_MAX} characters).`);

  const supabase = await createClient();
  const { data, error } = await supabase.from("collections").insert({ name }).select("id, name").single();
  if (error?.code === "23505") return fail(409, "You already have a collection with that name.");
  if (error || !data) return fail(500, "Couldn't make the collection. Try again.");
  return NextResponse.json(data);
}
