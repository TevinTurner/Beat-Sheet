import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getOwner, type Owner } from "./auth";

export function fail(status: number, message: string) {
  return NextResponse.json({ error: message }, { status });
}

/**
 * Guards every API route: same-site JSON requests only (blocks cross-site form posts),
 * then the signed-in owner. Returns the owner, or a response to send back.
 */
export async function guard(request: NextRequest): Promise<Owner | NextResponse> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    if (!origin || origin !== request.nextUrl.origin) return fail(403, "Requests must come from Beat Sheet itself.");
    if (request.method !== "DELETE" && !request.headers.get("content-type")?.startsWith("application/json"))
      return fail(415, "Send JSON.");
  }
  const owner = await getOwner();
  if (!owner) return fail(401, "Please sign in again.");
  return owner;
}

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
