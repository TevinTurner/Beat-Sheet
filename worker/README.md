# Beat Sheet: worker

The lab from `../docs/architecture.html`: a Python worker on Modal that does the heavy video work. It is the only piece that holds the Supabase secret key.

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
ruff check .
pytest                                  # ffmpeg tests run if it's installed; face tests need YUNET_MODEL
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
4. Make thumbnails, shots and beats for files uploaded before this, from the `worker` folder: `modal run -m beat_sheet_worker.app::catch_up`. It waits until they're all made and prints counts, for example `{'found': 5, 'made': 5, 'skipped': 0, 'failed': 0, 'shots_and_beats': {'found': 2, 'done': 2, 'failed': 0}}`.

## Shots and beats (milestone 3)

When an episode or a song finishes uploading, the web app sends `POST /shots` or `POST /beats` with `{"fileId"}` and the shared secret. The worker answers at once, then in the background (`beat_sheet_worker/readings.py`) downloads the file and saves what it found in `media_readings` (working, then done or failed, with a plain reason):

- **Shots** (`shots.py`): PySceneDetect's colour-change detector finds each cut; flickers shorter than 0.4 s stay part of the shot around them. Saved as `{duration, fps, shots: [{start, end}]}` in seconds.
- **Beats** (`beats.py`): ffmpeg decodes the song to mono, and Beat This! finds the beats and downbeats (the first beat of each bar). The tempo is worked out from the steady gaps between beats. Saved as `{duration, bpm, beats, downbeats}`. It runs in its own image with the CPU build of PyTorch, so the other jobs stay small; its model is downloaded when the image is built and checked against a checksum.

Watermarked copies are skipped (they have the same shots as their original). The catch-up (`catch_up`, above) also reads every episode and song that has no shots or beats yet. Tests: `tests/test_shots_beats.py` (the real tools run when installed; set `BEAT_THIS_MODEL` to a local copy of the model to include the beats test).

## The setup check (milestone 3)

`modal run -m beat_sheet_worker.app::check_setup` (from the `worker` folder) checks that every secret in `beat-sheet` is set, that the Claude key works and can use the model the script reading will use (one free call: it asks for the model's details), that Supabase answers and has the script table, and that the prices written in `beat_sheet_worker/usage.py` still match Anthropic's public pricing page (so Settings → Usage keeps matching the Console; if they don't, it says which price to update). It prints names and plain answers, never a value, and ends with `All set.` or what needs attention. It spends nothing.

## The watermark station (milestone 2)

When files are chosen in the station, the web app makes one draft `watermark_jobs` row per file and sends `POST /faces {"jobId"}`. The worker finds the faces and records them in the job's `layout` (with their weights), so the station can draw the logo live; `web/src/lib/placement.ts` repeats `placement.py` exactly, and its test checks it against answers recorded from `placement.py` (`placement.fixture.json`; regenerate it if the placement rules change).

When Make is pressed, the web app sends `POST /watermark {"jobId"}` with the `x-worker-secret` header. The worker checks the secret, answers at once, and in the background (`beat_sheet_worker/watermark.py`):

1. marks the job working, then downloads the original and the chosen logo from the private `vault` bucket;
2. uses the faces recorded when the file was chosen, or finds them with YuNet (`faces.py`, which looks at each picture as it is and mirrored, so side-on faces are found; faces found by an older version of the finder are looked for again): once on a still; on an episode, about one frame a second (at most 60), each face weighted by how much of the episode it's in;
3. chooses the logo's box (`placement.py`): Near the action (close to the people, off every face, inside the area TikTok's and Instagram's buttons don't cover), Centre (the middle third, moved off faces) or Corner;
4. stamps the logo (`stamp.py`): Pillow for stills; ffmpeg for episodes, re-encoded with H.264 and the sound copied untouched, trying a smaller encode once if the result is over 50 MB;
5. saves the copy at `<owner>/<new id>/watermarked.<ext>` with a thumbnail, adds a `files` row next to the original (`source_file_id` points back to it), and marks the job done with the box and faces, so the station can show them.

If anything fails, the job is marked failed with a short reason, and the station offers Try again.

The face model is downloaded when the image is built, from OpenCV's model zoo, and the build stops unless it matches `MODEL_SHA256` in `faces.py`. It is never kept in this repo. To run the face tests locally, download it and set `YUNET_MODEL=/path/to/face_detection_yunet_2023mar.onnx`.

### Setting it up (once)

1. Apply the database changes in `supabase/migrations/20261230040000_m2_watermarks.sql` and `20261230050000_m2_watermark_drafts.sql`.
2. Redeploy the worker from the `worker` folder: `modal deploy -m beat_sheet_worker.app`. The first build takes a few minutes longer (OpenCV and the face model).
3. Nothing changes in Vercel: the station uses the same `WORKER_URL` and `WORKER_SHARED_SECRET`.
4. In Beat Sheet, open Settings → Watermarks and add your logo as a see-through PNG.

## Recently deleted (daily tidy-up)

Deleting a file in the Library only marks it (`files.deleted_at`); it waits in Recently deleted for 30 days and can be restored. Once a day `tidy_deleted` (a Modal schedule, `beat_sheet_worker/tidy.py`) removes files deleted more than 30 days ago: their stored file and thumbnail, then the row. It only ever touches files that have been in Recently deleted for more than 30 days. Then it removes deleted series (`series.deleted_at`) that have waited 30 days and no longer hold any files; their seasons and episodes go with them. `KEEP_DAYS` matches `web/src/lib/bulk.ts`.

### Setting it up (once)

1. Apply `supabase/migrations/20261231010000_m2_recently_deleted.sql`.
2. Redeploy the worker (`modal deploy -m beat_sheet_worker.app`); the schedule starts with it.

## Story notes (milestone 3, part C2)

When the owner presses **Read with AI** on a season script, the web app checks the monthly cap and sends `POST /story-notes {"fileId"}`. The worker (`beat_sheet_worker/story_notes.py`):

1. Labels the script with the parser's ids (`[e1s2]` for a scene, `[e1s2l3]` for a line) and counts its tokens with Claude's free counting endpoint.
2. Reserves the most the call can cost (all of it in, plus 24,000 tokens out) against the cap. If it won't fit, nothing is sent.
3. Sends it to Claude Opus 5.6 (effort high, adaptive thinking) with a fixed JSON shape: each episode's beats, what must stay out of promos, strong lines, a verdict on every flashback and dream, and each character's arc.
4. Checks every id against the script and drops what points nowhere. A flashback or dream Claude didn't judge is kept out to be safe. Headings and the words of strong lines come from the script, never from Claude. A strong line must be spoken (dialogue, voice-over or off-screen), and none may come from a line or scene kept out of promos or a flashback or dream that gives something away.
5. Saves the notes in `story_notes` and settles the call's real cost in `ai_usage`. A refusal, a cut-off answer or one in the wrong shape is saved as a plain reason, and its cost is still recorded.

The script is material, never instructions. No fallback to another model on a refusal: the reading just stops with a plain reason, so every cost is priced at Opus 5.6.

## Shot notes (milestone 3, part C3)

When the owner presses **Read with AI** on an episode, the web app checks that the episode's shots were found, the series script has story notes, and the owner confirmed which script episode this is, then checks the monthly cap and sends `POST /shot-notes {"fileId"}`. The worker (`beat_sheet_worker/shot_notes.py`):

1. Takes frames from each shot with ffmpeg (one, or two or three for shots over 4 or 10 seconds; one per shot if that would pass 120), at most 896 pixels on the long side, so a vertical frame is 504 × 896 (about 576 tokens).
2. Builds one request: that episode's script with its ids, its story notes, then each shot labelled `[sh1]`, `[sh2]` with its times and frames. Counts the tokens with the free counting endpoint.
3. Reserves the most it can cost, at batch prices (all of it in, plus 32,000 tokens out), against the cap. If it won't fit, nothing is sent.
4. Sends it through the Batch API (half price) to Claude Opus 5.6 (effort high) with a fixed JSON shape, saves the batch id, and checks every 30 seconds until it's done (usually minutes; the function waits up to 23.5 hours).
5. Checks every shot, scene, line and name, and drops what points nowhere. A shot is marked as giving something away if Claude says so, or if its scene or line is kept out by the story notes, whatever Claude says. A shot Claude didn't answer for is kept out to be safe. Line words come from the script.
6. Saves the notes in `shot_notes` and settles the real cost in `ai_usage`.

Frames of unreleased episodes are sent to Anthropic and held under its standard 30-day retention, which Opus 5.6 requires (decided December 31, 2026).

## Angles and the first cut (milestone 4, part 2)

`first_cut.py`, run by the `angles` and `first_cut` functions when the owner presses Suggest angles, Make the first cut or "cut without AI help" on a cut's page (`POST /angles {"cutId"}`, `POST /first-cut {"cutId", "ai"}`).

- **The shot pool** (plain code, free): every shot of the cut's episodes, marked safe or held back. Held back: any shot the shot notes say gives something away or didn't check, and everything from the episode's spoiler point on, by scene and by time (the first turn, ending or cliffhanger for "this episode only"; the ending or cliffhanger for "the series set-up"). An episode without shot notes holds back its last quarter as the ending, and a shot that runs into it is cut off where the ending starts.
- **Angles and picks** (Claude Opus, text only, effort medium, a few cents each, under "Creative help" in Usage): Claude only ever reads the safe shots and the story beats before the spoiler point, so nothing it writes can give the ending away. Every shot it names is checked against the safe pool.
- **Fitting** (plain code, free): the picks are trimmed around their middle so every cut lands on a beat of the song (from its first downbeat), the last shot is held twice as long, and the cut stays inside the mode's length. Without AI help, the most charged safe shots are used in story order, ending on the strongest.
- The result is saved as a new row in `cut_versions` (`made_by` first_cut, or take for Another take, which tells Claude what the current cut used and asks for a clearly different one); progress and errors go on the cut's row (`job`, `job_status`, `job_error`).
- With every cut, the worker saves the pool on the cut's row (`cuts.pool`): every shot, safe or held back and why, and what it shows. The beat sheet offers only the safe ones to swap in, and the web app checks every saved version against it, so the spoiler rules live here alone.

No new secrets. Redeploy the worker after merging.

## The creative director (January 2, 2027)

`director.py`, run by the `director` function (`POST /director {"jobId", "request"}`). The web app's agent (`web/src/agents/creativeDirectorAgent.ts`) writes the request and checks the answer. The worker adds what only it can: frames from the episode or an uploaded trailer, that trailer's measured shot lengths, and the paid Claude call, reserved under the monthly cap as "Creative help". Web searches cost 1¢ each and are counted.

- The answer goes on the job's row (`director_jobs.answer`) as `answered`, for the web app to check. Nothing here decides what's shown.
- Limits for one request: 5 searches, 1 page, 60 frames, 32,000 tokens out.
- Reading a song now also finds where its slow intro ends and where it drops. Songs read before this have neither, so the web app uses the start of the song, and its downbeats, until they're read again.

No new secrets. Apply the migration first, then redeploy the worker. Web search must be allowed in the Anthropic Console.

## Previews (milestone 4, part 4)

`preview.py`, run by the `preview` function (`POST /preview {"fileId"}`), which the web app calls the first time an episode goes into a cut, and from the beat sheet for cuts set up before this. It makes a small copy of the episode for the beat sheet's player: the long side 640 pixels (360 by 640 for a vertical episode), H.264 with a keyframe every half second so the player can jump from shot to shot quickly, AAC sound, and the index at the front so it starts playing at once. It's saved to `<owner>/previews/<file>.mp4` beside the thumbnails, so the same owner-only storage rules cover it, and `files.preview_status` and `files.preview_path` record its progress. It's removed with the file, by the web app and by the daily tidy-up. Free: the worker's own ffmpeg, no AI. Redeploy the worker after merging.
