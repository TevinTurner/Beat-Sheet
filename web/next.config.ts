import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Supabase is the only outside service the browser talks to directly (from milestone 1).
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Uploads go straight to Supabase Storage's direct host (<ref>.storage.supabase.co).
// The viewer shows stills, episodes and songs from short-lived signed links on the project URL.
const supabaseMedia = supabaseUrl ? ` ${supabaseUrl}` : "";
const supabaseOrigins = supabaseUrl
  ? ` ${supabaseUrl} ${supabaseUrl.replace(/^https:/, "wss:")} ${supabaseUrl.replace(".supabase.co", ".storage.supabase.co")}`
  : "";

// Content Security Policy without nonces (see node_modules/next/dist/docs/app/guides/content-security-policy.md).
// Fonts are self-hosted by next/font, so nothing loads from Google at run time. Series fonts are the
// app's own copies in private storage, read from short-lived signed links.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data:${supabaseMedia}`,
  `media-src 'self' blob:${supabaseMedia}`,
  `font-src 'self'${supabaseMedia}`,
  `connect-src 'self'${supabaseOrigins}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  // Off for now: every Beat Sheet page is private and per-request, so prerendering buys nothing.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // A private tool: keep it out of search engines.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
