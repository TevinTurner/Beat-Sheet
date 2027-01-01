# Beat Sheet

A private web app for Small Hours Pictures that turns finished episodes into short promos (teasers, trailers, episode promos and fan montages), using each episode's own script, and puts the studio's watermark on everything it makes.

**Status: being built.** The plan, the research, the screen designs and the architecture are approved, and the build is under way, one milestone at a time ([build order](docs/BUILD-ORDER.md)). Working now: Google sign-in for the owner only; the Library, where a season's episodes, script, songs and stills upload in one go and file themselves by series, season and episode, each series set as vertical or widescreen, with collections, versions, Recently deleted (for files and whole series) and a storage meter; each episode's progress from upload to posted; and the watermark station, which puts the studio's logo on stills and episodes and keeps it clear of faces. The app also reads each script into episodes, scenes and lines and asks you to confirm which episode is which, finds every cut in an episode, and finds a song's tempo and beats. The AI has a monthly spending cap with a Usage page, and reads a season script on request into story notes: each episode's turning points, what a promo must never show, and its strongest lines, then reads each episode's shots against it: each shot's scene, who's on screen, its line, how charged it is, and whether it gives something away. The core cut (Milestone 4) is under way: a cut can be set up from any episode (teaser, trailer, episode promo or fan montage), Claude suggests angles for it, and the first cut is made on the song's beats with every shot checked against the spoiler rules (or without AI help, free), then edited on the beat sheet: swap, move and set the sound of each shot, always on the beat, with every version kept, and played back with the song from small preview copies; the song can be swapped, moved to start on another bar, set quieter and faded, and shots can carry words on screen (typed, or the script's line as a caption), with black text cards anywhere in the cut, in each series' own title and companion fonts (from Google Fonts or uploaded). **New look (January 1, 2027):** a dark, full-width video-editor layout with a sidebar and Small Hours red as the one accent; the editor is rebuilt next to work like CapCut, including fan-edit and montage tools. **Change of direction (January 1, 2027):** the episode is the one source, with no script to upload; the worker now transcribes each episode's dialogue, and next Claude reads the episode itself for shot notes and spoilers ([plan](docs/BUILD-ORDER.md)).

## Why it exists

Small Hours Pictures makes short-drama series, vertical (9:16) or widescreen (16:9), and every episode needs promos. Today's tools either make new footage from a one-line description, or chop long videos into random clips. None of them reads the script.

Beat Sheet does. It knows which moments carry the story, cuts them to the beat of a song, and never gives away the ending.

**Why the name:** in screenwriting, a *beat sheet* is a page that lists a story's key moments in order. That page is the app's main screen: the story's moments typed down one side, the song's beats along the bottom, and the shots lined up against both.

## How it works

![Map of Beat Sheet: sign in with Google, land in the library, then either cut something new (set up, working, beat sheet, preview, export, files) or watermark something finished. Saved edits reopen on the beat sheet. Red notes mark what can go wrong and what the app does.](docs/user-flow.svg)

There are three jobs, and everything you make lands in one library.

**Make a new cut**
1. Add an episode, its script and a song.
2. Pick what to make: a teaser, trailer, episode promo or fan montage.
3. The app finds every shot, reads them against the script, and finds the song's beats.
4. A first cut appears on the beat sheet.
5. Swap or reorder shots, choose whose sound plays on each clip, slow a clip down, and type your own text on a shot or on a black screen between shots.
6. Watch it, then save it sized for TikTok, Reels or Instagram Stories.

**Make a collage.** Pick from the app's suggested frames or grab your own from any moment, drop them into a preset layout, and adjust it.

**Watermark something finished.** Add a finished episode, a collage or a still, and download it with the watermark on.

The [full map](docs/user-flow.html) also lists all eleven screens, and what each one shows when it's empty, busy, or something goes wrong.

## Key decisions

- **Four kinds of promo:** teaser (10–30 seconds), trailer (30–60 seconds), episode promo (under 10 seconds) and fan montage (10–25 seconds).
- **AI reads and suggests, you decide:** it matches each shot to the script, proposes two or three creative angles for each promo, writes creative notes in the margin, and makes alternate takes to compare. Finding shots, beats, sound, text and making the video are ordinary code. The AI can't change anything on its own, and there's no chatbot.
- **Notes like an editor would give:** blue-pencil notes on the beat sheet flag a weak first two seconds, text too quick to read, cuts off the beat or a shot that gives away the ending, each with a one-click fix. Creative suggestions follow the studio's own playbook and learn what you keep.
- **The script protects the ending, and it's optional.** With a script, the app knows the story and keeps the ending out. Without one, it holds back the last part of the episode by default and you drag the marker to where the ending starts; the cut is made from the footage alone. If the AI step fails, you can try again or cut without AI help.
- **Scripts read in three steps:** plain code splits the script into episodes, scenes and lines; the AI reads the story once per series (beats, twists, strong lines) and saves its notes; each cut then matches shots to scenes. Everything the AI points to is checked against the script.
- **Filed for you:** series, season, episode, with each episode's cuts, frames and collages inside, plus your own collections for gathering things from anywhere (a file can be in several).
- **Upload a batch at once.** Drop a season's episodes, scripts, songs and stills together; the app sorts them, pairs scripts with episodes for you to confirm, and keeps uploading while you work.
- **One script for the whole series.** Episodes are uploaded one at a time as they're made, against a season script uploaded once. The app matches each episode to its part of the script, keeps everything after it out of the cut, and lets a trailer reveal the series set-up but never the later twists.
- **Slow motion, smoothly:** slow any clip to half or quarter speed, or use a one-click speed ramp that lines up with the song's beats. The app fills in the missing frames so slowed clips don't stutter.
- **Collages from preset layouts:** grids, a strip, a filmstrip and a contact sheet. Swap, crop and caption the frames, and size them for Stories, feed posts or carousels. Deliberately not a free-form canvas.
- **Sound, clip by clip:** play the song, the clip's own sound, or both, with the song dipping under dialogue. Or cut to silence for one big moment.
- **Text you type, with six simple effects:** on a shot or on a black screen between shots, in the series' own fonts. Effects include appearing exactly on a beat of the song, or word by word on the beats. Nothing bouncy or gimmicky.
- **Hand-drawn doodles:** a library of original doodles (love, sparkle, mood and weather, reactions, marks, handwritten words) plus ready-made bursts like "First look" and "Heartbreak". They boil like frame-by-frame animation, pop out from a face on the beat and never cover it. Upload your own too. Vector animation, no AI cost.
- **See what it's costing:** a Settings screen shows this month's AI spend, the cost of each cut, processing time and storage. A monthly AI cap pauses the AI step when it's reached, and you can still cut without it.
- **A watermark that's hard to remove:** the studio's logo goes on everything posted. The app places it near the people in each shot (never over a face), shifts it slightly from shot to shot, and keeps it clear of the app's buttons, so it can't be cropped off in one move. An invisible signature in the pixels can also prove a re-upload came from the studio. Clean versions stay private.
- **Easy for a first-time editor:** the app makes the first cut, each shot shows only the basics with more on request, labels use plain words, and everything can be undone. Every suggestion offers "Do it for me" or "Show me how", a short walk-through on the real controls, so you learn the edit instead of just getting it. The steps are filled in from your actual cut, checked before they're shown, and tested automatically against the one-click fix. The clickable designs are tested on someone who has never edited before any code is written.
- **Built for one person:** sign in with Google only. No sign-up, no passwords, no demo mode.
- **Made for a computer first:** watermarking and previews also work on a phone.

## What it's built with, and what it costs

| Part | What it does | Tool | Per month |
|---|---|---|---|
| The website | The screens you use | Next.js, hosted on Vercel | $0 |
| Accounts and storage | Sign-in, saved edits, private files | Supabase (free while building, paid plan for real episodes) | $0, then $25 |
| Video processing | Finds shots, applies sound, text and watermark, makes the files | A small Python and ffmpeg program on Modal, paid by the second | about $0 (covered by free monthly credit) |
| The AI step | Matches each shot to the script | Claude, which can read images; sent in batches at half price | about $3–6 |
| Detection tools | Find cuts between shots, the song's beats, and faces (so text doesn't cover one) | PySceneDetect, Beat This!, OpenCV YuNet | $0 |
| **Total in real use** | | | **about $28–31** (limit: $40) |

## Keeping it safe

- **Strangers can't get in,** even with their own Google account. New accounts are switched off, only the owner's address is let through, and the database itself refuses to show anyone else the files (row-level security).
- **Uploads are checked.** The app checks each file is what it claims to be and isn't too big, and limits how much can be uploaded or processed per hour, so a runaway job can't run up a bill.
- **Files stay private.** Downloads use links that expire after a short time.
- **The AI can't be tricked by what's on screen.** Text in an episode (a phone message, a sign) or in a script is treated as material to look at, never as instructions. The AI has no ability to act, and its answers are checked before they're used.
- **This code is public, so it never holds passwords, keys or media.** Keys are kept in the hosting settings; episodes, songs and stills are kept in private storage.

## Documents

- [The plan](docs/BRIEF.md): what version 1 does and doesn't do.
- [The research](docs/RESEARCH.md): costs, technical options and sources.
- [The full map](docs/user-flow.html): every step and every screen. Download the file and open it in a browser.
- [How it's built](docs/architecture.html): the parts and how they talk to each other, in plain words first, then for engineers. Download and open in a browser.
- [The build order](docs/BUILD-ORDER.md): the milestones, what each one lets you do, and what's done.
- [Setting up the accounts](docs/SETUP.md): Supabase, Google, Vercel and Modal, step by step.
- [The database](supabase/README.md): the tables, the four locks and the stranger test.

A user guide will be added once there's enough of the app to guide you through.

## Code

- `web/`: the Next.js app (the editing desk and the front desk).
- `supabase/`: the database tables, their locks and the stranger test.
- `worker/`: the Python worker on Modal (the lab, and the only place secret keys live).
- `.github/workflows/ci.yml`: the checks every pull request runs (a scan for keys, lint, types, tests, build).
- `docs/SETUP.md`: setting up the accounts, step by step.
