import { clock, type CutSettings, type DailiesItem } from "@/lib/dailies";

/** 02 SCREENING: holds the session until the AI direction step is built. */
export function ScreeningPlaceholder({
  items,
  settings,
  onBack,
}: {
  items: DailiesItem[];
  settings: CutSettings;
  onBack: () => void;
}) {
  const clips = items.filter((i) => i.kind === "video");
  const runtime = clips.reduce((s, c) => s + (c.duration ?? 0), 0);
  const rows: [string, string][] = [
    ["FRAME", settings.aspectRatio === "9:16" ? "9:16 · REELS / SHORTS" : "16:9 · YOUTUBE"],
    ["CUT", settings.cutFormat],
    ["GENRE", settings.genre],
    ["CLIPS", `${clips.length} · ${clock(runtime)} of footage`],
    ["SCORE", items.some((i) => i.kind === "audio") ? "Loaded" : "None"],
    ["STAMP", items.some((i) => i.kind === "image") ? "Loaded" : "None"],
  ];
  return (
    <section
      aria-labelledby="screening-title"
      className="mx-auto max-w-3xl rounded-[4px] border border-hairline bg-slate-matte"
    >
      <div className="flex items-center justify-between border-b border-hairline px-6 py-3">
        <span className="font-mono text-[11px] tracking-[0.18em] text-amber-tungsten">02 SCREENING // STANDING BY</span>
        <span className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-ink-muted">
          <span className="h-[6px] w-[6px] rounded-full bg-amber-tungsten" aria-hidden="true" />
          SESSION HELD
        </span>
      </div>
      <div className="px-6 py-10">
        <h2 id="screening-title" className="font-serif text-[44px] leading-none">
          The screening room is being built.
        </h2>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink-muted">
          Your dailies and settings are held for this session. The AI director reads them here once the next step is in.
          Nothing has been uploaded.
        </p>
        <dl className="mt-8 divide-y divide-hairline rounded-[3px] border border-hairline">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[110px_1fr] gap-4 px-4 py-2.5">
              <dt className="font-mono text-[10px] tracking-[0.16em] text-ink-muted">{k}</dt>
              <dd className="font-mono text-[12px] text-ink-primary">{v}</dd>
            </div>
          ))}
          {settings.directorNote && (
            <div className="grid grid-cols-[110px_1fr] gap-4 px-4 py-2.5">
              <dt className="font-mono text-[10px] tracking-[0.16em] text-ink-muted">NOTE</dt>
              <dd className="text-[13px] text-ink-primary">{settings.directorNote}</dd>
            </div>
          )}
        </dl>
        <button type="button" className="key mt-8" onClick={onBack}>
          ← Back to dailies
        </button>
      </div>
    </section>
  );
}
