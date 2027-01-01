import type { Stage } from "@/lib/dailies";

const STEPS: { id: Stage; label: string }[] = [
  { id: "dailies", label: "01 DAILIES" },
  { id: "screening", label: "02 SCREENING" },
  { id: "release", label: "03 RELEASE" },
];

export function TopConsoleRail({
  stage,
  profileOpen,
  onToggleProfile,
}: {
  stage: Stage;
  profileOpen: boolean;
  onToggleProfile: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-slate-matte">
      <div className="mx-auto grid h-16 max-w-[1440px] grid-cols-[1fr_auto] items-center gap-4 px-4 md:grid-cols-[1fr_auto_1fr] md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="font-serif text-[28px] leading-none text-ink-primary">BeatSheet</span>
          <span className="tally" aria-hidden="true" />
          <span className="hidden rounded-[3px] border border-hairline px-2 py-1 font-mono text-[10px] tracking-[0.16em] text-ink-muted sm:inline">
            AI FINISHING CONSOLE
          </span>
        </div>

        <nav aria-label="Stages" className="order-3 col-span-2 -mt-1 pb-2 md:order-none md:col-span-1 md:mt-0 md:pb-0">
          <ol className="flex items-center justify-center gap-2 font-mono text-[11px] tracking-[0.12em]">
            {STEPS.map((s, i) => {
              const on = s.id === stage;
              return (
                <li key={s.id} className="flex items-center gap-2">
                  {i > 0 && (
                    <span aria-hidden="true" className="text-ink-muted/50">
                      →
                    </span>
                  )}
                  <span
                    aria-current={on ? "step" : undefined}
                    className={on ? "text-amber-tungsten" : "text-ink-muted"}
                  >
                    {on ? `[${s.label}]` : s.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="flex items-center justify-end gap-3">
          <span className="hidden items-center gap-2 rounded-full border border-hairline px-3 py-1 font-mono text-[10px] tracking-[0.16em] text-ink-muted lg:flex">
            <span className="h-[6px] w-[6px] rounded-full bg-amber-tungsten" aria-hidden="true" />
            OWNER: VERIFIED
          </span>
          <button
            type="button"
            className="key"
            aria-expanded={profileOpen}
            aria-controls="series-profile"
            aria-pressed={profileOpen}
            onClick={onToggleProfile}
          >
            Series profile
          </button>
        </div>
      </div>
    </header>
  );
}
