# Beat Sheet design

Approved December 24, 2026. The look page, with the main screen, logo, colours, type, parts and motion: [`design/look.html`](design/look.html). Logo files: [`../brand/logo/`](../brand/logo/).

## The idea

**An editing room at 2 a.m., with one typed page on the desk.** The room is dark and neutral so the footage reads true. The only paper is the beat sheet: the story typed on it, the shots pinned to it, the AI's suggestions in blue marker, and a red stamp guarding the ending.

## Logo

A typed page whose lines are a sound wave, cut by a red playhead. In the wordmark the playhead takes the place of the space: Beat|Sheet. Built as vector; the letters are outlined from Courier Prime Bold (SIL Open Font License, which allows use in a logo). No stock icon or other company's mark.

| File | Use |
|---|---|
| `beat-sheet-lockup-dark.svg` / `-light.svg` | Primary, on dark / on white |
| `beat-sheet-stacked-dark.svg` / `-light.svg` | Stacked, for square spaces |
| `beat-sheet-lockup-black.svg` / `-white.svg` | One colour |
| `beat-sheet-icon.svg`, `-icon-light.svg`, `-icon-black.svg`, `-icon-white.svg` | App icon |
| `beat-sheet-favicon.svg` | 16–32 px: three bold lines, thicker playhead |

- **Clear space:** one typed line's height (the icon's line spacing) on every side.
- **Smallest size:** lockup 120 px wide; icon 16 px, where the favicon takes over.
- **Colour:** paper and ink with the safelight playhead (#ff4b1f on dark, #e8401a on light), or one colour, black or white.
- "a Small Hours Pictures tool" appears under the wordmark in the primary lockups only.
- The watermark on videos and stills is the studio's full lettered Small Hours Pictures logo, not the Beat Sheet logo.

## Colour: brighter accents

| Token | Hex | Job | Contrast |
|---|---|---|---|
| Room | #14120e | Main background | paper on it 14.8 : 1 |
| Panel | #1e1b16 | Side panels, bars | paper on it 13.6 : 1 |
| Paper | #ece4d2 | The beat sheet; main text on dark | ink on it 13.6 : 1 |
| Ink | #1d1b17 | Typed text on paper | |
| Safelight | #ff4b1f | Playhead, downbeats, main button, warnings on dark | on the room 5.6 : 1; room-coloured text on it |
| Stamp | #c42e0b | The stamp and warnings on paper | on paper 4.3 : 1, bold only |
| Marker blue | #1d3fd6 | The AI's notes on paper, only | on paper 6.1 : 1 |
| Marker, on dark | #7b96ff | AI suggestions on the dark room | on the room 6.8 : 1 |
| Muted | #a59d8c | Secondary text | on the room 6.9 : 1 |

Rules: the room stays neutral (no coloured backgrounds, so footage colour isn't skewed). Blue means the AI is suggesting, and nothing else uses it. Safelight means "here" (the playhead, the main action) or "watch out".

## Type

- **Courier Prime:** the beat sheet, scripts, timecodes, headings. Screenplays are set in Courier.
- **Instrument Sans:** buttons, labels, settings.
- **Caveat:** the AI's handwritten marker notes only, so a suggestion never looks like a decision.
- Scale: 48 title · 24 heading · 17 beat text · 15 body · 13 label.

## Spacing and shape

8-point grid, 4 for tight spots. Paper corners 3 px, controls 6 px. Shadows only on the two physical objects: the paper and the video frame.

## Parts

Buttons (one safelight main action per screen), the per-clip sound switch (Song / Clip / Both), speed switch (Normal, 50%, 25%, slow into the beat), mode cards, drop zone, marker note, stamp, text-effect picker, editor's note with "Do it for me" and "Show me how", and plain error messages that say what to do next.

## Motion

Everything moves like something physical: a shot snaps onto the beat with a small thunk, downbeats pulse while the cut plays, the working screen types out each stage, the stamp lands. With reduced motion on, each shows its final state.

## Screens

Clickable mockups of all eleven screens, each in its empty, working and error states, with phone views of the preview and the watermark station: [`design/screens.html`](design/screens.html) (draft for review, December 24, 2026).

1. Sign in · 2. Walkthrough · 3. Library (folders, batch uploads) · 4. Set up a cut (optional script, ending marker) · 5. Working and Pick an angle · 6. Beat sheet (simple first, More with speed, text effects and doodles, Show me how) · 7. Preview · 8. Collage maker · 9. Export and Your files · 10. Watermark station · 11. Settings (watermark, series fonts, usage and AI cap, notes and help)

Next: a test of these mockups with a first-time editor, then fixes (skipped by the owner's choice on December 25, 2026; it can run on the real app later). The plan and kit are in [`BEGINNER-TEST.md`](BEGINNER-TEST.md); the screens page has a **Start the beginner test** button for it.
