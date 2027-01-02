# Beat Sheet: web app

The Next.js app: the editing desk and the front desk from `../docs/architecture.html`.

```bash
npm ci
npm run dev        # http://localhost:3000
npm run lint
npm run typecheck
npm test
npm run build
```

Settings are listed by name in `.env.example`; values go in Vercel or a local `.env.local` (ignored by git). On Vercel, set the project's Root Directory to `web`.

## What's where

- `src/proxy.ts`: refreshes the Supabase session on every request.
- `src/lib/auth.ts`: `getOwner()` and `requireOwnerPage()`; the owner check (`OWNER_EMAIL`, case-insensitive) fails closed when the setting is missing.
- `src/lib/api.ts`: the guard every API route uses (same-site origin, JSON only, signed-in owner).
- `src/lib/files.ts`: what each kind of file may be, recognising a file by its first bytes, filing guesses from names (S01E03, "logo"), safe storage paths, limits.
- `src/app/page.tsx` and `src/app/auth/*`: sign-in with Google, the callback, sign-out.
- `src/app/api/*`: new series and folders, reserving uploads, checking a finished upload, moving and deleting files.
- `src/app/library/*`: the Library. Narrow windows (under 1,000 px) get the menu button and slide-in menu; file rows rearrange with container queries so every control stays reachable. "Logos" (next to All files) shows once there's a logo.
- `src/agents/creativeDirectorAgent.ts`: the creative director. Writes each request to Claude and checks each answer; no network and no database, so it's all covered by tests. The worker makes the paid call.
- `src/lib/director-data.ts` and `director-run.ts`: load what the agent needs, and run its steps as rows in `director_jobs` (one at a time per cut). `POST /api/cuts/[id]/director` starts a step; the page calls it with `collect` to check an answer that has come back.
- `src/lib/audio-router.ts` and `variant-play.ts`: where each song starts, swaps, dips and goes silent, and the same as levels for the player.
- `src/app/cuts/[id]/abc/*`: pick a style, music and inspiration, then make A, B and C. They play in Dailies, Screening Room (`?tab=screening&set=<cut>`).
- `src/agents/keyArtAgent.ts`: the Release page's two Claude steps, looking at frames and writing captions. They run through `director-run.ts` like the others.
- `src/lib/key-art.ts`, `poster-layout.ts` and `collage.ts`: which frames go on what, where words and watermark sit, and the collage shapes. Plain arithmetic, all covered by tests. `paint.ts` draws them in the browser, previews and files alike.
- `src/app/cuts/[id]/release/*`: posters, collages and captions. Its free steps are `POST /api/cuts/[id]/key-art`.
- `src/lib/soul-merges.ts`: the Lightbox's saved Soul Cinema prompts, always compiled on the server.
- `src/app/library/upload.ts`: resumable uploads straight to Supabase Storage (6 MB pieces, signed per path).
