"use client";

import type { Progress } from "@/lib/direct-client";

const STEPS = [
  { id: "hearing", label: "EXTRACTING DIALOGUE" },
  { id: "playbook", label: "APPLYING TROPE PLAYBOOK" },
  { id: "posters", label: "GENERATING POSTERS & SEO" },
] as const;

function indexOf(p: Progress): number {
  if (p.step === "hearing") return 0;
  if (p.step === "playbook") return 1;
  return 2;
}

/** The darkroom: a safelight-red panel that walks through the three stages of a cut. */
export function DarkroomProgress({
  progress,
  error,
  onCancel,
}: {
  progress: Progress | null;
  error: string | null;
  onCancel: () => void;
}) {
  const at = progress ? indexOf(progress) : 0;
  const detail =
    progress?.step === "hearing"
      ? (progress.detail ?? `CLIP ${String(progress.clip).padStart(2, "0")} OF ${String(progress.of).padStart(2, "0")}`)
      : progress?.step === "checking"
        ? "CHECKING THE CUT AGAINST THE FOOTAGE"
        : progress?.step === "retry"
          ? "TIGHTENING THE CUT · SECOND PASS"
          : progress?.step === "playbook"
            ? "THE DIRECTOR IS WATCHING THE DAILIES"
            : "WRITING THE POSTER PLAN AND THE SOCIAL KIT";
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="darkroom-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/90 px-4"
    >
      <div className="w-full max-w-lg rounded-[4px] border border-hairline bg-slate-matte">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3">
          <span id="darkroom-title" className="font-mono text-[11px] tracking-[0.18em] text-ink-muted">
            DARKROOM // AUTO-DIRECT
          </span>
          <span className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-tally-red">
            <span className="tally motion-safe:animate-pulse" aria-hidden="true" />
            {error ? "STOPPED" : "DEVELOPING"}
          </span>
        </div>
        <ol className="space-y-3 px-5 py-6" aria-live="polite">
          {STEPS.map((s, i) => {
            const state = error && i === at ? "error" : i < at ? "done" : i === at ? "active" : "waiting";
            return (
              <li key={s.id} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={`mt-[5px] h-[7px] w-[7px] shrink-0 rounded-full ${
                    state === "done"
                      ? "bg-amber-tungsten"
                      : state === "active"
                        ? "bg-amber-tungsten motion-safe:animate-pulse"
                        : state === "error"
                          ? "bg-tally-red"
                          : "bg-console-elevated"
                  }`}
                />
                <div className="min-w-0">
                  <p
                    className={`font-mono text-[12px] tracking-[0.14em] ${
                      state === "waiting"
                        ? "text-ink-muted/50"
                        : state === "error"
                          ? "text-tally-red"
                          : "text-ink-primary"
                    }`}
                  >
                    {s.label}
                    {state === "active" && "…"}
                    {state === "done" && <span className="ml-2 text-amber-tungsten">✓</span>}
                  </p>
                  {state === "active" && !error && (
                    <p className="mt-1 font-mono text-[10px] tracking-[0.12em] text-ink-muted">{detail}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {error && <p className="mx-5 mb-4 text-[14px] leading-relaxed text-tally-red">{error}</p>}
        <div className="flex justify-end border-t border-hairline px-5 py-3">
          <button type="button" className="key" onClick={onCancel}>
            {error ? "Close" : "Cancel"}
          </button>
        </div>
      </div>
    </div>
  );
}
