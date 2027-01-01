"use client";

import type { CutSettings } from "@/lib/dailies";
import { CUT_FORMATS, DirectorNoteSchema, GENRES } from "@/lib/security";

export function HardwareControlStrip({
  settings,
  onChange,
  videoCount,
  onDirect,
}: {
  settings: CutSettings;
  onChange: (next: CutSettings) => void;
  videoCount: number;
  onDirect: () => void;
}) {
  const set = <K extends keyof CutSettings>(key: K, value: CutSettings[K]) => onChange({ ...settings, [key]: value });
  const note = DirectorNoteSchema.safeParse(settings.directorNote);
  const ready = videoCount > 0 && note.success;

  return (
    <section aria-label="Cut controls" className="rounded-[4px] border border-hairline bg-slate-matte">
      <div className="grid gap-px bg-hairline lg:grid-cols-[auto_1fr]">
        {/* Frame format */}
        <div className="bg-slate-matte p-5">
          <p className="label" id="frame-label">
            Frame format
          </p>
          <div
            role="radiogroup"
            aria-labelledby="frame-label"
            className="mt-3 inline-grid grid-cols-2 rounded-[4px] border border-hairline bg-obsidian p-1"
          >
            {(
              [
                ["9:16", "REELS / SHORTS"],
                ["16:9", "YOUTUBE"],
              ] as const
            ).map(([ratio, where]) => {
              const on = settings.aspectRatio === ratio;
              return (
                <button
                  key={ratio}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set("aspectRatio", ratio)}
                  className={`flex min-w-[150px] items-center gap-3 rounded-[3px] px-3 py-2.5 text-left transition-colors ${
                    on ? "bg-console-elevated shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]" : ""
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`shrink-0 rounded-[1px] border ${on ? "border-amber-tungsten" : "border-ink-muted/50"} ${
                      ratio === "9:16" ? "h-[22px] w-[13px]" : "h-[13px] w-[22px]"
                    }`}
                  />
                  <span>
                    <span className={`block font-mono text-[13px] ${on ? "text-amber-tungsten" : "text-ink-primary"}`}>
                      {ratio}
                    </span>
                    <span className="block font-mono text-[9px] tracking-[0.14em] text-ink-muted">{where}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Cut format + genre */}
        <div className="grid gap-px bg-hairline md:grid-cols-[auto_1fr]">
          <div role="group" aria-labelledby="cut-label" className="bg-slate-matte p-5">
            <p id="cut-label" className="label mb-3">
              Cut format
            </p>
            <div className="flex flex-wrap gap-2">
              {CUT_FORMATS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className="key"
                  aria-pressed={settings.cutFormat === f}
                  onClick={() => set("cutFormat", f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-labelledby="genre-label" className="bg-slate-matte p-5">
            <p id="genre-label" className="label mb-3">
              Genre &amp; trope
            </p>
            <div className="flex flex-wrap gap-2">
              {GENRES.map((g) => (
                <button
                  key={g}
                  type="button"
                  className="key"
                  aria-pressed={settings.genre === g}
                  onClick={() => set("genre", g)}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 border-t border-hairline p-5 md:flex-row md:items-end">
        <label className="block flex-1">
          <span className="label flex justify-between">
            <span>Custom trope / director note • max 300 chars</span>
            <span className={settings.directorNote.length > 280 ? "text-amber-tungsten" : ""}>
              {settings.directorNote.length}/300
            </span>
          </span>
          <input
            type="text"
            value={settings.directorNote}
            maxLength={300}
            onChange={(e) => set("directorNote", e.target.value)}
            placeholder="Hold on the almost-kiss. Cut before the reveal."
            className="field mt-2 font-mono text-[13px]"
            aria-invalid={!note.success}
          />
        </label>
        <div className="flex flex-col items-stretch gap-1.5 md:items-end">
          <button type="button" className="shutter h-12 px-6" disabled={!ready} onClick={onDirect}>
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-current opacity-70" />
            Auto-direct beat sheet
          </button>
          <span className="font-mono text-[10px] tracking-[0.12em] text-ink-muted">
            {videoCount === 0
              ? "DROP AT LEAST 1 VIDEO CLIP"
              : `${videoCount} CLIP${videoCount === 1 ? "" : "S"} LOADED`}
          </span>
        </div>
      </div>
    </section>
  );
}
