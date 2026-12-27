// A plain check that the server is up. It reveals nothing about configuration.
export function GET() {
  return Response.json({ ok: true });
}
