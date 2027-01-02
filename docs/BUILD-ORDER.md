# Build order

The order Beat Sheet gets built in, decided December 25, 2026, after the architecture was approved (`architecture.html`). Each milestone ends with something you can use or check yourself. Each one goes on its own branches with pull requests, and nothing merges without your go-ahead.

**Decided with you:** the watermark station is the first thing that works (small, useful right away, no AI cost, and it builds the sign-in, the vault, uploads and the lab the cutter needs anyway). Doodles come right after the core cut, once rendering is solid.

Sizes are relative (S, M, L), not promises of dates.

## Change of direction: the episode is the one source (January 1, 2027)

The script is wrong for this studio's workflow. Each episode is made in Higgsfield from the script, so the finished episode already holds the story, and asking for both makes you do the work twice, from two sources that can disagree. From now on the app works from the **episode and a song only**. Nothing asks for a script, and the flow is two steps: upload, then **Make a teaser**.

What the script did, and where each job goes:

| Job | Was (from the script) | Now (from the episode) |
|---|---|---|
| Captions | The script's line for a shot | The worker transcribes each episode's dialogue with Whisper (run in the worker, so the audio never goes to another company), each line timed to its shot |
| Shot notes | Script, story notes and frames | Frames and the transcript |
| Spoilers | Scenes the script marked as the twist or ending | Claude reads the episode (frames and dialogue) and marks where it turns and where the ending starts; you check the marker on the timeline and drag it if it's wrong |
| Across a season | The season script | Each episode is read as it's uploaded, so a reveal in Episode 3 stays out of Episode 1's teaser |

Built in five pull requests, then the redesign:

1. **This plan and transcripts** (built January 1, 2027): the worker transcribes each episode on upload, beside finding its shots (`transcripts`; the Library shows "2 lines of dialogue"). The catch-up transcribes episodes uploaded before this.
2. **Reading the episode** (built January 1, 2027, with PR 4): Claude reads frames and the transcript into shot notes, turning points, where the ending starts and the strongest lines, on its own once an episode's shots and dialogue are both ready, at most once per video (a **Read again** link stays for the owner), inside the AI cap. Every shot from where the ending starts is held back, whatever Claude said about it. The transcript text goes to Anthropic with the frames, under the same 30-day retention already approved for frames.
3. **The ending marker:** "ending starts here" and any twist moments on each episode's timeline, draggable; the spoiler rules use your version. *Built January 1, 2027, as the first of three timeline PRs:* on each episode, "What promos can show" has draggable "story turns at" and "ending starts at" markers and "show in promos" or "keep out" on every shot, over the AI's reading. A shot that runs into a marker is trimmed back to its safe part; nothing past a marker ever goes in. *Second timeline PR, built January 1, 2027:* the cut opens in a full-screen editor laid out like a desktop video editor: a top bar (back, title, version, Undo, Redo, Save), a tool rail with Media, Audio, Text and Cut panels, the preview in the middle with play, frame-by-frame steps and the safe-area guide, settings for what's picked on the right, and the timeline along the bottom (a ruler with the beats, a text track, the video track and the song with its waveform), with a playhead you drag to scrub and zoom. On a phone the parts stack. Next: editing on the timeline (reorder, trim, split, delete, beat snapping, shortcuts).
4. **The script comes out** (built January 1, 2027, with PR 2): script uploads, script reading, story notes, the episode-matching screen and Read with AI are removed (they stay in the project's history), with their tables. The script sections of the brief are retired.
5. **Make a teaser:** one button on an episode, with sensible defaults, straight into the editor.

**The redesign comes first** (decided January 1, 2027, after the mockups were approved), so the rest is built straight into the new screens. Beat Sheet should look **and work** like CapCut, for short-drama promos: clips you drag and trim, several tracks, and a preview that matches the export. Its own strengths stay on top: the first cut made for you, edges on the beat, the ending locked away. The AI still only reads and suggests; you make every edit.

**Nothing deviates from CapCut** (decided January 1, 2027), except four extras that are CapCut features tuned for short drama: the automatic first cut (CapCut has AutoCut; ours holds back the ending), beat snapping, auto-captions from the episode's transcript, and the locked ending (the one thing CapCut doesn't do, and the reason to use Beat Sheet). Everything else is arranged CapCut's way:

- The **series kit** becomes a **Brand kit**, as in CapCut: the logo (the watermark), the series' fonts and colours. Songs and stills are ordinary files in the media library.
- **Home shows Projects** (your cuts), and the **Library is a media library** you import into. Series stay only as a label or folder for an episode's show; the Series → Season → Episode tree and episode stages go.
- **Scripts come out now,** straight after the new look, instead of waiting for PR 4: script uploads, the episode-matching screen and the Read with AI buttons (built January 1, 2027, together with PR 2).
- The **watermark station** folds into export: each export carries the Brand kit's logo, the way CapCut adds its own.

1. **The new look** (built January 1, 2027): dark neutral colours with Small Hours red as the one accent, one typeface, a sidebar on a computer, full-width pages, and Home led by a big **Make a teaser** card.
2. **The timeline and the editor layout:** a cut becomes a real timeline (tracks, clips with start and end times; cuts already made carry across). Tools on the left, the preview in the middle, settings on the right, the timeline along the bottom. Drag to reorder, drag edges to trim, split at the playhead, delete and close the gap, zoom, scrub, keyboard shortcuts, beat marks with snapping you can turn off.
3. **More tracks and speed:** an overlay track (a second shot on top, a flash frame), a sound-effects track, slow motion and speed ramps.
4. **Text like CapCut:** drag text on the preview, in and out animations, a font for each item, and auto-captions from the episode's transcript.
5. **Transitions and the series' colour look:** hard cut, dissolve, dip to black, white flash, whip; a few colour settings saved per series. No filter library.
6. **Fan-edit tools:** punch-ins and drifts (a start and end framing on a clip), flash, shake and zoom-pulse hits placed on a beat, freeze frame, reverse, and a fan-montage first cut (shorter clips, hard on every beat, faces first, the ending still locked).
7. **Montage tools:** stills on the timeline with a slow push-in or pan, and split-screen layouts of two or three panels. The still Instagram collage and posters stay in milestone 6.
8. **Export on the worker:** the finished cut at 1080p with the watermark, saved to the Library (the worker needs a redeploy).
9. **The editor on a phone.**

Left out on purpose: sticker and effect libraries, templates, green screen, retouching, voice changers, AI avatars, and anything that edits on its own.

PRs 2 to 5 above (reading the episode, the ending marker, taking the script out, Make a teaser) fit in alongside, the ending marker as part of the timeline; then the series kit. Milestone 3's script parts below are history: they describe what was built, then taken out on January 1, 2027.

## Extended formats and Dailies (January 2, 2027)

Built on a branch, beside the plan above:

- **Four more formats** in Set up a cut: cold-open teaser (12 to 28 s), character spot (28 to 50 s), full trailer (55 to 95 s, several episodes) and scene cut (60 to 130 s, one stretch in story order). One list, `web/src/lib/cuts.ts`; the worker and the database must match it, and a test checks that they do. The ending stays out of all of them, the scene cut included.
- **The ending is checked again on every save**, against its marker as it stands now, so moving the marker also covers cuts made before.
- **Dailies**, a new section with two tabs. The **Lightbox** shows a series' stills, writes the Soul Cinema prompt to copy into Higgsfield, and takes the finished still back. Beat Sheet still makes no images. The **Screening Room** plays up to three cuts under A, B and C.
- **To go live, in this order:** apply `20270102010000_cut_formats.sql`, redeploy the worker, then merge.

## The creative director (January 2, 2027)

Makes the A, B and C cuts planned above, from a cut's page:

- **Research** on a trope, once, with three or four styles to click. Inspiration can be a link (Claude reads the page's words only) or a file (a trailer's cuts are measured).
- **Music:** an opening song, a second for the climax, and a riser. With none, the app links to Pixabay searches and takes the download. It can't fetch tracks itself: Pixabay's API has no audio, and Freesound's is for non-commercial use.
- **Every answer is checked** in code: the ending and held-back shots are stripped, overlays kept to two in B, sound never borrowed from a hidden shot. What can't be fixed goes back to Claude, twice at most.
- **Saved Soul Cinema prompts** in the Lightbox.
- **To go live, in this order:** apply `20270103010000_creative_director.sql`, redeploy the worker, then merge.
- **Not built yet:** drawing the overlays (planned and listed, not shown) and exporting these cuts.

## Posters, collages and captions (January 2, 2027)

A cut's **Release** page, `/cuts/<id>/release`, with three tabs:

- **Frames first.** Claude looks at each safe frame and Dailies still once. Out-of-focus ones are dropped before that, by measurement. The finished Soul Cinema stills go first. After that, every poster and collage is free: code picks the frames, so "Generate 4 more" can't repeat one.
- **Posters:** four directions side by side. Clicking one draws all five sizes, with words and watermark clear of faces. "Clean" sizes carry the title without the episode line. Taglines are never invented.
- **Collages:** four shapes that fill the frame exactly, checked on every load, as a 4:5 post or a 9:16 Story.
- **Captions:** three packs from the trope's research and the safe shots only.
- **The ending** is checked against today's marker on every load, so moving it also blocks saved posters and collages that used those frames. An uploaded still has no time in the episode, so the app can't tell if it shows the ending: "Leave out" covers that.
- **To go live, in this order:** apply `20270104010000_key_art.sql`, redeploy the worker, then merge. The worker's nightly clean-up needs the new table.

## At a glance

| # | Milestone | You can… | Size | Adds to the monthly bill |
|---|---|---|---|---|
| 0 | Set-up | see the empty app running privately | S | $0 |
| 1 | Sign-in and the vault | sign in, upload a batch, see it filed | M | $0 |
| 2 | The lab and the watermark station | **watermark stills and finished episodes** | M | $0 (inside Modal's credit) |
| 3 | Reading | see each episode's shots, beats and script match | M | Claude, a few dollars |
| 4 | The core cut | make a teaser, edit it, export it | L | Supabase Pro, $25, once full episodes go in |
| 5 | Doodles | add hand-drawn doodles that pop out on the beat | M | $0 |
| 6 | Collages and posters | make Instagram collages and character posters from an episode | M | $0 |
| 7 | Finishing touches | the tour, the remaining options, the beginner test | M | $0 |

## 0. Set-up

**Done, December 27, 2026** (pull request #10 and the accounts in `SETUP.md`).

**You do (I'll give click-by-click steps; keys go into each service's settings, never into chat or the repo):**
- Create a Supabase project (Free plan).
- Create a Google sign-in client in Google Cloud, and add it to Supabase.
- Connect this repo to Vercel (Hobby plan).
- Create a Modal account (Starter), and set the spend limit to about $5.

**I build:**
- The Next.js app and the Python worker folder, side by side in this repo.
- Lint, type checks and tests that run on every pull request.
- An example settings file listing every key by name only (`.env.example`), with real keys kept out of the repo.

**Done when:** the empty app loads at its private Vercel address, and the checks pass on a pull request.

## 1. Sign-in and the vault

**Built and confirmed December 27, 2026** (pull requests #12–#14): Google sign-in with the four locks, the vault's tables and private storage (`supabase/`), the Library with series, seasons, episodes, folders and Logos, and batch uploads that go straight to storage, resume after a dropped connection, and are checked by their real bytes. The stranger test passes against the real database, and you signed in on the live app. After your first look: Beat Sheet's own pop-ups for New series and New folder, a menu button (☰) with a slide-in menu for narrow windows and phones, file rows that rearrange instead of hiding things, and "Unfiled" renamed "Logos". Confirmed December 30, 2026: your first real upload exposed a bug (signed uploads went to the wrong storage route, pull request #17); after the fix, the upload filed and showed Ready. Milestone 1 is done.

- Google sign-in with all four locks: Google lets in one test account, sign-ups off, the one-address allowlist, row-level rules on every table.
- The tables for series, seasons, episodes, files, folders and settings.
- The Library screen (empty, full and error states) with folders.
- Batch uploads straight to private storage, resumable, with each file's real type and size checked and rate limits.

**Done when:** you sign in, drop a batch of files and see them filed by series, season and episode. A test proves that a second Google account is refused and can't see anything.

## 2. The lab and the watermark station: the first real win

- The Modal worker, started by Vercel with the shared secret, with live progress on the job (the Working state).
- Face finding (YuNet), so the logo goes near the action and never over a face.
- Settings → Watermarks: upload your logo; size, opacity and placement (near the action, centre, corner); several saved watermarks and a default.
- The watermark station: one file or many, stills and finished episodes; a Watermarked folder next to each original; short-lived download links; the phone layout.
- The viewer (added December 30, 2026): click any file in the Library to open it inside Beat Sheet. Stills full size, videos playing in the page, songs in a simple player, scripts as text in the typewriter style. A Download button, and arrows to step through a folder. Every view and download uses a short-lived signed link; nothing becomes public.
- Thumbnails (added December 30, 2026): a small picture for every file in the Library list. Stills are shrunk on the worker; videos get a frame from early in the clip; songs and scripts get a plain icon. Made once on upload, stored privately next to the original. Built: episodes use the most typical frame about 10% in (skipping black frames and title cards), chosen automatically; a "Set as thumbnail" option in the viewer can come later. Set-up steps are in `worker/README.md`.
- The hidden mark, tested for survival through TikTok's and Instagram's compression before it's promised.
- Built (December 30, 2026): Settings → Watermarks (upload a see-through PNG, name it, set size, opacity and placement, make one the default, delete) and the watermark station (choose stills and episodes from the library, or start from a file's Watermark menu item; progress per file; a watermarked/original switch with the faces it avoided shown dashed; redo one file with new settings; download one or all). Faces are found with YuNet on the worker: once on a still, and about once a second across an episode, where each face counts by how long it's on screen, so an episode gets one placement that stays clear of the faces that matter most. Copies are filed next to the original (same series, season, episode and folder) and show in the Library under a Watermarked heading. Live preview (added the same day): choosing a file starts face finding at once, the logo is drawn on the original as you change the watermark, placement, size or opacity (the browser uses the same placement rules as the worker, checked against it in tests), and copies are made only when you press Make; Settings previews on the still's own shape. Then: the face finder also checks a mirrored copy with a lower bar, so side-on faces (a kiss, a profile) are found; episodes show one shaded area where people appear most instead of every face box; and in the library each watermarked copy sits right under its original. Not built yet: the hidden mark, uploading straight into the station (upload in the Library first), shot-by-shot placement inside an episode, and replacing a watermark's logo (add a new one instead). Set-up steps are in `worker/README.md`.
- Library tools (added December 31, 2026): tick files (Shift-click for a range) and a bar offers Move to… (a series, season or episode, a new season or episode, or a folder), Watermark, Download and Delete; files can also be dragged onto a series, season, episode or folder in the side list, or onto a season or episode heading. Watermarked copies move and delete with their originals. Delete shows Undo, then files wait 30 days in Recently deleted (restore, or delete for good), and the worker removes them after that. Search by name, filter by type or "Not watermarked yet". Settings → Watermarks takes several PNGs at once, each named from its file and checked on its own.
- Collections (added December 31, 2026): folders became collections, hand-picked sets across series and episodes ("Instagram picks", "Press kit"). A file can be in several, and it stays in its episode. Tick files and choose Add to collection, drag files onto a collection, or use Collections in a file's menu; inside a collection, Remove from collection never deletes anything. Existing folders were copied across as collections. Files in each episode, season and series group by type (Episodes, Stills, Scripts, Songs). Watermark logos now live only in Settings → Watermarks: the library's Logos view is gone, and existing logo files became stills in a "Logos" collection. Settings says its values are each watermark's starting settings; the station says its changes apply to that file only. A first-run guide shows in an empty library. A series has one script: scripts file to the whole series (on upload and when moved) and show at the top of the series page as "Series script"; existing scripts were moved up to their series. `files.folder_id` and the `folders` table were kept unused for a while, then removed (December 31, 2026).
- Versions, duplicates and storage (added December 31, 2026): Replace with a new version (a file's ⋯ menu) uploads a file in the old one's place; the old one is kept under Earlier versions (open, download, delete), and deleting the new version brings it back. Only the newest shows in the library and the watermark station; watermarked copies of an older version show under the newest, marked "out of date". Before uploading, the browser fingerprints each file (SHA-256) and files already in the library are skipped unless "Upload anyway" is chosen (older files without a fingerprint match by name and size). The side list shows storage used against the 1 GB plan (Recently deleted counts until emptied), and uploads that would go over are refused with a plain message.
- Walkthrough fixes (added December 31, 2026, pull request #34): after a walkthrough of every screen on a computer and a phone, Recently deleted no longer shows Add files; Home's series cards count originals only; Home and the library show the same storage number; an upload that stopped says so in the library too; the phone menu has its own close button; adding files hides the Season box for scripts and says where stills without an episode go; the watermark station says "made" instead of "ready"; Settings has one Add button when empty; "watermark station" became "the Watermark tab" in the app's wording.
- Vertical or widescreen, per series (added December 31, 2026): Edit series has a **Frame** choice, Vertical (9:16) or Widescreen (16:9), saved on the series (vertical by default) and shown under the series title in the Library. One frame per series, never mixed between episodes. The editor exports in it (Milestone 4b); a widescreen series also gets tall promo cuts. Placing the watermark already reads each file's own shape: the wider safe margin for tall video, a plain margin for wide.
- Deleting a series and asking first (added December 31, 2026): Edit series has Delete series… at the bottom. After a popup that says how many files go with it, the series, its seasons and episodes and all its files go to Recently deleted together, with Undo. There they show as one row with Restore series (which brings back only the files deleted with it) and Delete for good. The daily tidy-up removes the series 30 days later, once its files are gone. Every delete now asks first in a popup: files (one or several, from the ⋯ menu, the bar or Versions), series, folders and watermarks. Uploads and moves into a deleted series are refused.
- Episode stages (added December 31, 2026, pull request #35): each episode moves Upload → Gather → Watermark → Ready to post → Posted. Upload (the video is in), Gather (at least one still) and Watermark (an up-to-date watermarked copy of the video) are worked out from the files each time; Ready to post is a tick, and Posted a day plus TikTok and/or Instagram. Each episode has its own page with the five steps and its files; the series page shows each episode as a card with a stage track, with everything for the whole series together at the top. Home lists Up next (episodes not posted yet) and "n of m episodes posted" on each series card, and on a phone shows what to do first. A series can start the Watermark tab with its own watermark (Edit series). The viewer zooms stills (scroll or pinch, + and −, Fit, 100%, drag to move). The side list's counts leave out watermarked copies, and the Watermark tab shows one Make button when only one copy is waiting.

**Done when:** you drop 20 stills or a finished episode and download watermarked copies, with the logo clear of faces, on a computer or your phone; and any file in the Library shows a thumbnail and opens in the viewer.

## 3. Reading

Built in three parts: **A, the script** (plain code, no AI; done December 31, 2026), **B, shots and beats** (done December 31, 2026; previews moved to milestone 4), and **C, the AI reading** with the cap and Usage.

- Shots (PySceneDetect), beats (Beat This!) and low-res preview copies, made on upload.
- Part B as built (December 31, 2026): when an episode is uploaded the worker finds its shots, and when a song is uploaded it finds the beats, downbeats and tempo. They're saved in `media_readings` and shown on each file in the Library ("24 shots", "96 BPM, 210 beats"). Watermarked copies aren't read again (they have the same shots). The catch-up also reads episodes and songs uploaded before this. Preview copies wait for the editor in milestone 4 (decided December 31, 2026), since nothing uses them before then and they'd count against the 1 GB of free storage.
- The script: the Fountain file split by plain code into episodes, scenes and lines, at the studio's episode breaks (`# EPISODE 1: TITLE`, a Fountain section heading; the title, written in capitals, becomes the episode's title in title case: `THE SPARE KEY` shows as "The Spare Key"),
- Flashbacks, dreams and voice-over (added December 29, 2026): scene markers (`FLASHBACK`, `DREAM`, `IMAGINED`, `PRESENT`) are kept on each scene, and every flashback or dream scene is checked as a possible reveal before it's allowed in a cut. `(V.O.)` and `(O.S.)` lines are never matched to a moving mouth on screen; they're offered as text-card and caption lines instead. Each script episode is matched to the Library episode with the same number in the script's season ("This is Season 1, Episode 3? Yes"), and a new version of the script asks again only about the episodes it changes.
- Part A as built: the script is read the moment it's uploaded (`web/src/lib/fountain.ts`, stored in `script_readings`), the series page shows what it contains, and `modal run -m beat_sheet_worker.app::check_setup` confirms the worker's secrets work, with one free call to Claude.
- Part C is built in three pull requests, the guard first (decided December 31, 2026):
  1. **The cap and Usage** (built December 31, 2026). Every Claude call is reserved against the monthly cap before it's made (`ai_reserve` in the database, one call at a time, so two can't slip under together), then settled with its real token counts and cost (`ai_usage`). Settings → Usage shows this month's spend against the cap, each call, and the cap itself ($10 to start, whole dollars from $1 to $50). Prices are Anthropic's list prices, written down in `worker/beat_sheet_worker/usage.py`; the figures are estimates and Anthropic's bill is the final word.
  2. **Story notes,** once per script (built December 31, 2026): **Read with AI** on the script shows the most it can cost, then Claude Opus 5.6 reads the season script (text only) and the worker saves each episode's beats, what must never be in a promo, strong lines, a verdict on every flashback and dream, and each character's arc (`story_notes`). Every scene and line it points to must exist in the script or it's dropped; any flashback or dream it didn't judge is kept out to be safe; the words shown come from the script, never from Claude. The setup check also compares the worker's prices with Anthropic's pricing page, so Usage keeps matching the Console.
  3. **Shot notes,** once per episode (built December 31, 2026): **Read with AI** on an episode, once its shots are found, the script has story notes and its episode match is confirmed. The worker sends frames from each shot (one to three, 504 × 896 for a vertical series) with that episode's script and story notes through the Batch API at half price, and saves each shot's scene, who's on screen, what happens, its line, how charged it is (1 to 5) and whether it gives something away (`shot_notes`). Every reply is checked against the shots the app found and the script; anything the story notes keep out is kept out whatever Claude says, and any shot it skipped is kept out to be safe. Story notes are required first, so every cut judges spoilers against the same list (decided December 31, 2026).
- **Nothing is read until you press "Read with AI"** on a script or an episode (decided December 31, 2026). The button shows the most it can cost first, and the cap is checked before anything is sent. Uploading never spends.

**You do:** create an Anthropic API key with a spending limit in Anthropic's console, and add it to the worker's settings in Modal.

**Done when:** an uploaded episode shows its shots, its song's beats and "script matched" in the library, and Usage shows what it cost.

## 4. The core cut (the biggest step, built in two halves)

**4a. First cut and the beat sheet**
- Set up a cut: the four modes, what goes in, and More options (how much it may reveal, where it's going). Trailers can use several episodes.
- Pick an angle, then the first cut, with spoilers guarded forward. Without a script, the ending marker is used instead.
- The beat sheet: shots strip, script page, beat ruler, and each shot's basics (swap, sound switch, text). Undo, Back to the first cut and Another take.
- Text on a shot: type any line (dialogue, a caption, "Episode 3"), shown for the whole shot or between set in and out times, in a few preset positions inside the safe area.
- Black text cards: a plain black screen with text ("THIS FRIDAY", a release date), dropped anywhere in the cut.
- The caption preset: pick "caption" on a shot and the line comes from the script, set clean at the bottom of the safe area. No speech recognition, no extra AI cost.
- Settings → Series fonts (added December 28, 2026): for each series, a title font and a plain companion font, picked from Google Fonts or uploaded as a font file (.ttf, .otf or .woff2). The file is kept in private storage, so the browser preview and the worker's export use the same font. A series with no fonts set falls back to one default plain font. Uploads show a reminder that a bought font's license must allow use in posted video.
- The series kit (added December 29, 2026; format in `SERIES-KIT.md`): upload one file made from the studio's series record, check it, preview it, and apply it to set up a series in one step: title, look and poster preset, accent colour, fonts, and the characters with their images and roles (stored now, used from Milestone 6). Nothing changes until you press Apply.
- The cut file and its versions. The instant preview in the browser from the low-res copies and the song.
- Built in six pull requests (decided December 31, 2026): 1. cuts and Set up a cut; 2. Pick an angle and the first cut (Claude picks the shots, a few cents a cut; plain code fits them to the beats and the mode's length and checks every shot against the spoiler rules again); 3. the beat sheet; 4. the preview (the low-res copy of an episode is made the first time it goes into a cut); 5. text; 6. series fonts and the series kit.
- Part 1 as built (December 31, 2026): `cuts` and `cut_versions` (one row per change, never edited, which is how Undo and Back to the first cut will work). New cut on an episode page opens Set up a cut: the four modes with their lengths, the episode (several for a trailer), the series' song or none, and under More options how much it may reveal and where it's going. Episodes without shot notes are marked, with a line on what that means. The cut's page shows its settings, Change settings and Delete cut. The cut file format (`web/src/lib/cuts.ts`) is checked before it's saved: every shot from a video in the cut and inside it.
- Part 2 as built (December 31, 2026): on a cut's page, Suggest angles (Claude, a few cents) offers two or three one-line directions, or you write your own; Make the first cut has Claude choose the shots for that angle, and the worker fits them to the song's beats and the mode's length. Cut without AI help (free) uses the most charged safe shots in story order. Claude only ever reads the shots and story beats the cut may show, and every shot is checked against the spoiler rules again; without shot notes, the last quarter of an episode is held back as the ending (the draggable marker comes with the beat sheet). Until the beat sheet arrives, the first cut is listed in words: each shot's time, what happens, its length and its sound. Details in `worker/README.md`.
- Part 3 as built (December 31, 2026): the beat sheet. The cut sits on the song's beat ruler, one block per shot, sized by its length. Pick a block to see what it shows and its line, set its sound (song, song and clip, clip sound), move it, take it out, or swap it for another safe shot (held-back shots are never offered). Every change snaps the cut back onto the beats. Changes stay on the page with Undo and Redo until saved as a new version; Another take (Claude, a few cents, or free without AI help) and Back to the first cut save new versions too, so nothing is lost. The worker now saves the shot pool with each cut, and the web app checks every saved version against it. Cuts made before this need making again to open on the beat sheet. Watching the cut comes with Preview, next.
- Part 4 as built (January 1, 2027): Preview. The first time an episode goes into a cut, the worker makes a small copy of it (the long side 640 pixels, a keyframe every half second), kept beside the thumbnails. The beat sheet plays the cut from those copies with the song: the song runs the clock from the cut's start in it, the episode jumps to each shot at its cut, and each shot's sound setting sets the mix (song, song and clip with the song lowered, or clip sound). A playhead runs along the strip and lights the shot that's on; Play from here starts at the picked shot. Editing stops playback. Cuts set up before this ask for their copies when the beat sheet opens. Measured in a browser: the picture stays within about 0.05 s of where the cut says it should be.
- Song controls (added January 1, 2027, asked for while Text was starting, so built first): on the beat sheet, a Song panel to swap the song (from the series' songs with their beats found, or no song), move where in it the cut starts a bar at a time or by sliding along its downbeats, set its volume (0 to 100%), and fade it in and out (none, 0.5, 1 or 2 s). Moving the start re-snaps every cut to the beats from there; after a swap, the cut moves to the new song's first downbeat and re-snaps, as a change to save. All of it is part of the cut file (`songStart`, and `song` with volume and fades, left out at full volume without fades), with Undo, and checked before saving. Each shot's sound setting still applies on top.
- Text (built January 1, 2027): on the beat sheet, each shot has "Words on screen": any line up to 120 characters, at the top, middle or bottom of the safe area, as a title or in caption style, for the whole shot or only part of it (from and to, in seconds). "Caption from the script" fills in the shot's own line, tidied, at the bottom in caption style, with no AI. "Add a black card after" drops in a black card, two beats long by default, with its own words and a hold of 1, 2, 4 or 8 beats. The preview shows the words over the picture inside a dashed safe-area box, per platform (TikTok, Reels, Stories; a plain margin for wide), both paused on the picked item and while playing, only inside each shot's text window. Words stay inside their shot when it's re-trimmed, and the save check refuses words that are too long or outside their shot. Plain font (Instrument Sans) until series fonts.
- Series fonts (built January 1, 2027, as PR 6a; the series kit follows as PR 6b): Settings → Series fonts sets each series' title font (titles and black cards) and companion font (captions), each with a sample line. Pick one from Google Fonts, with a list of suggestions or any family typed (the server downloads one whole TTF, bold for a title when the family has it, into private storage, so the browser never asks Google and the export will use the same file), or upload a .ttf, .otf or .woff2 up to 10 MB (checked by its real bytes, like every upload, with the license reminder). "Use the default" goes back to Instrument Sans. The beat sheet's preview draws the words in the series' fonts. Fonts are kept in a `series_fonts` table, count towards the storage meter, and go with their series when it's deleted for good (the worker's daily tidy-up removes their files too).

**4b. Make it yours, and export**
- Under More: speed (slow motion, slow down then snap back) and the six text effects, shared by text on a shot and black cards.
- Editor's notes with Show me how and Do it for me.
- Export: the checks (text under the app's buttons, anything over a face), Fix it, and the three files (for posting, no text, clean master), in the series' frame: 9:16 at 1080 × 1920, or 16:9 at 1920 × 1080 for a widescreen series, plus a tall 9:16 version reframed around the faces for TikTok and Reels. The proof copy.

**You do:**
- Move Supabase to Pro ($25 a month) when full-length episodes start going in (the Free plan stops at 50 MB a file).
- Choose each series' fonts, from its title treatment, before making its first cut, or upload the series kit, which carries them.
- Export caption-free episodes from Higgsfield for Beat Sheet (burned-in captions get chopped when shots are trimmed or reordered).

**Done when:** you make a real teaser from Episode 1 of Production No. 001, change it, and post the exported file.

## 5. Doodles

- The doodle library (categories, search, ready-made bursts like First look and Heartbreak, your own drawings under Mine).
- Popping out from a face on the beat, with the hand-drawn boil, in the default colours.
- Drawn the same way in the preview and the final file.

**Done when:** a doodle added on the beat sheet looks the same in the preview and in the exported file.

## 6. Collages and posters

- Collages: suggested frames, preset layouts, edge to edge by default with the space-between setting, and the watermark.
- Posters (added December 28, 2026), with the recipes in `POSTER-PRESETS.md`:
  - Four genre presets to start: 90's, Coming of Age, Romcom and Dark Academia. Each is a fixed design recipe (frame choice, colour grade, title and tagline setting, texture), not AI. A series defaults to the preset matching its Short Drama Studio look; tweaked posters can be saved as the series' own preset.
  - The leads on every poster: each series' characters are added with their approved character images and a role (lead, supporting or minor, as in the studio's series record), and plain-code face matching labels the faces in every shot on upload (no AI cost). Frames with the leads rank first; a two-frame layout joins one frame of each lead when no single frame has both. Leads only by default; you can add a supporting character, never a minor one.
  - Text placed automatically and anywhere, the middle included, but never on a face: a buffer around each face, calm areas preferred, contrast checked (soft shadow or gradient when needed), and draggable.
  - Taglines suggested from the script's real lines, with nothing past the spoiler point.
  - 2:3 poster, 4:5 post, 3:4 grid cover, 9:16 Story and thumbnail, each laid out on its own, all watermarked, each passing the thumbnail test (faces and title readable at about 150 pixels wide).
- Hero key art is not made here. The series poster is made before any episode, once the cast and title are approved, and sets the series' look; later season posters follow it. Each is made in Higgsfield by composite (the cast cut out of real frames or approved character images, only the empty setting generated, about 5–10 credits), then uploaded to the library, where it's watermarked and filed.

**You do:** approve one sample poster per preset, made from Episode 1's real frames, before this milestone is built.

**Done when:** you make and download a 4:5 collage and a character poster from an episode.

## 7. Finishing touches

- The first-visit tour and the ? button.
- Smart watermark switching. (Per-series watermarks were built early, in Milestone 2.)
- The beginner test (skipped earlier by your choice), run on the real app, and fixes.

**Done when:** the beginner test passes, or its fixes are in.

## Along the way

- **Documentation** grows with every milestone, as the brief asks: a build guide, a downloadable ZIP, a user guide and technical documentation.
- **The portfolio** Beat Sheet page gets updated at milestones 2 and 4, with real screens replacing the mockups. The link to this repo went on December 27, 2026, with your go-ahead.
- **Security checks** on every pull request: no keys in the code, row-level rules on every new table, and a test that a stranger is refused.
