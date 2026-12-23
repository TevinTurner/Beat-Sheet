# Beat Sheet

A private web app for Small Hours Pictures that cuts teasers, trailers, episode promos and fan montages from finished episodes, using each episode's own script, and watermarks everything it exports.

**Status: in planning.** The brief, research and user flow are approved. Design and clickable mockups come next; no code yet.

## Why it exists

Small Hours Pictures makes vertical short-drama series, and every episode needs promos. Existing tools either generate new footage from a logline or chop long videos into clips. None of them reads the script. Beat Sheet does: it knows which moments carry the story, cuts them to the song's beats, and keeps the ending and the cliffhanger out of every promo.

## How it works

![Beat Sheet user flow: sign in with Google, land in the library, then either cut something new (set up, working, beat sheet, preview, export, files) or watermark something finished. Saved edits reopen on the beat sheet. Red notes mark what can go wrong and what the app does.](docs/user-flow.svg)

Two jobs, one library. A **new cut** goes from an episode, its script and a song to a first cut laid out on a beat sheet: the script's beats down one side, the song's beats along the bottom. From there you swap and reorder shots, set each clip's sound, add text, preview, and export for TikTok, Reels or Instagram Stories. The **watermark station** takes a finished episode, collage or still and hands it back watermarked. The [full flow](docs/user-flow.html) lists all ten screens and their states.

## Key decisions

- **Four modes:** teaser (10–30 s), trailer (30–60 s), episode promo (under 10 s) and fan montage (10–25 s).
- **AI for one step only:** a vision model reads each shot against the script. Shot detection, beat tracking, sound, text and rendering are plain code. No agents, and the model can't take actions.
- **The script protects the ending.** It's required for teasers, trailers and promos; optional for fan montages, with a warning. If the AI step fails, the app offers "try again" or "cut without the script".
- **Sound, clip by clip:** song only, the clip's own sound, or both, with the song dipping under dialogue; "mute for impact" for silence on a moment.
- **A watermark on everything posted,** the studio's logo, set up once. Clean masters stay private.
- **One user, Google only.** No sign-up, no passwords, no demo mode.
- **Desktop-first** for editing; the watermark station and previews work on a phone.

## Stack and running cost

| Piece | Choice | Per month |
|---|---|---|
| Front end | Next.js on Vercel | $0 |
| Sign-in, database, storage | Supabase (Free while building, Pro for real episodes) | $0, then $25 |
| Video processing | Python worker with ffmpeg on Modal, billed per second | ~$0, inside monthly credits |
| Reading shots against the script | Claude (vision), through the Batch API | ~$3–6 |
| Shots, beats, faces | PySceneDetect, Beat This!, OpenCV YuNet | $0 |
| **Total in real use** | | **~$28–31** (cap: $40) |

## Security

- **Strangers are kept out three ways,** any one enough: sign-ups off, an allowlist check, and row-level security on every table and file.
- **Uploads are checked** for their real type and size, and uploads and processing are rate-limited.
- **Files stay private,** with short-lived signed download links.
- **Text inside an episode or script is treated as data,** never instructions: the AI step has no tools and its output is validated.
- **This repo is public, so it never holds keys or media.** Keys live in environment variables; episodes, songs and stills live in private storage.

## Documents

- [Build brief](docs/BRIEF.md): what version 1 does and doesn't do.
- [Research](docs/RESEARCH.md): costs, technical options and sources.
- [User flow](docs/user-flow.html): the map, every step, and every screen's states. Download the file and open it in a browser.

Design spec, mockups, build guide and user guide will be added as they're made.
