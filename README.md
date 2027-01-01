# BeatSheet

An AI-first short-drama trailer, fan-edit and finishing studio, made by Small Hours Pictures. A single-owner console: load your dailies, set the cut, and the AI directs it.

**Stack:** Next.js 15 (App Router), TypeScript (strict), Tailwind CSS, Supabase (Google sign-in, Postgres with row-level security, private storage) and Zod. Built for Vercel.

## What works now

### 01 DAILIES

- **Sign-in:** Google only, locked to one account (`OWNER_EMAIL`). Any other Google account is signed out the moment it comes back.
- **Dailies lightbox:** drop MP4 or MOV clips, an MP3 or WAV score and a PNG watermark, all in one go. Each file is checked, read in the browser, and saved straight from the browser to the private `dailies` storage bucket (never through a serverless function, so there's no serverless size limit). Files up to 50 MB are saved, the free plan's limit; bigger ones work for the session only. Each card shows **● SAVED** or the upload's progress, and the same file dropped again is reused. Every clip gets a still at 0.5 s and its length.
- **Control strip:** frame (9:16 or 16:9), cut format, genre and trope, a director's note of up to 300 characters, and **Auto-direct beat sheet**.
- **Series profile:** title, default frame, genre and color LUT, plus a watermark PNG kept in private storage.

### Auto-direct (the darkroom)

1. **Extracting dialogue, in the browser.** Each clip's sound is decoded with the Web Audio API and mixed to 16 kHz mono; its loudest moments are found; Whisper (`whisper-base`, running in a Web Worker through transformers.js) writes its dialogue with timestamps. The model downloads once (about 80 MB) and stays in the browser's cache. A clip with no sound is marked as such, without an error. The score's tempo, beats and peaks are read the same way. Clips with speech show **CLIP 01 • DIALOGUE DETECTED**; hover to read the lines.
2. **Applying the trope playbook.** The browser sends the director only metadata, the transcripts, the score's beats and a few small stills per clip (never the media), well under Vercel's 4.5 MB limit. `/api/direct` adds the deterministic pacing rules for the cut format and genre (`web/lib/genre-playbooks.ts`) and asks Claude Sonnet 5.6 for a plan in a strict schema (`web/lib/edl-schema.ts`).
3. **Generating posters and SEO.** The same plan carries the poster art direction and the social copy. The server cleans every string to plain text, fixes small slips, checks the plan against the footage and the playbook (`web/lib/plan-checks.ts`), and asks once more with the problems listed if it fails. The plan is saved to `projects`.

### 02 SCREENING

- **The cut:** a rough preview played from the dailies in the browser (trims, speeds, grade, transitions, camera moves, sketch overlays, on-screen text, blackout voiceovers with typewriter captions, the score ducked under dialogue), beside the beat list. **↻ Re-roll cut** asks for a different cut, reusing what was already heard.
- **Posters:** five drawn in the browser from the director's key frame, with no image model and no credits: two episode posters (2:3 and 9:16, with the episode badge), two series key art (2:3 and 16:9) and a 4:5 Instagram feed poster. No cast or billing block on any of them. Each downloads as a PNG.
- **Social copy:** Instagram Reels (hook, caption, hashtags), Story (sticker prompt, teaser) and YouTube (SEO title, description, tags), each ready to copy.
- **Spending:** every AI run's cost is recorded in `ai_usage`; Auto-direct pauses when the month reaches `AI_MONTHLY_CAP_USD` (default $10).

### Past cuts

Every cut Auto-direct makes is saved. **PAST CUTS // ARCHIVE**, under the control strip in 01 DAILIES, lists them newest first with what each cost. **Open** brings a cut back, on any device: its settings, beat list and social copy, and its clips, score and stamp fetched from storage, straight into 02 SCREENING. What was heard in each clip is kept with it, so a re-roll doesn't listen again. A clip that isn't in storage (cuts made before footage was kept, files over 50 MB, deleted files) can be dropped in the tray again: it links by file name and size, or by length.

### Stored footage

**STORED FOOTAGE // VAULT** lists every saved file with a storage meter (the free plan holds 1 GB). **Add to tray** brings a file back; **Delete** removes it from storage for good (it asks first).

## Layout

| Path | What's there |
| --- | --- |
| `web/` | The Next.js app (Vercel's root directory). |
| `web/middleware.ts` | The owner lock on every page and API route. |
| `web/lib/security.ts` | Zod schemas for files, the director's note and the profile; the rate limiter. |
| `web/lib/edl-schema.ts` | The director's plan: beats, poster plan, social kit; plain-text cleaning. |
| `web/lib/genre-playbooks.ts` | Pacing rules per cut format and genre. |
| `web/lib/audio-extractor.ts`, `audio-dsp.ts`, `transcribe.worker.ts` | Sound, peaks, tempo and dialogue, all in the browser. |
| `web/app/api/direct/route.ts` | The auto-director: owner check, rate limit, monthly cap, Claude, checks, save. |
| `web/app/api/cuts/route.ts`, `web/lib/past-cuts.ts` | The archive of saved cuts, and linking their clips again. |
| `web/lib/footage.ts` | The footage vault: direct uploads to private storage, reuse, download, delete. |
| `web/components/beatsheet/` | The console: rail, lightbox, control strip, darkroom, screening room, posters, social copy, profile drawer. |
| `supabase/migrations/` | The database: tables, row-level security, the private `brand-assets` bucket. |
| `legacy/` | The previous version of Beat Sheet (the CapCut-style editor, its Modal worker, docs and migrations), kept for reference. |

## Set up

1. **Supabase:** apply `supabase/migrations/001_init_beatsheet.sql`, `002_ai_usage.sql` and `003_footage.sql`, then add the owner's email in the SQL editor:
   `insert into private.owner (email) values ('<owner email, lowercase>');`
2. **Google sign-in:** create an OAuth client (Web application) in Google Cloud, with Supabase's callback address as its redirect URI (shown under Authentication → Sign In / Providers → Google). Turn the Google provider on in Supabase and paste the client ID and secret there, never in this repo.
3. **Redirect addresses:** in Supabase, Authentication → URL Configuration, set the Site URL to the app's address and add `<app address>/auth/callback` (and `http://localhost:3000/auth/callback` for local work).
4. **Environment:** copy `web/.env.example` to `web/.env.local` locally, or set the same variables in Vercel. `ANTHROPIC_API_KEY` is needed for Auto-direct; use a workspace with its own spending limit.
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
- Footage goes from the browser straight to the private `dailies` bucket, into the owner's own folder, never through a serverless function; the owner-only policies on the bucket and on `footage` refuse every other account and folder. Dialogue is transcribed on the owner's own machine. The director gets metadata, transcripts and small stills only, never the video files. The watermark goes to the private `brand-assets` bucket the same way.
- The director's note is stripped of control characters and angle brackets and wrapped in `<user_director_note>`; transcripts are wrapped in `<clip_dialogue>`; the system prompt treats both as material, never instructions. The model's reply must match a strict schema, and every string in it is cleaned to plain text before it's shown or saved.
- `/api/direct` is owner-only, rate-limited (4 a minute), capped by size (4 MB) and by the monthly AI budget.
- The in-browser transcriber's runtime is served from this app (`/ort`, copied from `onnxruntime-web` at build time); only the model files come from the Hugging Face hub. The CSP allows exactly that.
- Strict security headers on every route (CSP, frame denial, no sniffing, a locked-down permissions policy, HSTS).
- No secrets in this repository: keys live in Vercel and Supabase settings only.
