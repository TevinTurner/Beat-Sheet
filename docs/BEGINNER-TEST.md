# Beginner test: plan and kit

A test of the clickable screens with someone who has never edited a video or made a collage, before any code is written. Wherever they get stuck becomes a fix. (Plan added December 24, 2026.)

## What we want to learn

- Can a first-time editor make a teaser, change it, and get a file out, **without help**?
- Which words, buttons or steps make them hesitate, guess wrong, or give up?
- Do the simple-first promises hold: the first cut made for them, basics on each shot, more under More, plain labels, Show me how?

## Who

- **One person at minimum, two if possible.** Someone who has never used an editing app (CapCut, iMovie, Premiere) and doesn't know this project.
- In person on a computer, or on a video call with screen sharing. Not on a phone: editing is desktop first.
- In notes they are **Tester A**, **Tester B**: no full names, no photos. Screen recording only if they say yes.

## Setup (5 minutes before)

1. A computer with Chrome, the browser in full screen (F11, or Ctrl+Cmd+F on a Mac).
2. Open the clickable screens (`docs/design/screens.html`, or the screens page in Claude) and click **Start the beginner test** at the top right. Adding `#test` to the file's address does the same.
3. Tester mode hides the review panels and starts at sign-in. Waiting screens move on by themselves. Buttons that aren't built show a note: "This part isn't built in the mockup. Say out loud what you expected to happen."
4. Keys for the person running it: **Shift+L** shows a timed log of every screen and click, including every dead end, ready to copy into the notes. **Shift+Esc** leaves tester mode. Reloading starts again.
5. Print or open the note sheet below. Have a timer.

About 30 minutes in all: 3 to introduce, about 20 for the tasks, 5 for questions.

## What to say first (read it out)

> Thanks for doing this. We're testing the app, not you: if something is confusing, that's the app's fault, and it's exactly what we want to find.
>
> Please think out loud as you go: what you're looking for, what you expect to happen, what surprises you.
>
> I'll read you a few tasks. I'll try not to help, so it may feel a bit awkward when you're stuck. That's fine; just say what you're thinking.
>
> Everything in it is sample content: stand-in pictures, a sample script, a sample song. Some buttons aren't built yet; a note will say so. You can stop any time.

## The tasks

Read each task exactly as written. The words avoid the app's labels on purpose, so the test shows whether the labels make sense. After each one, ask: **"How easy was that, from 1 (very hard) to 7 (very easy)?"**

**Warm-up (not scored): "Sign in."**
Expected: Continue with Google, then the welcome tour (they can skip it).

| # | Read out | Done when | Expected path | Watch for |
|---|---|---|---|---|
| 1 | "You have Episode 1 of a show, its script and a song already in the app. Make a short teaser for TikTok." | They reach the beat sheet with a first cut | Library → Episode 1 (or New cut) → Start the cut → pick an angle → beat sheet | Do they understand "angle" and "How much may it reveal?" Do they notice the cut was made for them? |
| 2 | "The moment she reads the message goes by too fast. Make it slower." | Speed set to 50% or 25% | Beat sheet → More → Speed | Do they find More? Do they know which shot is selected? |
| 3 | "On that same moment, add some hand-drawn hearts or sparkles around her." | A doodle picked, or a ready-made burst added | More → Doodles, or Open the library → Add to shot 12 | Is "doodles" clear? Do they find the library, and do they get the bursts? |
| 4 | "Get the teaser ready to post on TikTok." | They see Your files | Export → both warnings handled (Fix it, or Show me how) → Make the files | Do they read the warnings or skip them? Is "clean master, never post this" clear? |
| 5 | "You also have still photos from Episode 2. Put the studio's logo on them so nobody can take them, and download one." | They click Download this one | Watermark tab (or Library → Watermark station) → Choose files → Download | Do they find "Watermark"? Do they get the dashed box (the face it avoided)? |

**If time is left (talk-through, less of it is built): "Make a collage of four moments from Episode 1 for Instagram."** Ask them to point and say what they'd do.

### When they're stuck

Stuck means **30 seconds without progress**, or they ask for help. Give the smallest hint that works, and note which level:

1. "What are you looking for?" (often enough on its own)
2. A pointer to an area: "Have a look at the top," or "at the panel under the picture."
3. Show them, then move to the next task.

## Note sheet (one per tester)

Tester: ____  Date: ____  In person / video call

| # | Result (alone / with hint 1–3 / not done) | Time | Ease 1–7 | Where they hesitated or guessed wrong | What they said (exact words) |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| 4 | | | | | |
| 5 | | | | | |

Words they misread or asked about: ______________________

Dead ends they tried (also in the log): ______________________

## Questions at the end

1. What was the hardest part?
2. Was there a word or button that didn't make sense?
3. If you made videos, would you use this? Why or why not?
4. One word to describe it.

## Passing, and what gets fixed

- **Pass:** at least 4 of the 5 tasks done alone, none "not done", and an average ease of 5 or more.
- **Always fixed before code:** any task that needed a hint or wasn't done; any word that was misread; any place they clicked expecting something that belongs in the first version.
- **Noted for later:** dead ends that are simply unbuilt parts of the mockup, and wishes beyond the plan.
- Results go in `docs/BEGINNER-TEST-RESULTS.md`: per task, what happened, the fix, and where the fix landed (screens, brief, or both). Tasks that failed are tried again after the fixes, with the same person or a new one.
