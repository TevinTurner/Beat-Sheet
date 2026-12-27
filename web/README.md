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
- `src/app/library/upload.ts`: resumable uploads straight to Supabase Storage (6 MB pieces, signed per path).
