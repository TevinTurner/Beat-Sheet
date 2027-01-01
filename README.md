# BeatSheet

An AI-first short-drama trailer, fan-edit and finishing studio, made by Small Hours Pictures. A single-owner console: load your dailies, set the cut, and the AI directs it.

**Stack:** Next.js 15 (App Router), TypeScript (strict), Tailwind CSS, Supabase (Google sign-in, Postgres with row-level security, private storage) and Zod. Built for Vercel.

## What works now: 01 DAILIES

- **Sign-in:** Google only, locked to one account (`OWNER_EMAIL`). Any other Google account is signed out the moment it comes back.
- **Dailies lightbox:** drop MP4 or MOV clips, an MP3 or WAV score and a PNG watermark, all in one go. Each file is checked, then kept in the browser: nothing is uploaded, so there's no serverless size limit. Every clip gets a still at 0.5 s and its length.
- **Control strip:** frame (9:16 or 16:9), cut format, genre and trope, a director's note of up to 300 characters, and **Auto-direct beat sheet**, which holds the session and opens **02 SCREENING** (a placeholder until the AI step is built).
- **Series profile:** title, default frame, genre and color LUT, plus a watermark PNG kept in private storage.

## Layout

| Path | What's there |
| --- | --- |
| `web/` | The Next.js app (Vercel's root directory). |
| `web/middleware.ts` | The owner lock on every page and API route. |
| `web/lib/security.ts` | Zod schemas for files, the director's note and the profile; the rate limiter. |
| `web/components/beatsheet/` | The console: rail, lightbox, control strip, profile drawer. |
| `supabase/migrations/` | The database: tables, row-level security, the private `brand-assets` bucket. |
| `legacy/` | The previous version of Beat Sheet (the CapCut-style editor, its Modal worker, docs and migrations), kept for reference. |

## Set up

1. **Supabase:** apply `supabase/migrations/001_init_beatsheet.sql`, then add the owner's email in the SQL editor:
   `insert into private.owner (email) values ('<owner email, lowercase>');`
2. **Google sign-in:** create an OAuth client (Web application) in Google Cloud, with Supabase's callback address as its redirect URI (shown under Authentication → Sign In / Providers → Google). Turn the Google provider on in Supabase and paste the client ID and secret there, never in this repo.
3. **Redirect addresses:** in Supabase, Authentication → URL Configuration, set the Site URL to the app's address and add `<app address>/auth/callback` (and `http://localhost:3000/auth/callback` for local work).
4. **Environment:** copy `web/.env.example` to `web/.env.local` locally, or set the same three variables in Vercel.
5. Run it: `cd web && npm install && npm run dev`.

## Checks

```
cd web
npm run typecheck
npm run lint
npm test
npm run build
```

And before every commit, from the repository root: `bash scripts/check-secrets.sh`.

## Security

- Google sign-in only, for one account: checked in the callback, in the middleware, in each API route and in the database (a restrictive row-level security policy on top of `auth.uid() = user_id`), so even a stranger holding a Google session can't read or write anything.
- Media never leaves the browser in 01 DAILIES. The watermark goes straight from the browser to a private bucket, into the owner's own folder.
- The director's note is stripped of control characters and angle brackets and wrapped in `<user_director_note>` before it reaches a prompt.
- Strict security headers on every route (CSP, frame denial, no sniffing, a locked-down permissions policy, HSTS).
- No secrets in this repository: keys live in Vercel and Supabase settings only.
