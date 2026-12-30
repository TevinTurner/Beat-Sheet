/**
 * Every setting the web app reads, by name only. Values live in Vercel's
 * Environment Variables (and a local .env.local that git ignores), never in the repo.
 */
export const PUBLIC_ENV = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] as const;

export const SERVER_ENV = ["OWNER_EMAIL", "WORKER_URL", "WORKER_SHARED_SECRET"] as const;

// OWNER_EMAIL is read by src/lib/auth.ts; WORKER_URL and WORKER_SHARED_SECRET by src/lib/worker.ts.

export type EnvName = (typeof PUBLIC_ENV)[number] | (typeof SERVER_ENV)[number];

/** Names from `names` that are missing or blank in `env`. Never returns values. */
export function missingEnv(names: readonly string[], env: Record<string, string | undefined>): string[] {
  return names.filter((name) => !env[name]?.trim());
}

/** Server-only names must never be exposed to the browser. */
export function isBrowserSafe(name: string): boolean {
  return name.startsWith("NEXT_PUBLIC_") && !/SECRET|SERVICE|PRIVATE/i.test(name);
}
