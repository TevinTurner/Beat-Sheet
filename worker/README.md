# Beat Sheet: worker

The lab from `../docs/architecture.html`: a Python worker on Modal that does the heavy video work. It is the only piece that holds the Supabase secret key.

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
ruff check .
pytest                                  # the thumbnail tests use ffmpeg if it's installed
modal run -m beat_sheet_worker.app      # needs a Modal account; prints {"ok": true, "ffmpeg": true}
```

Secrets are set in Modal → Secrets (one secret named `beat-sheet`), never in this repo. Their names are in `beat_sheet_worker/security.py` (`WORKER_SECRETS`).

## Thumbnails (milestone 2)

After an upload is confirmed, the web app sends `POST /thumbnail {"fileId"}` with the `x-worker-secret` header. The worker checks the secret, answers at once, and in the background:

1. reads the file's row and downloads the original from the private `vault` bucket;
2. makes a 480-pixel-wide JPEG with ffmpeg: a shrunk copy for stills and logos, and for episodes the most typical frame of the few seconds about 10% in, which skips black frames and title cards;
3. saves it to `<owner>/thumbs/<file>.jpg` in the same bucket, so the owner-only storage rules cover it;
4. records the path in `files.thumb_path`.

Scripts and songs get no thumbnail. If the worker is down, uploads still work; run the catch-up (step 4 below) later.

### Setting it up (once)

1. In Modal → Secrets → `beat-sheet`, add `WORKER_SHARED_SECRET`: a random value of at least 32 characters (for example from `openssl rand -hex 32`). The secret also needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
2. Deploy: `modal deploy -m beat_sheet_worker.app`. Modal prints the web address of `beat-sheet-worker`.
3. In Vercel → Environment Variables, set `WORKER_URL` to that address and `WORKER_SHARED_SECRET` to the same value as in Modal, then redeploy.
4. Make thumbnails for files uploaded before this, from the `worker` folder: `modal run -m beat_sheet_worker.app::catch_up`. It waits until they're all made and prints counts, for example `{'found': 5, 'made': 5, 'skipped': 0, 'failed': 0}`.
