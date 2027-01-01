# Beat Sheet design

> **New look, January 1, 2027.** The app now looks like a dark video editor in the way CapCut does: near-black and grey panels, one typeface, full-width screens, a sidebar on a computer, and Small Hours red as the only accent. The approved mockups are a private Claude canvas, "Beat Sheet redesign mockups" (editor on a computer and a phone, Home, Library, Settings). The colours and type below replace the December ones; the logo stays. The editor itself is rebuilt next (`BUILD-ORDER.md`).

Approved December 24, 2026. The look page, with the main screen, logo, colours, type, parts and motion: [`design/look.html`](design/look.html). Logo files: [`../brand/logo/`](../brand/logo/).

## The idea

**A video editor built for short drama.** Dark and neutral so the footage reads true, laid out the way people who edit short video already know: the preview in the middle, tools and settings beside it, the timeline along the bottom, full width. What makes it Beat Sheet is on screen: every cut sits on the beat, and the ending is visibly locked away. (December's idea, "an editing room at 2 a.m. with one typed page on the desk", is retired with the paper look.)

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

## Colour (January 1, 2027)

| Token | Hex | Job | Contrast |
|---|---|---|---|
| Room | #0d0d0f | The window | text on it 16.5 : 1 |
| Panel | #17171a | Sidebar, panels, cards | text on it 15.2 : 1 |
| Raised | #202024 | Fields and cards inside a panel | text on it 13.8 : 1 |
| Line | #2b2b30 | Borders and dividers | |
| Text (`--paper`) | #ececef | Main text | |
| Muted | #a1a1a8 | Secondary text | on the room 7.6 : 1, on a panel 7.0 : 1 |
| Small Hours red (`--safelight`) | #ff4b1f | Playhead, selection, the main button, warnings | on the room 5.8 : 1; dark text on it 5.8 : 1 |
| Red as text (`--accent-text`) | #ff8a6b | The selected item's label, links, AI notes | on the room 8.4 : 1 |
| Red tint (`--accent-tint`) | #2a1610 | A selected item's fill | red text on it 7.5 : 1 |

Rules: the room stays neutral (no coloured backgrounds, so footage colour isn't skewed). Red is the only accent and means "here" (the playhead, what's selected, the main action) or "watch out". Text on a red button is dark, never white (white on this red is too faint to read).

## Type

- **Instrument Sans** for everything: headings, buttons, labels, timecodes. Courier Prime and Caveat are gone from the app (Courier Prime stays in the logo's letters).
- Each series' own title and companion fonts appear only in its words on screen (titles, captions, cards).
- Scale: 32 big card title · 24 page title · 18 section · 15 body · 13 label.

## Spacing and shape

8-point grid, 4 for tight spots. Controls 8 px corners, cards 10 to 14 px. No paper; shadows only on popups. Screens use the full width of the window; only long settings forms keep a readable width.

## Parts

Buttons (one safelight main action per screen), the per-clip sound switch (Song / Clip / Both), speed switch (Normal, 50%, 25%, slow into the beat), mode cards, drop zone, marker note, stamp, text-effect picker, editor's note with "Do it for me" and "Show me how", and plain error messages that say what to do next.

## Motion

Everything moves like something physical: a shot snaps onto the beat with a small thunk, downbeats pulse while the cut plays, the working screen types out each stage, the stamp lands. With reduced motion on, each shows its final state.

## Screens

Clickable mockups of all eleven screens, each in its empty, working and error states, with phone views of the preview and the watermark station: [`design/screens.html`](design/screens.html) (draft for review, December 24, 2026).

1. Sign in · 2. Walkthrough · 3. Library (folders, batch uploads) · 4. Set up a cut (optional script, ending marker) · 5. Working and Pick an angle · 6. Beat sheet (simple first, More with speed, text effects and doodles, Show me how) · 7. Preview · 8. Collage maker · 9. Export and Your files · 10. Watermark station · 11. Settings (watermark, series fonts, usage and AI cap, notes and help)

Next: a test of these mockups with a first-time editor, then fixes (skipped by the owner's choice on December 25, 2026; it can run on the real app later). The plan and kit are in [`BEGINNER-TEST.md`](BEGINNER-TEST.md); the screens page has a **Start the beginner test** button for it.
