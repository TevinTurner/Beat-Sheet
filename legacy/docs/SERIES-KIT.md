# The series kit

Added December 29, 2026. One file that sets up a series in Beat Sheet in a single step, instead of filling in its settings by hand. Claude makes it from the studio's series record when a series is set up; you upload it once. Nothing connects Beat Sheet to Claude: the kit is a file you choose to upload.

## What's in it

A `.zip` named `[Series] - Series kit.zip`:

```
series-kit.json
characters/   approved character images (PNG, JPG or WEBP): each character's portrait plus each approved outfit look
fonts/        font files, only when a font isn't from Google Fonts (.ttf, .otf, .woff2)
```

`series-kit.json`:

```json
{
  "kit_version": 1,
  "series": {
    "title": "Series title",
    "slug": "series-title",
    "studio_style": "90's",
    "poster_preset": "90's",
    "accent_colour": "#c2412d",
    "frame": "vertical"
  },
  "fonts": {
    "title": { "source": "google", "family": "Family Name" },
    "companion": { "source": "file", "file": "fonts/Companion-Regular.woff2" }
  },
  "characters": [
    { "name": "MARCUS", "role": "lead", "images": ["characters/marcus-portrait.png", "characters/marcus-look-2-team-jacket.png"] },
    { "name": "JAY", "role": "lead", "images": ["characters/jay-portrait.png"] },
    { "name": "DANA", "role": "supporting", "images": ["characters/dana-portrait.png"] }
  ]
}
```

- **Names** match the script's character names, so the script reading and face matching line up.
- **Roles** are the series record's: `lead`, `supporting` or `minor`.
- **`studio_style`** is the Short Drama Studio visual style the series was made in (it sets the default poster preset). It isn't an outfit.
- **Images** are the portrait first, then each approved outfit look from the series' wardrobe plan. Face matching uses all of them, so a character is still recognised when their clothes change.
- **The accent colour** comes from the approved series poster.
- **`frame`** is the shape the series is shot in, from the series record: `vertical` (9:16) or `wide` (16:9). Optional; vertical when left out. (Added December 31, 2026.)
- **No keys, links or personal details** go in a kit.

## Uploading it

1. Library → New series → **Upload a series kit** (or Settings → Series → Update from kit for an existing series).
2. Beat Sheet checks it: the JSON against the format above, every file's real type and size (as with all uploads), and that every file it names is in the zip. Unknown fields are ignored; anything broken is named in plain words, and nothing is applied.
3. **A preview** shows what will be set: title, preset, accent colour, fonts with a sample line, and each character with their image and role.
4. Nothing changes until you press **Apply**. Updating an existing series shows what will change; you can apply all of it or untick parts.
5. Applied kits are kept, so a series can go back to an earlier kit.

## Which milestone uses which part

The upload and preview are built with Settings → Series fonts (Milestone 4a), which uses the fonts and the series fields. Characters and roles are used from Milestone 6 (posters and face matching); until then they're stored and shown in the series settings. Everything a kit sets can still be changed by hand.

## Later, if ever wanted

A live connection, where Claude sends the kit straight to Beat Sheet, would accept this same format. It isn't planned: it would add a new way into the app and goes against the no-automation rule for apps.
