# Beat Sheet: research

Done December 23, 2026, to settle the open questions in `BRIEF.md`. Prices and limits change; each one below says where it came from. **Verified** means the vendor's own page or docs; **third-party** means a blog or aggregator, to be re-checked against the vendor before paying for anything.

## The recommendation in one table

| Piece | Choice | Why | About per month |
|---|---|---|---|
| Front end | Next.js (React), hosted on Vercel Hobby | The largest set of libraries for editor-style interfaces (drag and drop, waveforms, video players), first-class on Vercel, and Supabase ships sign-in helpers for it | $0 |
| Sign-in, database, storage | Supabase: Free while building, **Pro** once real episodes go in | Free caps a single upload at 50 MB and pauses after a week without use; Pro raises the upload cap and never pauses | $0, then $25 |
| Video processing | A Python worker on **Modal**, scaling to zero | Pay per second only while a job runs; Python and ffmpeg run natively; the Starter plan's $30 of monthly credits covers this usage (verified on Modal's pricing page) | about $0 (inside credits) |
| AI step | Claude Opus 5.6, frames downscaled, through the Batch API | Strongest at reading images against a script; batching halves the price because a cut can wait a minute | about $3 to $6 |
| Shots | PySceneDetect first, TransNetV2 only if dissolves get missed | Fast on a CPU and accurate on hard cuts, which is what these episodes mostly use | $0 |
| Beats | Beat This!, with librosa as a fallback | State-of-the-art beat tracking, installable with pip | $0 |
| Faces (text warnings) | OpenCV's YuNet detector | Needs only OpenCV, which the worker already has | $0 |
| **Total once in real use** | | | **about $28 to $31**, under the $40 cap |

## 1. Where the video processing runs

**In the browser: no.** ffmpeg compiled for the browser (ffmpeg.wasm) works inside WebAssembly's memory, which is effectively about 2 GB in Chrome; the whole input file is copied into that memory first. Developers report a 1 GB file killing the tab, and its own docs say to expect lower performance than native ffmpeg. Fine for small clips, wrong for full-quality episodes. (third-party: [dev.to, 2026](https://dev.to/as1as/wasm-in-2026-what-i-found-after-testing-it-for-a-video-platform-3lne), [GitHub issue](https://github.com/ffmpegwasm/ffmpeg.wasm/issues/623), [Transloadit](https://assets.transloadit.com/devtips/extract-thumbnails-from-videos-in-browsers-with-ffmpeg-wasm/))

**On a small server: yes.** Two good fits for a worker that sits idle most of the time:

- **Modal (recommended).** Checked on Modal's own pricing page, December 23, 2026: CPU **$0.0000131 per physical core per second** (one physical core = 2 vCPUs, minimum 0.125 cores per container) and memory **$0.00000222 per GiB per second** (minimum 128 MiB). The **Starter plan is $0 a month plus $30 of compute credits a month**, with up to 3 seats, 250 containers, 5 scheduled jobs and 1 day of logs. A container stays alive for 60 seconds after its last job, and that time is billed. A ten-minute job on 2 cores and 4 GiB comes to about 2 cents, so normal use stays well inside the credits. Python-first, ffmpeg installs in the image, scales to zero. Billing, from Modal's billing guide: **a payment method must be on file to use Modal at all.** Usage past the credits is **charged automatically** at the end of the monthly cycle (and sooner, the first time usage crosses certain thresholds). There's no opt-in step, and no email alerts are mentioned. The protection is a **spend limit** set on the Usage & Billing page: when it's reached, Modal stops anything that would cost out-of-pocket money. Without one, Modal uses a default (the cycle's usage limit minus credits). **Set a small spend limit (for example $5) when the account is created.** Whether unused credits roll over isn't stated; assume they don't. ([billing guide](https://modal.com/docs/guide/billing), [budgets](https://modal.com/docs/guide/budgets)) (verified: [modal.com/pricing](https://modal.com/pricing); the plan table was read from a summary of the page, so give it one look before signing up)
- **Fly.io (backup).** Per-second billing, and a stopped machine costs only its disk (about $0.15 per GB a month); a small always-on machine is about $5.70 a month. (third-party: [Northflank](https://northflank.com/blog/railway-vs-flyio), [costbench](https://costbench.com/compare/flyio-vs-railway/))

Railway was also compared; it's simpler but costs more for sustained compute. Supabase's own Edge Functions aren't built for long ffmpeg jobs.

## 2. Supabase

- **Free plan:** 1 GB of file storage, 5 GB of downloads, **50 MB per uploaded file (can't be raised)**, two projects. A free project **pauses after a week without database activity** (a warning email comes first). (verified: [file limits](https://supabase.com/docs/guides/storage/uploads/file-limits), [pricing](https://supabase.com/pricing), [pausing](https://supabase.com/docs/guides/platform/free-project-pausing))
- **Pro plan:** $25 a month, never pauses, upload cap raisable up to 500 GB. (verified: same pages) Included storage is reported as 100 GB with cheap overage. (third-party)
- **What this means:** build and test on Free with short clips; move to Pro when full episodes start going in.
- **Security notes from Supabase:** storage uses the same row-level security as tables (on `storage.objects`); private buckets refuse anonymous access by default; the usual pattern ties each file's top folder to the user's ID. Supabase is retiring its legacy API keys in late 2026, so the app starts on the new keys. Supabase's built-in rate limits cover sign-in endpoints only, so the app adds its own limits in front of uploads and processing. (verified: [storage access control](https://supabase.com/docs/guides/storage/access-control), [security retro](https://supabase.com/blog/supabase-security-2025-retro), [production checklist](https://supabase.com/docs/going-into-prod))

## 3. The AI step

**Model: Claude Opus 5.6** (`claude-opus-5-6`), $4 per million input tokens and $20 per million output tokens. Claude Sonnet 5.6 is half that ($2 / $10) and can be compared on real episodes later; that's the owner's call, not a default.

**How images are billed:** an image costs `ceil(width / 28) × ceil(height / 28)` tokens. A vertical frame downscaled to 504 × 896 is 18 × 32 = **576 tokens**, plenty to read faces, hands and a phone screen.

**Per episode (1 to 3 minutes):**

| | Tokens | Cost on Opus 5.6 |
|---|---|---|
| Up to 120 frames at 576 tokens | ~69,000 | |
| Script and instructions | ~8,000 | |
| **Input total** | ~77,000 | ~$0.31 |
| Output (a short structured note per shot, plus thinking) | ~12,000 | ~$0.24 |
| **Per episode** | | **~$0.55**, or **~$0.28** through the Batch API (half price) |

Ten episodes a month: about $3 to $6.

**Creative help** (angles, creative notes, alternate takes; added December 24, 2026) sends text only: the script plus the shot notes from the step above, roughly 10,000–20,000 tokens in and 2,000–3,000 out. About 5–10¢ per cut on Opus 5.6. Ten cuts a month adds about $1, still well inside the $10 in-app cap.

**Settings:** adaptive thinking, structured output (a fixed JSON shape: one entry per shot ID with characters, action, matching script line, charge 1 to 5, and whether it reveals the ending). One frame per shot, two or three for long shots.

**Data note:** Opus 5.6 requires Anthropic's standard 30-day data retention for API requests. Frames of unreleased episodes would be held under that policy for 30 days.

**Prompt injection:** an episode can contain text on screen (a phone message, a sign) and the script is text, so both are treated as data, never instructions:

- The model has **no tools**: it can only return the JSON shape.
- Frames and script go in clearly labeled as material to analyse.
- Every reply is validated: shot IDs and times must match shots the app found; anything else is dropped.
- Nothing the model returns is ever run as code, a query or a file path.

(source: the Claude API documentation bundled with Claude Code, model table cached December 10, 2026)

## 4. Finding shots, beats and faces

- **Shots: PySceneDetect,** colour-change detection on the CPU. On the BBC benchmark it scored F1 0.889 against TransNetV2's 0.967; the gap is mostly on dissolves and gradual transitions, and the two agree closely on clean cuts. Start with PySceneDetect; add TransNetV2 (a neural network) only if real episodes show missed transitions. (third-party papers: [Cosmos](https://arxiv.org/pdf/2501.03575), [CineTrans](https://arxiv.org/pdf/2508.11484); [PySceneDetect benchmark](https://raw.githubusercontent.com/Breakthrough/PySceneDetect/main/benchmark/README.md))
- **Beats: Beat This!** reports state-of-the-art accuracy without extra post-processing and installs from pip. madmom is older and awkward to install on current Python. librosa's `beat_track` is the simple baseline and the fallback. (verified: [Beat This! on PyPI](https://pypi.org/project/beat-this/), [paper](https://huggingface.co/papers/2407.21658.md), [librosa](https://librosa.org/doc/main/_modules/librosa/beat.html))
- **Faces: YuNet** through OpenCV (box, five landmarks, score; lightweight). MediaPipe's Face Detector is the alternative. Either runs in the worker. (third-party: [LearnOpenCV, July 2026](https://www.learnopencv.com/face-detection-opencv/); verified: [MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector/python))

## 5. Platform safe areas (1080 × 1920)

Sources disagree and none is an official Meta or TikTok spec, so these are a conservative starting point, to be checked against each app's own overlay during the build. (third-party: [Adaptlypost 2026](https://adaptlypost.com/blog/social-media-safe-zones-2026-complete-guide), [Zeely](https://zeely.ai/blog/master-instagram-safe-zones/))

| Platform | Keep clear at top | Keep clear at bottom | Safe centre |
|---|---|---|---|
| TikTok | ~108 px | ~320 px | ~900 × 1492 |
| Reels | ~210 px | ~310 px | ~996 × 1400 |
| Story | ~120 px (more on notched phones) | reply bar | figures vary, ~1080 × 1420 to 984 × 1500 |
| Safe on all three | | | **900 × 1400, centred** |

A Story segment holds up to 60 seconds, so every mode fits in one.

## 6. Hosting the front end

Vercel's Hobby plan is free and limited to **personal, non-commercial use**. A private tool for one person fits; Vercel doesn't spell out where promoting your own studio sits. If that ever becomes a question, Pro is $20 a month. (verified: [Vercel terms](https://vercel.com/terms), [fair use](https://vercel.com/docs/v2/platform/fair-use-policy))

## 7. What else is out there (fresh check)

Still no tool that cuts a scripted drama's teaser from its own footage using its own script. HeyGen, invideo and Fotor mostly generate new footage from a logline, with your own clips as an extra; Opus's trailer workflow is text-to-video; CapCut's Dreamina generates 5 to 180 seconds of footage. None mentions beat-syncing your own footage to a script. (third-party: [HeyGen](https://www.heygen.com/tool/movie-trailer-maker), [invideo](https://invideo.io/make/movie-trailer-maker/), [Opus](https://www.opus.pro/agent/workflows/ai-teaser-video-maker), [Dreamina](https://dreamina.capcut.com/ai-video/trailer-creator), [Cut.Pro](https://cut.pro/en/blog/how-to-make-ai-movie-trailer-2026))

## 8. Design inspiration (principles, not layouts)

From One Page Love:

- **Solea** ([solea-dj.com](https://solea-dj.com/)): shows its music analysis (tempo, beats, stems) as a dot-matrix picture. *Principle:* make the analysis visible and beautiful; the beat strip can be the thing people remember.
- **Clips** by Plastic ([plastic.audio/clips](https://plastic.audio/clips)): vertical cards labelled by song section (Verse, Chorus, Bridge), and it says "No timeline." *Principle:* structure beats a timeline; label cuts by story beat, the way the beat sheet will.
- **Premotio** ([premotio.com](https://premotio.com)): library on the left, the vertical frame in the centre, properties on the right. *Principle:* a calm three-part layout keeps the vertical frame the hero.

## Still to confirm before paying

- Modal: set a small spend limit when the account is created (a card is required; usage past the credits is charged automatically).
- Each platform's safe area in the apps themselves.
- Opus 5.6 against Sonnet 5.6 on one real episode, if cost ever matters (owner's call).
- Supabase Free pausing during the build: fine to let it pause and wake it, or keep it active.
