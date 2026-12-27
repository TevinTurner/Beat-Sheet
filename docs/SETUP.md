# Setting up the accounts (milestone 0)

**Status: done, December 27, 2026.** Supabase (Free, US East), Google sign-in (Testing, one test user), sign-ups off with the owner account created first, Vercel (Hobby, Root Directory `web`, holding page deployed), and Modal (Starter, $5 spend limit, the `beat-sheet` secret; `modal run` printed `{'ok': True, 'ffmpeg': True}`). The steps below stay as the record, and for setting it up again.

What you do by hand, once. Keys go into each service's own settings, never into a chat, an email or this repo. Service menus move around, so if a button below has a slightly different name, look for the closest match, or ask.

You need: your Google account (the one address that will be allowed into Beat Sheet) and a card for Modal (it isn't charged inside the free credit).

## 1. Supabase (the vault)

1. Go to supabase.com and sign in with GitHub or Google.
2. **New project.** Name: `beat-sheet`. Plan: **Free**. Region: the one closest to you (for example *East US*).
3. Set a strong database password and save it in your password manager. Beat Sheet never needs it, but Supabase asks for it.
4. When the project is ready, open **Project Settings → API keys** and keep the tab open. You'll need:
   - the **Project URL** and the **publishable key**: these go into Vercel (they are safe for the browser);
   - the **secret key**: this goes **only** into Modal (step 4). Never paste it anywhere else.

## 2. Google sign-in

1. Go to console.cloud.google.com and create a project called `beat-sheet`.
2. **APIs & Services → OAuth consent screen:** user type **External**, app name *Beat Sheet*, your email as the support contact. Leave it in **Testing** and add your own Google address as the only **test user**. That's a fourth lock: Google itself refuses everyone else.
3. **Credentials → Create credentials → OAuth client ID:** type **Web application**.
   - **Authorized redirect URI:** copy it from Supabase → **Authentication → Sign In / Providers → Google** (it ends in `/auth/v1/callback`).
4. Copy the **Client ID** and **Client secret** into that same Google panel in Supabase, and turn Google on.
5. In Supabase → **Authentication → Users → Add user → Create new user**, add your own Google address (long random password you'll never use, **Auto Confirm User** ticked). Do this first: once sign-ups are off, Supabase would refuse even you.
6. Then in **Authentication → Sign In / Providers**, turn **off** "Allow new users to sign up". (Milestone 1 adds the allowlist and the row-level rules.)

### Sign-in addresses (added in milestone 1)

In Supabase → **Authentication → URL Configuration**:
- **Site URL:** the app's Vercel address (`https://….vercel.app`).
- **Redirect URLs:** add `https://….vercel.app/auth/callback` and `http://localhost:3000/auth/callback`.

Supabase only sends you back to addresses on this list; anything else falls back to the Site URL.

## 3. Vercel (the front desk)

1. Go to vercel.com, sign in with GitHub, plan **Hobby**.
2. **Add New → Project →** import `TevinTurner/Beat-Sheet`.
3. **Root Directory:** `web`. Leave the framework as Next.js.
4. **Environment Variables** (in newer Vercel: Settings → Environments → Production): add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from step 1, and `OWNER_EMAIL` (your Google address). The rest arrive in milestone 2.
5. **Deploy.** You get a private `….vercel.app` address showing the Beat Sheet holding page. It isn't linked from anywhere, and it tells search engines not to list it.

## 4. Modal (the lab)

1. Go to modal.com and sign up with GitHub. Plan: **Starter**. Add the card.
2. **Settings → Usage and billing:** set a **spend limit of $5**.
3. **Secrets → Create new secret → Custom**, named `beat-sheet`, with:
   - `SUPABASE_URL`: the Project URL from step 1;
   - `SUPABASE_SECRET_KEY`: the secret key from step 1.
   (`ANTHROPIC_API_KEY` is added in milestone 3, `WORKER_SHARED_SECRET` in milestone 2.)
4. Check it works, from your Mac, in `worker/`: `python3 -m venv .venv`, `source .venv/bin/activate`, `pip install -e .`, `modal setup`, then `modal run beat_sheet_worker/app.py`. It should print `{'ok': True, 'ffmpeg': True}`.

## When you're done

Tell me "accounts are set up". Don't send any of the keys: I don't need to see them, and the app reads them from each service. Then milestone 1 (sign-in and the vault) can start.

## If a key ever leaks

Rotate it straight away in the service it came from (Supabase, Google, Modal or Anthropic), then update it wherever it's stored (Vercel or Modal). The repo checks every pull request for keys, but rotating is the real fix.
