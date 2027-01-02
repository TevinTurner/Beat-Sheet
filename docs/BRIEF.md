# Beat Sheet: build brief (version 1)

Approved December 23, 2026. This is the agreed plan; the research that settles its open questions is in `RESEARCH.md`.

> **Change of direction, January 1, 2027: the episode is the one source.** Each episode is made from the script in Higgsfield, so the finished episode already holds the story. Beat Sheet no longer asks for a script: it works from the episode and a song, transcribes the dialogue itself (in its own worker), and has Claude read the episode for shot notes and spoilers, with an ending marker you can check. Where this brief mentions the script below, that part is retired. **Built January 1, 2027:** script uploads, script reading, story notes, the episode-matching screen and the Read with AI buttons are gone; Claude reads each episode on its own once its shots and dialogue are ready (plan and order in `BUILD-ORDER.md`).

## The idea

A private web app that cuts teasers, trailers, promos and fan montages from Small Hours Pictures' own episodes, using each episode's own script, with control over sound and text clip by clip, and a watermark on everything.

"The editor who works after midnight." The interface *is* a beat sheet: the script's beats typed down one side, the song's beats as a strip along the bottom, and the shots snapping onto both. No other tool looks like this, because no other tool reads the script.

## Who it's for

One person and their own series. One account. No public sign-up, no demo mode.

## The core flow

1. Sign in with Google.
2. Upload an episode, its script, and a song (or choose "cut for the in-app sound").
3. Pick a mode:
   - **Teaser** (10 to 30 s): charged moments building to one held shot, then the title.
   - **Trailer** (30 to 60 s): setup, tension, the turn, a fast run of moments, the title, the date.
   - **Episode promo** (under 10 s): "Episode 3," one moment, the title.
   - **Fan montage** (10 to 25 s): cut hard to the song, slowing into beats and snapping back, quick push-ins on faces, stills mixed in.
4. The app finds the shots, reads them against the script (the AI step), measures the song's beats, and leaves out the ending and the cliffhanger.
   - **A script is optional for every cut** (changed December 24, 2026; it was required for teasers, trailers and promos). Uploads never need one. Without a script:
     - **Hold back the ending:** the app marks the last part of each episode as the ending and keeps it out by default; the owner drags the marker to where the ending really starts, and can mark any other shot that gives too much away.
     - Shots, faces and beats are still found and the first cut is still made, from what the app can see and hear.
     - One plain line says the picks are based on the footage alone, so creative notes are fewer and more general, and suggests adding the script.
     - A script added later can re-read the cut.
   - **One script for the whole series** (added December 24, 2026). Episodes are made one at a time in Higgsfield, and the script is usually one file for the whole season with clear episode breaks. It belongs to the series and is uploaded once; every episode added later uses it. Songs belong to the whole series the same way (decided December 31, 2026), so any episode's promo can use them. A series page shows two parts: the series kit (the script and what it contains, the songs, and stills not tied to an episode) and the episodes. Episode breaks are written the studio's way, as a Fountain section heading: `# EPISODE 1: TITLE`, with the title in capitals (`# EPISODE 3: THE SPARE KEY`). The app shows it in title case ("Episode 3: The Spare Key"). Titles follow the studio's standing format: one to three words from the episode itself, never a spoiler, and "Series Title · Episode 3: The Spare Key" when posted.
     - The app splits it at the episode breaks and matches each uploaded video to its part (from the file name, or the scenes and dialogue). The owner confirms in one click ("This is Episode 3?").
     - **Spoilers are guarded forward, not just this ending:** everything after the chosen point stays out of shots, text cards, captions and suggestions.
     - **How much it may reveal:** "this episode only" (the default, for promos and teasers) or "the series set-up" (for a trailer: the characters and the central tension, never later twists).
     - Once several episodes are uploaded, a trailer can use shots from all of them, under the same rule. In Set up a cut, choosing Trailer turns the episode choice into a multi-pick and defaults the reveal to "the series set-up".
     - Reading the whole season script adds a few cents a cut at batch prices, inside the monthly AI cap.
   - **If reading the script fails** (the AI service is down, or the script won't read), the app offers **"try again"** and **"cut without AI help"** (renamed December 24, 2026; it was "cut without the script"). Without AI help, the shots and beats are still found, the ending marker still holds back the end, and you place the shots yourself. (decided December 23, 2026)
   - **Pick an angle** (added December 24, 2026): the app proposes two or three one-line creative directions built from the episode's story (for example tension, character or mystery); pick one or write your own, and the first cut follows it. Without a script, angles come from the footage alone (the app says so in one line), or you can skip straight to the cut. Editor's notes never contradict the chosen angle.
5. A first cut appears on the beat sheet.
6. Adjust: swap a shot for another suggestion, reorder, set each clip's sound switch, add text to any shot or a black text card between shots.
7. Preview.
8. Export: choose the platform (TikTok, Reels, Instagram Story, YouTube), get a file with text and watermark in the series' frame: 9:16 at 1080 × 1920 for a vertical series, 16:9 at 1920 × 1080 for a widescreen one. A widescreen series also gets a tall 9:16 version of each teaser for TikTok and Reels, reframed to keep faces in the shot. Download it, the version without text, or the clean master. (Widescreen added December 31, 2026; each series sets its frame in Edit series.)

## Sound, clip by clip

- Each clip: song only, clip sound only, or both.
- When the clip's sound plays, the song dips (about 20%) with short fades.
- "Mute for impact" cuts the song to silence for a moment.
- The AI suggests where to dip, from the shots that carry dialogue. The editor decides.

## Text: on a shot, or on a black screen

- You type it: a line on any shot (dialogue, a caption, "Episode 3").
- **Black text cards** (added December 23, 2026): a plain black screen with text, dropped anywhere in the cut, such as "THIS FRIDAY", "EPISODE 3" or a release date.
- Shows for the whole shot by default, or set in and out times.
- The series' own fonts (from its title treatment) plus a plain companion font.
- A few preset positions.
- **Six one-click effects**, shared by text on a shot and black cards (added December 23, 2026):
  - *cut in on the beat*: appears exactly on a beat, no motion;
  - *word by word on the beat*: each word lands on the next beat;
  - *fade*: soft in and out;
  - *type-on*: letters appear one at a time;
  - *slow push*: grows very slightly while on screen;
  - *flicker in*: one quick flicker, like a weak signal, then holds.
- No bouncing, spinning, 3D, rainbow colours or glowing outlines. Custom animation is for a later version.
- Stays inside the safe area; warns if it would cover a face (plain-code face detection).
- The AI can suggest the script line for a shot.
- **Caption style** (added December 24, 2026): one preset for dialogue moments. Pick "caption" on a shot and the line comes from the script, set clean and readable at the bottom of the safe area. No speech recognition, no extra AI cost. Full auto-captioning stays with Higgsfield and the platforms.
- **Upload caption-free episodes.** Burned-in captions get chopped when shots are trimmed, reordered or slowed, clash with text and the watermark, and spoil the clean master. Export a caption-free version from Higgsfield for Beat Sheet and keep the captioned one for posting the episode.

## Platform choice (asked once, when setting up a cut)

- Chosen once in Set up a cut, because it sets the length and the safe area; Export shows it pre-filled and it can still be changed there (decided December 24, 2026).
- TikTok, Reels or Story. Same size; the choice tunes the safe area to that app's buttons, captions, profile bar and reply bar, and warns if a cut runs long.
- For a cut made for the in-app sound, a reminder to add the song in the app.

## Hand-drawn doodles (added December 24, 2026)

Little hand-drawn animations that react to a feeling, for romance moments and fan montages. The set is drawn for Small Hours Pictures; the idea is borrowed, never another show's artwork.

- **A doodle library** (added December 24, 2026), all drawn for Small Hours Pictures in the same style:
  - **Love:** hearts (whole, broken, tiny clusters), a kiss, an arrow through a heart, butterflies.
  - **Sparkle:** sparkles, glints, stars, dots, shooting stars, spark lines.
  - **Mood and weather:** sun, rain cloud, storm, snowflakes, petals, leaves.
  - **Reactions:** "!!", "?!", "?", sweat drops, tears, a blush, shock lines.
  - **Marks:** circle a face, arrows, underlines, squiggles, a scribbled X.
  - **Words:** type anything and it appears handwritten; ready-made "him?", "oh no", "finally".
  - **Ready-made bursts** that play together, timed to the moment: "First look", "Butterflies", "Heartbreak", "Shock".
  - Search, favourites, recent, and a suggestion for the shot (creative help may suggest a burst for a moment).
  - **Mine:** upload a drawing as a transparent PNG or SVG; the app can add the boil and the glow.
  - The library starts with a core set and grows in later updates; it's drawing time, not AI cost.
- **The feel** (refined December 24, 2026): hand-drawn "boil" (each doodle is redrawn every few frames, so the lines shimmer like frame-by-frame animation), brush-pen strokes, soft colour (pink, butter yellow, warm white, with light fills), and a gentle glow. The glow is for doodles only; text effects stay glow-free.
- **Timing that follows the feeling:** doodles pop out from the person (a look, a touch, a heartbeat), drift and fade, and can land on the beat. Outline doodles (circle a face, squiggle, a typed word) draw themselves on.
- **Placement:** drag it onto the shot to pin it, or choose "near the face" to follow the person, using the face positions the app already finds. Never over a face or text; always inside the safe area.
- **Colours:** pink, butter yellow and warm white by default; also paper, safelight, marker blue, or the series font colour.
- **Creative help may suggest a moment** ("a spark on the first look, shot 7"); the owner decides.
- **How it's made:** vector drawings animated in code and layered onto the video at export. No AI, no extra cost.
- **Later, not version 1:** drawing your own doodles freehand with a mouse or tablet.
- Whether doodles land in the first build or the second is decided when the build order is planned; they appear in the mockups either way.

## Speed: slow motion and ramps (added December 24, 2026)

- Every clip has a speed: normal, 50% or 25%.
- One-click speed ramps that line up with the song's beats, such as "slow into the beat, snap back" and "fast, then slow on the face."
- Frame smoothing so slowed clips don't stutter: ffmpeg's built-in motion smoothing on the worker (free). It can smear fast hands or hair, so the preview shows the result before export. A sharper AI smoothing tool (needs a graphics card, small cost per use) is for later, if needed.
- While a clip is slowed, the song keeps its normal speed and the clip's own sound mutes by default; it can be switched back on.

## Frames and collages (added December 24, 2026)

- **Suggested frames:** the app offers its best stills from an episode (sharp, eyes open, strong expression, matched to the big script moments). Plain code ranks sharpness and faces, and the AI step's shot notes help, so no extra AI cost.
- **Grab a frame:** scrub to any moment and grab the exact full-quality frame from the episode.
- **Collage maker, with preset layouts** (not a free-form canvas):
  - about six layouts: 2×2 grid, 3×3 grid, three-frame vertical strip, one big and two small, filmstrip, and a contact sheet with frame numbers and film edges;
  - swap frames by dragging; zoom, crop and move the picture inside each box;
  - no gaps by default: frames sit edge to edge (decided December 24, 2026); a "space between" setting (none, thin, wide) adds gaps, with the background black, paper or any colour;
  - a title line and optional captions, in the series' fonts;
  - paperwork marks: a grease-pencil circle, an X, the red stamp;
  - sizes: Story (9:16), feed or carousel (4:5), square; split one wide collage into seamless carousel slides;
  - save a layout as a template; the watermark goes on automatically.

## Posters (added December 28, 2026)

- Character posters made from the episode's own frames, in four genre presets to start (90's, Coming of Age, Romcom, Dark Academia), recipes in `POSTER-PRESETS.md`. No image generation in the app: the AI only reads.
- The leads are on every poster, found by matching faces against each series' approved character images. Each character has a role (lead, supporting or minor, matching the studio's series record); leads only by default, a supporting character when you choose.
- The presets follow the studio's poster-design guide: the thumbnail test, no clichés by default, taglines that raise a question.
- Text goes anywhere, the middle included, never on a face.
- The series poster (hero key art) is made in Higgsfield before any episode, by composite (real faces from the approved character images, generated setting), and uploaded to the library. It sets the series' look; later season posters follow it.

## Watermark station

- Upload a finished episode, a collage or a still; download it watermarked. No cutting.
- The watermark is the full lettered Small Hours Pictures logo ("Small Hours" with "PICTURES"), so a reposted clip carries a name viewers can search (decided December 24, 2026). The same on every series, uploaded once (transparent PNG or the vector logo). Swap the file and every later export uses it.
  - Because it's wide, it's kept small and fitted into the space between faces and text; on very tight shots it can fall back to the "Small Hours" lettering alone.
- **A watermark library** (added December 24, 2026), in Settings:
  - Save as many watermarks as needed (for example the full logo, the short "Small Hours" version, a dark version for bright shots, a series or partner mark), each with its own size, opacity and placement.
  - One studio-wide default, plus an optional default per series.
  - The export screen, collage maker and watermark station show which watermark is in use, with a one-click switch; a batch can use one for every file.
  - **Smart switching** (on by default, can be turned off): the short version on tight shots, the dark version on bright frames.
  - The hidden mark is the same whichever visible watermark is used.
- **Placement choices** (added December 24, 2026), saved with each watermark: **Near the action** (the default for posted promos), **Centre**, or a fixed corner.
  - **Centre** is the hardest to remove. It stays in the middle third of the frame, nudges up or down shot by shot to stay off faces and text, and defaults to about 22% opacity. On a collage it sits across the middle where frames meet.
- **Proof copy** (added December 24, 2026): a one-click choice on the export screen for drafts sent to people before release. A large, faint watermark straight across the middle, faces included, at a smaller size (720p). The hidden mark records that it's a proof, so a leak can be traced.
- **Smart placement, shot by shot** (decided December 24, 2026), so cropping it out would ruin the shot:
  - near the action, never on it: the app finds the faces in each shot and places the watermark close to the people, in the middle part of the frame, never over a face or text;
  - inside the platform's safe area, so the app's own buttons can't hide it;
  - shifts slightly from shot to shot, so it can't be cropped or erased in one move;
  - semi-transparent, about 30–40%;
  - size, opacity and how close to the action are set once in Settings; stills and collages follow the same rule.
- **A hidden mark** (decided December 24, 2026): an invisible signature woven into the pixels (for example with the open-source `invisible-watermark` library) on every export, to prove a re-upload came from the studio. It usually survives normal re-posting, not heavy cropping or editing. Free to run; adds a few seconds per export.
- No visible watermark is removal-proof (AI erasing tools exist); smart placement makes removal much harder and messier. It's a deterrent and a credit, not a lock.
- Everything posted carries it; clean masters stay private and downloadable.

## Series kit (added December 29, 2026)

- One file, made by Claude from the studio's series record, sets up a series in one step: title, look and poster preset, accent colour, fonts, and the characters with their approved images and roles. Format in `SERIES-KIT.md`.
- You upload it; Beat Sheet checks it, previews it and applies it only when you press Apply. No connection between Beat Sheet and Claude: it's a file you choose to upload.

## Settings, and what it's costing (added December 24, 2026)

One Settings screen with three sections:
- **Watermark:** upload the logo; set size, opacity and position, with a live preview.
- **Series fonts:** each series' title font and the plain companion font, picked from Google Fonts or uploaded as a font file (.ttf, .otf or .woff2; decided December 28, 2026). Kept in private storage so the preview and the export use the same file; a series with none set falls back to a default plain font. A bought font's license must allow use in posted video.
- **Usage:** this month's AI spend and what each cut cost (e.g. "Teaser, Episode 3: 31¢"), Modal processing time against its free monthly credit, and storage used against the Supabase plan. The app records each AI call's token use as it happens. Figures are labelled as estimates; each service's own bill is the final word.

Spending caps, so nothing can run away:
1. **A monthly AI cap inside the app** (starting at $10, changeable in Settings). When it's reached, the AI step pauses and the app offers "cut without AI help".
2. **A spending limit in Anthropic's Console,** set by the owner, as the safety net behind the app's cap.
3. **Modal's spend limit,** about $5.

## Library

- Episodes, scripts, songs, stills, the watermark and finished edits. Every edit's settings are saved, so it can be reopened and re-cut.
- **Folders** (added December 24, 2026), filed automatically by series:
  - Series (e.g. Production No. 001) → Season → Episode, each episode holding the video, its cuts, frames and collages; the season holds its script; a Trailers folder holds cuts that use several episodes.
  - Songs and the watermark are shared across series.
  - Batch uploads are filed into the right place, confirmed by the owner first.
  - The owner's own folders ("Instagram — January", "Best stills") gather items from anywhere without moving them out of their series. (Built as collections, December 31, 2026; a file can be in several.)
  - Search, favourites and recent items. The Library screen is this folder view.
  - Every file shows a thumbnail and opens in a viewer (stills, videos, songs and scripts), with a Download button; links are short-lived (added December 30, 2026).
- **Batch uploads** (added December 24, 2026): drop or pick many files at once, such as a season's episodes, scripts, songs and a folder of stills.
  - The app sorts them by type (video, script, audio, image) and pairs scripts with episodes from the file names; the owner confirms or fixes the pairing on one screen.
  - An upload list shows each file's progress; work continues meanwhile, and an interrupted upload resumes rather than restarting.
  - Files over the storage plan's size limit (50 MB per file on Supabase Free) are flagged before uploading, never failed halfway.
  - Uploading costs no AI. The AI reads a script or an episode only when you press **Read with AI** on it, after seeing the most it can cost (decided December 31, 2026; it was "when a cut starts"). Each is read once and the notes are reused by every cut.
  - The watermark station can watermark many stills in one go, each with its own placement.
- Scripts: plain text in Fountain screenplay format, usually one per season, shared by every episode of the series.
- **How a script is read** (added December 24, 2026):
  1. **Plain code splits it, free:** episode breaks (`# EPISODE 1: TITLE`, which also gives each episode its title), scenes (with their markers: `(FLASHBACK…)`, `(DREAM)`, `(IMAGINED)`, `(PRESENT)`), voice-over and off-screen lines (`(V.O.)`, `(O.S.)`), (INT./EXT. headings), who speaks, every line of dialogue and action. Fountain's fixed rules make this reliable.
  2. **The AI reads the story once per series:** the beats of each episode (set-up, turn, ending, cliffhanger), twists and reveals (the "don't show" list, which considers every flashback and dream scene as a possible reveal), strong lines for text cards and captions, and each character's arc. These notes are saved and reused by every cut.
  3. **Once per episode, the AI matches shots to scenes**, looking at frames from each shot beside the saved notes, which is how it knows which shots give away the ending. These shot notes are saved and reused by every cut (decided December 31, 2026; it was once per cut).
  - Every scene or line the AI points to must exist in the script, or it's discarded. Script text is material, never instructions. A re-uploaded script re-reads only the parts that changed.
- Songs: uploaded MP3 or WAV files the user has rights to. Spotify is not used for audio (its developer policy forbids syncing its recordings with video).

## Editor's notes and creative help (added December 24, 2026)

Notes in blue pencil in the beat sheet's margin. Each says what it noticed, why it matters, and offers a one-click fix where there is one. Notes never change anything on their own; any note can be dismissed.

- **Editor's notes (practical):** the hook in the first 2 seconds, text on screen long enough to read, cuts off the beat, long runs without a face, a shot that may give away the ending, length for the mode. Mostly plain rules on data the app already has (beats, faces, timing, text length): free and instant.
- **Creative notes:** director-style suggestions such as "your strongest moment is buried at 0:12, open cold on it", "hold the silence before the title", "end on her reaction, not the action", "put the reveal on the drop", "one extreme close-up would make it intimate".
- **Alternate takes:** "Another take" makes one or two different versions (another angle, structure or opening) to compare side by side.
- **Grounded, not generic:** suggestions come from the episode's script and shots, follow the studio's own playbook and approved style (teaser, trailer and fan-edit rules), never invent slogans (text-card ideas come from script lines), and learn the owner's taste from which suggestions are kept or dismissed.
- **Cost:** creative help uses the script and the AI's existing shot notes (text only, no new images), about 5–10¢ per cut, inside the monthly AI cap.
- No chatbot. One agent, the creative director, added at the owner's request on January 2, 2027: it makes the A, B and C cuts when asked, and can't change a saved cut. A short how-to guide behind the "?" button covers the rest.

## Easy for a first-time editor (added December 24, 2026)

- **Simple first, more on request.** Each shot shows only the basics (swap, sound, text); speed, effects and exact timing open under "More". The collage maker opens already filled with suggested frames.
- **Plain labels, the proper term second.** "Slow down, then snap back" rather than "speed ramp"; "keep clear of the app's buttons" rather than "safe area". The editing term appears in the hint, so it's learned along the way.
- **Undo everywhere,** plus "back to the first cut", so nothing tried is permanent.
- **Never a blank screen:** the app makes the first cut, so a finished teaser needs no edits at all.
- **Every note offers "Do it for me" and "Show me how"** (added December 24, 2026). "Do it for me" applies the fix in one click, undoable. "Show me how" is a short guided walk-through on the real screen: the app highlights each control in turn with a numbered step (usually two to four), and you do the clicking. Creative notes get steps too, with one plain line on why it works.
- **Before and after:** after any fix, a toggle plays the cut with and without it.
- **Which button comes first** is a setting; "Show me how" is the default while learning. The walk-throughs are built into the app, not generated by AI, so they cost nothing.
- **Walk-throughs stay accurate** (added December 24, 2026):
  - The step wording is built in for each kind of fix; each note fills it with the real shot, beat, time and control from the cut.
  - Before a walk-through starts, the app checks that every shot and control it names exists right now. If the cut changed since the note appeared, the note updates or disappears.
  - For creative notes the AI only picks a fix type from a fixed list and names the shots; it never writes steps. If anything doesn't check out, the note shows without "Show me how" rather than with wrong steps.
  - An automated test for every fix type follows "Show me how" on a sample cut and checks the result matches "Do it for me", so a moved button fails the test before release.
  - The before-and-after toggle shows exactly what changed. Whether a creative idea is good stays the owner's call.
- **The main flow first, the rest behind "More"** (trim pass, December 24, 2026). Each screen shows only what most cuts need:
  - Beat sheet: Undo, Preview and Export. "Another take", "Back to the first cut" and "Change the angle" sit in a ⋯ menu. The AI meter shows only near the cap (full numbers in Settings → Usage).
  - Set up a cut: what you're making, and what goes in. "How much may it reveal?" and "Where is it going?" sit under More options, with the defaults shown on the line ("This episode only · TikTok").
  - Export: the checks and Make the files. "For posting / Proof copy" sits under More options.
  - Watermark station: the watermark picker and Download. Placement, opacity, smart switching and the hidden mark sit under Adjust.
  - Settings → Watermarks: the saved watermarks and the selected one's settings. Per-series watermarks and smart switching sit under More settings.
  - **Never hidden:** warnings, Undo, the ending-protection stamp, and Show me how / Do it for me on suggestions.
- **Tested on a beginner before any code:** one person who has never edited gets the clickable mockups and five tasks: make a teaser, slow a moment, add doodles, get it ready for TikTok, watermark a still (a collage as a talk-through if time allows). Where they get stuck gets fixed, and what changed is written down. The plan, script and note sheet are in `BEGINNER-TEST.md`; the clickable screens have a tester mode for it.

## Guidance in the app

- A short first-run walkthrough (four or five steps), skippable, replayable from a "?" button.
- Plain-words hints on editing terms ("dip the song," "safe area," "mute for impact").
- Empty screens that say what to upload and why.

## Not in version 1

A full editing timeline · more than one user · public sign-up · a demo mode · posting straight to TikTok or Instagram · generating new footage · a phone app · Spotify audio · a free-form collage canvas, stickers or filters on collages · freehand drawing of your own doodles · AI frame smoothing (later, if needed).

## Look and feel

A video editor for short drama, laid out the way CapCut is (decided January 1, 2027): dark neutral panels, the preview in the middle, the timeline along the bottom, full width, and Small Hours red as the only accent. Details in `DESIGN.md`. It was a typed paper page in a dark editing bay until then. Custom logo built as vector, custom motion, a still version for reduced motion. Custom and head-turning, never vibe-coded.

## Devices

Desktop first for editing. On a phone, a simple Library (recent cuts and stills) opens into preview, downloads and the watermark station.

## Moving around (decided December 24, 2026)

- Inside a cut (beat sheet, preview, export) no top tab is highlighted; the breadcrumb shows where you are. Opening a cut from the Library reopens it; New cut from an episode pre-fills that episode.
- The collage maker has a source picker (series, season, episode).
- Watermarked copies are saved next to each original, in a Watermarked folder.
- Export's checks follow Settings (for example the hidden mark).

## Budget

About $40 a month at most, on free plans during the build. Settings shows the running total, and three spending caps back it up (see "Settings, and what it's costing").

## Security

- **Google is the only way in** (decided December 23, 2026): no passwords, no email sign-in link, no second door. Strangers are kept out three ways, any one of them enough:
  - sign-ups turned off in Supabase, so an unknown Google account is refused;
  - an allowlist check against the owner's address;
  - row-level security, so even a signed-in stranger sees nothing.
- On the owner's side: 2-Step Verification on the Google account, ideally a passkey (it can't be phished).
- Short sessions, and "sign out everywhere".
- Row-level security on every table; parameterized queries only.
- Rate limits on uploads and requests; each file's real type and size checked.
- Private storage, short-lived signed download links, object paths set by the server.
- Keys in environment variables, never in this public repo. No media in the repo, ever.
- One AI model that reads and suggests: it reads shots against the script, proposes angles, writes creative notes and alternate takes. It sees frames, the script and the app's shot notes only, takes no actions, and its output is validated. No agents, no chatbot.

## How it's shipped

1. Research (done: `RESEARCH.md`).
2. User flow diagram (approved December 23, 2026: `user-flow.html`), then the design spec with clickable mockups of every screen and its states (empty, working, error), and the custom logo. Then a test of the mockups with a first-time editor, and fixes (the test was skipped by the owner's choice on December 25, 2026; it can run on the real app once the first screens work). Approved before code.
3. Architecture diagram, approved before code (approved December 25, 2026: `architecture.html`). Then the build order (`BUILD-ORDER.md`): the watermark station works first, and doodles come right after the core cut.
4. The build, on branches with pull requests; merges only on the owner's go-ahead.
5. Delivery: build guide, downloadable ZIP, user guide and technical documentation, kept current with every change.

## On the portfolio

The Beat Sheet page on the Small Hours Pictures site, updated as it gets built; a link to this repo once there's real code (the one exception to the site's no-GitHub rule); a screen recording and stills once it works; the cuts it makes, shown with how they were made.
